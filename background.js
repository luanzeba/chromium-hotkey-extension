const OFFSCREEN_DOCUMENT_PATH = "offscreen.html";
const COMMAND_COPY_URL = "copy-current-url";
const COMMAND_COPY_MARKDOWN = "copy-current-url-markdown";
const COMMAND_DUPLICATE_TAB = "duplicate-current-tab";
const COMMAND_FOCUS_TAB_UP = "focus-tab-up";
const COMMAND_FOCUS_TAB_DOWN = "focus-tab-down";
const COMMAND_TOGGLE_RECENT_TAB = "toggle-recent-tab";
const RECENT_TAB_LIMIT = 10;
const RECENT_TAB_CYCLE_RESET_MS = 2500;

let creatingOffscreenDocument = null;
const recentTabsByWindow = new Map();
const recentTabCycleStateByWindow = new Map();
const expectedProgrammaticActivationByWindow = new Map();

function log(...args) {
  console.log("[Chromium Hotkey Extension]", ...args);
}

function toErrorMessage(error) {
  if (error && typeof error.message === "string") {
    return error.message;
  }
  return String(error);
}

function isAlreadyExistingOffscreenError(message) {
  return /(single offscreen|already exists|Only a single offscreen document)/i.test(
    message
  );
}

async function ensureOffscreenDocument() {
  if (creatingOffscreenDocument) {
    return creatingOffscreenDocument;
  }

  if (!chrome.offscreen || !chrome.offscreen.createDocument) {
    throw new Error("chrome.offscreen API is unavailable in this Chromium build.");
  }

  creatingOffscreenDocument = (async () => {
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
      creatingOffscreenDocument = null;
    }
  })();

  return creatingOffscreenDocument;
}

function sendCopyMessage(text) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: "copy-text", text }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      if (!response || !response.ok) {
        reject(new Error((response && response.error) || "Unknown copy failure"));
        return;
      }

      resolve();
    });
  });
}

async function copyTextToClipboard(text) {
  await ensureOffscreenDocument();
  await sendCopyMessage(text);
}

async function flashBadge(text, color) {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: color });
    await chrome.action.setBadgeText({ text: text });

    setTimeout(() => {
      chrome.action.setBadgeText({ text: "" }, () => {});
    }, 1200);
  } catch (error) {
    log("Badge update failed:", toErrorMessage(error));
  }
}

async function getActiveTabFromCommand() {
  const tabs = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });

  const activeTab = tabs && tabs[0];

  if (!activeTab || typeof activeTab.id !== "number") {
    throw new Error("No active tab found.");
  }

  return activeTab;
}

