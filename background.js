const OFFSCREEN_DOCUMENT_PATH = "offscreen.html";
const COMMAND_COPY_URL = "copy-current-url";
const COMMAND_COPY_MARKDOWN = "copy-current-url-markdown";
const COMMAND_DUPLICATE_TAB = "duplicate-current-tab";

let creatingOffscreenDocument = null;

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
    command !== COMMAND_DUPLICATE_TAB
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
