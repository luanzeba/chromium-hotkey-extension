console.log("[Chromium Hotkey Extension][offscreen] loaded");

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
    const message = error && error.message ? error.message : String(error);

    if (!/Document is not focused/i.test(message)) {
      throw error;
    }

    return copyWithExecCommand(text);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== "copy-text") {
    return;
  }

  (async () => {
    const text = message.text || "";

    try {
      const method = await copyText(text);
      console.log("[Chromium Hotkey Extension][offscreen] copied text", {
        length: String(text).length,
        method,
      });
      sendResponse({ ok: true });
    } catch (error) {
      const errorMessage =
        error && typeof error.message === "string" ? error.message : String(error);
      console.error("[Chromium Hotkey Extension][offscreen] copy failed", errorMessage);
      sendResponse({ ok: false, error: errorMessage });
    }
  })();

  return true;
});