function touchRecentTab(windowId, tabId) {
  if (typeof windowId !== "number" || typeof tabId !== "number") {
    return;
  }

  const currentHistory = recentTabsByWindow.get(windowId) || [];
  const updatedHistory = [tabId, ...currentHistory.filter((id) => id !== tabId)].slice(
    0,
    RECENT_TAB_LIMIT
  );

  recentTabsByWindow.set(windowId, updatedHistory);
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
    const filteredOrder = cycleState.order.filter((id) => id !== tabId);

    if (filteredOrder.length < 2) {
      recentTabCycleStateByWindow.delete(windowId);
    } else {
      const nextIndex = Math.min(cycleState.index, filteredOrder.length - 1);
      recentTabCycleStateByWindow.set(windowId, {
        order: filteredOrder,
        index: nextIndex,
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

  const tabs = await chrome.tabs.query({ windowId: windowId });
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

    if (!match || !match[1]) {
      return "";
    }

    let pathAfterRef = match[1];

    try {
      pathAfterRef = decodeURIComponent(pathAfterRef);
    } catch {
      // Leave encoded path as-is if decoding fails.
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

  if (match && match[1]) {
    return match[1].trim();
  }

  return title.replace(/ · GitHub$/u, "").trim();
}

function buildMarkdownLink(tab) {
  const rawTitle = tab && tab.title ? tab.title : tab.url;
  const githubBlobPathTitle = getGitHubBlobPathAfterRefTitle(tab.url);
  const title = githubBlobPathTitle
    ? githubBlobPathTitle
    : isGitHubIssueOrPrUrl(tab.url)
      ? normalizeGitHubTitle(rawTitle)
      : String(rawTitle || tab.url).trim();

  const finalTitle = sanitizeMarkdownTitle(title || tab.url);
  return `[${finalTitle}](${tab.url})`;
}

async function focusAdjacentTab(tab, direction) {
  if (typeof tab.windowId !== "number") {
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
  const targetIndex =
    (currentIndex + offset + orderedTabs.length) % orderedTabs.length;
  const targetTab = orderedTabs[targetIndex];

  await chrome.tabs.update(targetTab.id, { active: true });

  await flashBadge(direction === "up" ? "K" : "J", "#1f6feb");
  log("Focused adjacent tab", {
    direction,
    windowId: tab.windowId,
    currentTabId: tab.id,
    targetTabId: targetTab.id,
    currentIndex,
    targetIndex,
  });
}

async function toggleRecentTab(tab) {
  if (typeof tab.windowId !== "number") {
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
  const cycleState = recentTabCycleStateByWindow.get(windowId);
  const canContinueCycle =
    cycleState && now - cycleState.timestamp <= RECENT_TAB_CYCLE_RESET_MS;

  let cycleOrder = orderFromHistory;
  let nextIndex = 1;

  if (canContinueCycle) {
    const filteredCycleOrder = cycleState.order.filter((id) =>
      orderFromHistory.includes(id)
    );

    if (filteredCycleOrder.length >= 2 && filteredCycleOrder.includes(tab.id)) {
      cycleOrder = filteredCycleOrder;
      nextIndex = (cycleState.index + 1) % cycleOrder.length;

      if (cycleOrder[nextIndex] === tab.id && cycleOrder.length > 1) {
        nextIndex = (nextIndex + 1) % cycleOrder.length;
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
    index: nextIndex,
    timestamp: Date.now(),
  });

  await flashBadge("R", "#8250df");
  log("Toggled recent tab", {
    windowId: windowId,
    currentTabId: tab.id,
    targetTabId: targetTabId,
    cycleSize: cycleOrder.length,
    cycleIndex: nextIndex,
  });
}

async function runCommand(command, providedTab) {
  const tab = providedTab && typeof providedTab.id === "number"
    ? providedTab
    : await getActiveTabFromCommand();

  if (command === COMMAND_COPY_URL) {
    if (!tab.url) {
      throw new Error("No active tab URL found.");
    }

    await copyTextToClipboard(tab.url);
    await flashBadge("✓", "#2da44e");
    log("Copied URL", tab.url);
    return;
  }

  if (command === COMMAND_COPY_MARKDOWN) {
    if (!tab.url) {
      throw new Error("No active tab URL found.");
    }

    const markdown = buildMarkdownLink(tab);
    await copyTextToClipboard(markdown);
    await flashBadge("✓", "#2da44e");
    log("Copied Markdown", markdown);
    return;
  }

  if (command === COMMAND_DUPLICATE_TAB) {
    await chrome.tabs.duplicate(tab.id);
    await flashBadge("D", "#57606a");
    log("Duplicated tab", tab.id, tab.url || "<no-url>");
    return;
  }

  if (command === COMMAND_FOCUS_TAB_UP) {
    await focusAdjacentTab(tab, "up");
    return;
  }

  if (command === COMMAND_FOCUS_TAB_DOWN) {
    await focusAdjacentTab(tab, "down");
    return;
  }

  if (command === COMMAND_TOGGLE_RECENT_TAB) {
    await toggleRecentTab(tab);
  }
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
  if (detachInfo && typeof detachInfo.oldWindowId === "number") {
    removeTabFromWindowHistory(detachInfo.oldWindowId, tabId);
  }
});

chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  removeTabIdFromAllHistory(tabId);

  if (removeInfo && removeInfo.isWindowClosing && typeof removeInfo.windowId === "number") {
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
    await flashBadge("!", "#d1242f");
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  log("onCommand", command);

  if (
    command !== COMMAND_COPY_URL &&
    command !== COMMAND_COPY_MARKDOWN &&
    command !== COMMAND_DUPLICATE_TAB &&
    command !== COMMAND_FOCUS_TAB_UP &&
    command !== COMMAND_FOCUS_TAB_DOWN &&
    command !== COMMAND_TOGGLE_RECENT_TAB
  ) {
    return;
  }

  try {
    await runCommand(command);
  } catch (error) {
    log("Command failed:", toErrorMessage(error));
    await flashBadge("!", "#d1242f");
  }
});

log("Background service worker loaded");
logCommandBindings("service-worker-loaded");
