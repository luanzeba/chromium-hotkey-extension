const LOG_PREFIX = "[Chromium Hotkey Extension]";
const OFFSCREEN_DOCUMENT_PATH = "offscreen.html";
const COPY_TEXT_MESSAGE_TYPE = "copy-text";
const BADGE_CLEAR_DELAY_MS = 1200;

const COMMAND_COPY_URL = "copy-current-url";
const COMMAND_COPY_MARKDOWN = "copy-current-url-markdown";
const COMMAND_DUPLICATE_TAB = "duplicate-current-tab";
const COMMAND_FOCUS_TAB_UP = "focus-tab-up";
const COMMAND_FOCUS_TAB_DOWN = "focus-tab-down";
const COMMAND_TOGGLE_RECENT_TAB = "toggle-recent-tab";

const RECENT_TAB_LIMIT = 10;
const RECENT_TAB_CYCLE_RESET_MS = 2500;

const BADGE_COLOR_SUCCESS = "#2da44e";
const BADGE_COLOR_ERROR = "#d1242f";
const BADGE_COLOR_DUPLICATE = "#57606a";
const BADGE_COLOR_ADJACENT = "#1f6feb";
const BADGE_COLOR_RECENT = "#8250df";

let creatingOffscreenDocumentPromise = null;
const recentTabsByWindow = new Map();
const recentTabCycleStateByWindow = new Map();
const expectedProgrammaticActivationByWindow = new Map();

const COMMAND_HANDLERS = {
  [COMMAND_COPY_URL]: copyCurrentTabUrl,
  [COMMAND_COPY_MARKDOWN]: copyCurrentTabAsMarkdown,
  [COMMAND_DUPLICATE_TAB]: duplicateCurrentTab,
  [COMMAND_FOCUS_TAB_UP]: focusTabAbove,
  [COMMAND_FOCUS_TAB_DOWN]: focusTabBelow,
  [COMMAND_TOGGLE_RECENT_TAB]: toggleRecentTab,
};

const SUPPORTED_COMMANDS = new Set(Object.keys(COMMAND_HANDLERS));

function log(...args) {
  console.log(LOG_PREFIX, ...args);
}

function toErrorMessage(error) {
  if (error && typeof error.message === "string") {
    return error.message;
  }

  return String(error);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hasTabId(tab) {
  return Boolean(tab && typeof tab.id === "number");
}

function hasWindowId(tab) {
  return Boolean(tab && typeof tab.windowId === "number");
}

function isAlreadyExistingOffscreenError(message) {
  return /(single offscreen|already exists|Only a single offscreen document)/i.test(
    message
  );
}

function isMissingReceiverError(message) {
  return /(Receiving end does not exist|Could not establish connection)/i.test(message);
}

async function ensureOffscreenDocument() {
  if (creatingOffscreenDocumentPromise) {
    return creatingOffscreenDocumentPromise;
  }

  if (!chrome.offscreen?.createDocument) {
    throw new Error("chrome.offscreen API is unavailable in this Chromium build.");
  }

  creatingOffscreenDocumentPromise = (async () => {
    try {
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_DOCUMENT_PATH,
        reasons: ["CLIPBOARD"],
        justification: "Write tab content to the clipboard.",
      });
      log("Offscreen document created");
    } catch (error) {
      const message = toErrorMessage(error);
      if (isAlreadyExistingOffscreenError(message)) {
        log("Offscreen document already exists");
      } else {
        throw error;
      }
    } finally {
      creatingOffscreenDocumentPromise = null;
    }
  })();

  return creatingOffscreenDocumentPromise;
}

function sendCopyMessage(text) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: COPY_TEXT_MESSAGE_TYPE, text }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      if (!response?.ok) {
        reject(new Error(response?.error || "Unknown copy failure"));
        return;
      }

      resolve();
    });
  });
}

async function copyTextToClipboard(text) {
  await ensureOffscreenDocument();

  try {
    await sendCopyMessage(text);
  } catch (error) {
    const message = toErrorMessage(error);

    if (!isMissingReceiverError(message)) {
      throw error;
    }

    // The offscreen page can race right after creation. Retry once.
    await sleep(50);
    await ensureOffscreenDocument();
    await sendCopyMessage(text);
  }
}

