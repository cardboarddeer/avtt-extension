document.documentElement.setAttribute("data-avtt-extension-id", chrome.runtime.id);
console.log("AVTT Bridge content loaded");

// Combat state sending (see the AVTT_COMBAT_STATE listener below).
const AVTT_COMBAT_FULL_RESEND_MS = 60000;
let avttLastCombatBody = null;
let avttLastCombatFullSend = 0;

const script = document.createElement("script");
script.src = chrome.runtime.getURL("inject.js");
document.documentElement.appendChild(script);

// Rolls and commands are polled only in the AboveVTT tab. Every
// dndbeyond.com tab runs this script, and the bridge hands each command to
// whichever tab asks first, so a compendium or campaign tab used to take
// (and lose) Stream Deck presses. inject.js only sends AVTT_COMBAT_STATE
// where AboveVTT's TOKEN_OBJECTS exists, so the first one starts polling.
let avttCommandPollingStarted = false;

// Rolls and commands are read from the bridge directly (it allows any
// page), like the combat state below. They used to go through the
// background service worker, which stops answering when the extension is
// reloaded or Chrome updates under it, while this tab kept sending combat
// state, so every Stream Deck press was silently lost. Same 4 checks a
// second as before. null if the bridge is offline or has nothing.
function avttBridgeGet(path) {
  return fetch(`http://localhost:3000/${path}`, { cache: "no-store" })
    .then(response => (response.ok ? response.json() : null))
    .catch(() => null);
}

// Info popup images come from the asset server (port 3001), which only
// the background worker may read. If it can't answer, the popup still
// opens, saying so.
function avttGetInfoPopupImage(image) {
  return new Promise(resolve => {
    try {
      chrome.runtime.sendMessage({ type: "GET_INFO_POPUP_IMAGE", image }, result => {
        void chrome.runtime.lastError;
        resolve(result || { error: "Image unavailable: reload the AVTT Bridge extension, then refresh this tab" });
      });
    } catch (error) {
      resolve({ error: "Image unavailable: reload the AVTT Bridge extension, then refresh this tab" });
    }
  });
}

function avttStartCommandPolling() {
  if (avttCommandPollingStarted) return;
  avttCommandPollingStarted = true;
  console.log("AVTT Bridge: AboveVTT page found, polling for Stream Deck commands");

setInterval(() => {
  avttBridgeGet("latest-roll").then((roll) => {
    if (!roll) return;

    console.log("Received roll:", roll);

    window.postMessage({
      type: "AVTT_BRIDGE_ROLL",
      roll
    }, "*");
  });

  avttBridgeGet("latest-command").then((command) => {
    if (!command) return;

    console.log("Received command:", command);

    if (command.command === "showImagePopup") {
      avttGetInfoPopupImage(command.image).then(
        (imageResult) => {
          window.postMessage({
            type: "AVTT_BRIDGE_COMMAND",
            command: {
              ...command,
              imageDataUrl: imageResult?.dataUrl || null,
              imageError: imageResult?.error || null
            }
          }, "*");
        }
      );
      return;
    }

    window.postMessage({
      type: "AVTT_BRIDGE_COMMAND",
      command
    }, "*");
  });
}, 250);
}


window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  if (event.data?.type !== "AVTT_COMBAT_STATE") return;

  avttStartCommandPolling();

  // The combat state comes every second but is usually unchanged (and with
  // PC card images it's ~1 MB), so the full state is only sent when it
  // changed — or once a minute to be safe. Otherwise the bridge just gets
  // a small "still connected" ping, which keeps the Player Tracker
  // showing AboveVTT as connected.
  const { time, ...rest } = event.data.combatState || {};
  const body = JSON.stringify(rest);
  const now = Date.now();

  if (body === avttLastCombatBody && now - avttLastCombatFullSend < AVTT_COMBAT_FULL_RESEND_MS) {
    fetch("http://localhost:3000/combat-state-alive", { method: "POST" })
      .then((response) => response.json())
      .then((reply) => {
        // The bridge has no state (it restarted): send it all next time.
        if (!reply?.ok) avttLastCombatBody = null;
      })
      .catch(() => {});
    return;
  }

  fetch("http://localhost:3000/combat-state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(event.data.combatState)
  })
    .then((response) => {
      if (response.ok) {
        avttLastCombatBody = body;
        avttLastCombatFullSend = now;
      }
    })
    .catch(() => {});
});

window.addEventListener("message", (event) => {
  if (event.source !== window) return;

  if (
    event.data?.type !==
    "AVTT_ROLL_BUFF_CATALOG"
  ) {
    return;
  }

  fetch(
    "http://localhost:3000/roll-buff-catalog",
    {
      method: "POST",

      headers: {
        "Content-Type":
          "application/json"
      },

      body: JSON.stringify(
        event.data.catalog
      )
    }
  ).catch(error => {
    console.error(
      "Failed to upload Roll Buff catalog:",
      error
    );
  });
});
