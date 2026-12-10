import { $ } from "../core/dom";
import { toggleSetup } from "./setup";
import { toggleHelp } from "./controls";
import { localFonts } from "../core/assets";

// ---------- privacy ----------

export const privacyCard = $("privacyCard");
function openPrivacy() {
  const offline = !!navigator.serviceWorker?.controller;
  $("privacyNet").textContent = offline
    ? "This page is saved on this device, so once it has loaded you can turn off Wi-Fi and keep playing. It doesn't contact anyone else."
    : localFonts
      ? "Everything this page needs comes from this site. It only fetches the hand-tracking code and model from jsDelivr and Google if they aren't stored here, and those requests carry nothing from your camera or your playing."
      : "This copy of the page is on its own, so it fetches its fonts from Google Fonts, and the hand-tracking code and model from jsDelivr and Google. Those requests carry nothing from your camera or your playing.";
  toggleHelp(false); toggleSetup(false);
  privacyCard.hidden = false;
}

// Runs once at startup, in page order (main.ts calls it)
export function initPrivacy() {
  $("privacyOpen").onclick = openPrivacy;
  $("privacyIntro").onclick = openPrivacy;
  $("privacyClose").onclick = () => { privacyCard.hidden = true; };
  {
    const btn = $("forgetBtn");
    let armed = -Infinity; // the first tap only ever arms it
    btn.onclick = () => {
      if (performance.now() - armed > 4000) { armed = performance.now(); btn.textContent = "Tap again to erase it all"; return; }
      try { for (const k of Object.keys(localStorage)) if (k.startsWith("airStrings.")) localStorage.removeItem(k); } catch {}
      addEventListener("beforeunload", () => { try { for (const k of Object.keys(localStorage)) if (k.startsWith("airStrings.")) localStorage.removeItem(k); } catch {} });
      location.reload();
    };
  }
}