async function flashBadge(text, color) {
  try {
    await chrome.action.setBadgeBackgroundColor({ color });
    await chrome.action.setBadgeText({ text });

    setTimeout(() => {
      chrome.action.setBadgeText({ text: "" }, () => {});
    }, BADGE_CLEAR_DELAY_MS);
  } catch (error) {
    log("Badge update failed:", toErrorMessage(error));
  }
}

async function getActiveTabFromCommand() {
  const tabs = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });

  const activeTab = tabs[0];

  if (!hasTabId(activeTab)) {
    throw new Error("No active tab found.");
  }

  return activeTab;
}

function touchRecentTab(windowId, tabId) {
  if (typeof windowId !== "number" || typeof tabId !== "number") {
    return;
  }

  const currentHistory = recentTabsByWindow.get(windowId) || [];
  const nextHistory = [tabId, ...currentHistory.filter((id) => id !== tabId)].slice(
    0,
    RECENT_TAB_LIMIT
  );

  recentTabsByWindow.set(windowId, nextHistory);
}

function removeTabFromWindowHistory(windowId, tabId) {
  if (typeof windowId !== "number" || typeof tabId !== "number") {
    return;
  }

  const currentHistory = recentTabsByWindow.get(windowId) || [];
  const nextHistory = currentHistory.filter((id) => id !== tabId);

  if (nextHistory.length > 0) {
    recentTabsByWindow.set(windowId, nextHistory);
  } else {
    recentTabsByWindow.delete(windowId);
  }

  const cycleState = recentTabCycleStateByWindow.get(windowId);
  if (cycleState) {
    const nextOrder = cycleState.order.filter((id) => id !== tabId);

    if (nextOrder.length < 2) {
      recentTabCycleStateByWindow.delete(windowId);
    } else {
      recentTabCycleStateByWindow.set(windowId, {
        order: nextOrder,
        timestamp: cycleState.timestamp,
      });
    }
  }

  if (expectedProgrammaticActivationByWindow.get(windowId) === tabId) {
    expectedProgrammaticActivationByWindow.delete(windowId);
  }
}

function removeTabIdFromAllHistory(tabId) {
  if (typeof tabId !== "number") {
    return;
  }

  for (const windowId of recentTabsByWindow.keys()) {
    removeTabFromWindowHistory(windowId, tabId);
  }
}

async function ensureRecentTabsForWindow(windowId) {
  const knownHistory = recentTabsByWindow.get(windowId);
  if (knownHistory && knownHistory.length > 0) {
    return knownHistory;
  }

  const tabs = await chrome.tabs.query({ windowId });
  const seededHistory = tabs
    .filter((tab) => typeof tab.id === "number")
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
    .map((tab) => tab.id)
    .slice(0, RECENT_TAB_LIMIT);

  if (seededHistory.length > 0) {
    recentTabsByWindow.set(windowId, seededHistory);
  }

  return seededHistory;
}

function sanitizeMarkdownTitle(text) {
  return String(text)
    .replace(/\\/g, "\\\\")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/\r?\n|\r/g, " ")
    .trim();
}

function isGitHubIssueOrPrUrl(urlString) {
  try {
    const url = new URL(urlString);

    if (!/^(www\.)?github\.com$/i.test(url.hostname)) {
      return false;
    }

    return /^\/[^/]+\/[^/]+\/(issues|pull)\/\d+(?:\/.*)?$/u.test(url.pathname);
  } catch {
    return false;
  }
}

function getGitHubBlobPathAfterRefTitle(urlString) {
  try {
    const url = new URL(urlString);

    if (!/^(www\.)?github\.com$/i.test(url.hostname)) {
      return "";
    }

    const match = url.pathname.match(/^\/[^/]+\/[^/]+\/blob\/[^/]+\/(.+)$/i);

    if (!match?.[1]) {
      return "";
    }

    let pathAfterRef = match[1];

    try {
      pathAfterRef = decodeURIComponent(pathAfterRef);
    } catch {
      // Keep original encoded value.
    }

    return `${pathAfterRef}${url.hash || ""}`;
  } catch {
    return "";
  }
}

