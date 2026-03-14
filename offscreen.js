const LOG_PREFIX = "[Chromium Hotkey Extension][offscreen]";
const COPY_TEXT_MESSAGE_TYPE = "copy-text";

function log(...args) {
  console.log(LOG_PREFIX, ...args);
}

function logError(...args) {
  console.error(LOG_PREFIX, ...args);
}

function toErrorMessage(error) {
  if (error && typeof error.message === "string") {
    return error.message;
  }

  return String(error);
}

function copyWithExecCommand(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.top = "-10000px";
  textarea.style.left = "-10000px";
  textarea.style.opacity = "0";

  (document.body || document.documentElement).appendChild(textarea);

  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);

  const copied = document.execCommand("copy");
  textarea.remove();

  if (!copied) {
    throw new Error("document.execCommand('copy') returned false");
  }

  return "execCommand";
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return "clipboard-api";
  } catch (error) {
    if (!/Document is not focused/i.test(toErrorMessage(error))) {
      throw error;
    }

    return copyWithExecCommand(text);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== COPY_TEXT_MESSAGE_TYPE) {
    return;
  }

  (async () => {
    const text = message.text || "";

    try {
      const method = await copyText(text);
      log("copied text", {
        length: String(text).length,
        method,
      });
      sendResponse({ ok: true });
    } catch (error) {
      logError("copy failed", toErrorMessage(error));
      sendResponse({ ok: false, error: toErrorMessage(error) });
    }
  })();

  return true;
});

log("loaded");