function normalizeGitHubTitle(rawTitle) {
  const title = String(rawTitle || "").trim();
  if (!title) {
    return "";
  }

  const match = title.match(
    /^(.+?)(?: by [^·]+)? · (?:Issue|Pull Request) #\d+ · [^·]+\/[^·]+(?: · GitHub)?$/u
  );

  if (match?.[1]) {
    return match[1].trim();
  }

  return title.replace(/ · GitHub$/u, "").trim();
}

function buildMarkdownLink(tab) {
  const rawTitle = tab.title || tab.url;
  const githubBlobPathTitle = getGitHubBlobPathAfterRefTitle(tab.url);
  const title = githubBlobPathTitle
    ? githubBlobPathTitle
    : isGitHubIssueOrPrUrl(tab.url)
      ? normalizeGitHubTitle(rawTitle)
      : String(rawTitle || tab.url).trim();

  const finalTitle = sanitizeMarkdownTitle(title || tab.url);
  return `[${finalTitle}](${tab.url})`;
}

async function copyCurrentTabUrl(tab) {
  if (!tab.url) {
    throw new Error("No active tab URL found.");
  }

  await copyTextToClipboard(tab.url);
  await flashBadge("✓", BADGE_COLOR_SUCCESS);
  log("Copied URL", tab.url);
}

async function copyCurrentTabAsMarkdown(tab) {
  if (!tab.url) {
    throw new Error("No active tab URL found.");
  }

  const markdown = buildMarkdownLink(tab);
  await copyTextToClipboard(markdown);
  await flashBadge("✓", BADGE_COLOR_SUCCESS);
  log("Copied Markdown", markdown);
}

async function duplicateCurrentTab(tab) {
  await chrome.tabs.duplicate(tab.id);
  await flashBadge("D", BADGE_COLOR_DUPLICATE);
  log("Duplicated tab", tab.id, tab.url || "<no-url>");
}

async function focusAdjacentTab(tab, direction) {
  if (!hasWindowId(tab)) {
    throw new Error("Unable to detect current window for adjacent-tab navigation.");
  }

  const tabs = await chrome.tabs.query({ windowId: tab.windowId });
  const orderedTabs = tabs
    .filter((candidate) => typeof candidate.id === "number")
    .sort((a, b) => a.index - b.index);

  if (orderedTabs.length < 2) {
    throw new Error("Need at least 2 tabs in this window to move between tabs.");
  }

  const currentIndex = orderedTabs.findIndex((candidate) => candidate.id === tab.id);

  if (currentIndex === -1) {
    throw new Error("Unable to find the current tab in this window.");
  }

  const offset = direction === "up" ? -1 : 1;
  const targetIndex = (currentIndex + offset + orderedTabs.length) % orderedTabs.length;
  const targetTab = orderedTabs[targetIndex];

  await chrome.tabs.update(targetTab.id, { active: true });

  await flashBadge(direction === "up" ? "K" : "J", BADGE_COLOR_ADJACENT);
  log("Focused adjacent tab", {
    direction,
    windowId: tab.windowId,
    currentTabId: tab.id,
    targetTabId: targetTab.id,
    currentIndex,
    targetIndex,
  });
}

async function focusTabAbove(tab) {
  await focusAdjacentTab(tab, "up");
}

async function focusTabBelow(tab) {
  await focusAdjacentTab(tab, "down");
}

// MRU cycle behavior:
// - first press: move to previous tab
// - repeated presses within RECENT_TAB_CYCLE_RESET_MS: keep cycling the same order
// - manual tab activations reset the cycle
async function toggleRecentTab(tab) {
  if (!hasWindowId(tab)) {
    throw new Error("Unable to detect current window for recent-tab toggle.");
  }

  const windowId = tab.windowId;
  touchRecentTab(windowId, tab.id);

  const history = await ensureRecentTabsForWindow(windowId);
  const orderFromHistory = [tab.id, ...history.filter((id) => id !== tab.id)];

  if (orderFromHistory.length < 2) {
    throw new Error("Need at least 2 tabs in this window to toggle recent tabs.");
  }

  const now = Date.now();
  const previousCycle = recentTabCycleStateByWindow.get(windowId);
  const canContinueCycle =
    Boolean(previousCycle) && now - previousCycle.timestamp <= RECENT_TAB_CYCLE_RESET_MS;

  let cycleOrder = orderFromHistory;
  let nextIndex = 1;

  if (canContinueCycle) {
    const availableTabIds = new Set(orderFromHistory);
    const filteredCycleOrder = previousCycle.order.filter((id) => availableTabIds.has(id));

    if (filteredCycleOrder.length >= 2) {
      const currentIndexInCycle = filteredCycleOrder.indexOf(tab.id);

      if (currentIndexInCycle >= 0) {
        cycleOrder = filteredCycleOrder;
        nextIndex = (currentIndexInCycle + 1) % cycleOrder.length;
      }
    }
  }

  const targetTabId = cycleOrder[nextIndex];

  if (typeof targetTabId !== "number") {
    throw new Error("Unable to resolve the next recent tab.");
  }

  expectedProgrammaticActivationByWindow.set(windowId, targetTabId);

  try {
    await chrome.tabs.update(targetTabId, { active: true });
  } catch (error) {
    expectedProgrammaticActivationByWindow.delete(windowId);
    throw error;
  }

  recentTabCycleStateByWindow.set(windowId, {
    order: cycleOrder,
    timestamp: Date.now(),
  });

  await flashBadge("R", BADGE_COLOR_RECENT);
  log("Toggled recent tab", {
    windowId,
    currentTabId: tab.id,
    targetTabId,
    cycleSize: cycleOrder.length,
    nextIndex,
  });
}

async function runCommand(command, providedTab) {
  const handler = COMMAND_HANDLERS[command];
  if (!handler) {
    return;
  }

  const tab = hasTabId(providedTab) ? providedTab : await getActiveTabFromCommand();
  await handler(tab);
}

function logCommandBindings(reason) {
  chrome.commands.getAll((commands) => {
    if (chrome.runtime.lastError) {
      log(`commands.getAll failed (${reason}):`, chrome.runtime.lastError.message);
      return;
    }

    const formatted = (commands || [])
      .filter((command) => command.name !== "_execute_action")
      .map((command) => `${command.name}=${command.shortcut || "<unassigned>"}`)
      .join(" | ");

    log(`${reason}: ${formatted || "<no commands>"}`);
  });
}

chrome.runtime.onInstalled.addListener((details) => {
  log("onInstalled", details.reason);
  logCommandBindings("onInstalled");
});

chrome.runtime.onStartup.addListener(() => {
  log("onStartup");
  logCommandBindings("onStartup");
});

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  touchRecentTab(windowId, tabId);

  if (expectedProgrammaticActivationByWindow.get(windowId) === tabId) {
    expectedProgrammaticActivationByWindow.delete(windowId);
    return;
  }

  recentTabCycleStateByWindow.delete(windowId);
});

chrome.tabs.onDetached.addListener((tabId, detachInfo) => {
  if (typeof detachInfo?.oldWindowId === "number") {
    removeTabFromWindowHistory(detachInfo.oldWindowId, tabId);
  }
});

chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  removeTabIdFromAllHistory(tabId);

  if (removeInfo?.isWindowClosing && typeof removeInfo.windowId === "number") {
    recentTabsByWindow.delete(removeInfo.windowId);
    recentTabCycleStateByWindow.delete(removeInfo.windowId);
    expectedProgrammaticActivationByWindow.delete(removeInfo.windowId);
  }
});

chrome.windows.onRemoved.addListener((windowId) => {
  recentTabsByWindow.delete(windowId);
  recentTabCycleStateByWindow.delete(windowId);
  expectedProgrammaticActivationByWindow.delete(windowId);
});

chrome.action.onClicked.addListener(async (tab) => {
  try {
    await runCommand(COMMAND_COPY_URL, tab);
  } catch (error) {
    log("Action click failed:", toErrorMessage(error));
    await flashBadge("!", BADGE_COLOR_ERROR);
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  log("onCommand", command);

  if (!SUPPORTED_COMMANDS.has(command)) {
    return;
  }

  try {
    await runCommand(command);
  } catch (error) {
    log("Command failed:", toErrorMessage(error));
    await flashBadge("!", BADGE_COLOR_ERROR);
  }
});

log("Background service worker loaded");
logCommandBindings("service-worker-loaded");
