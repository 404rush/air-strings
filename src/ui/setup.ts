import { $ } from "../core/dom";
import { keyRoot, NOTE_NAMES, scaleKey, SCALES } from "../core/music";
import { applyPreset, PRESETS, setKey } from "../features/settings";
import { finishLearn, learn } from "../features/learn";
import { toggleHelp, toggleInstCard } from "./controls";
import { toggleKeysCard } from "../features/keys";
import { toggleBackCard } from "../features/song";

// ---------- setup card ----------

export const setupCard = $("setupCard"), setupBtn = $("setupBtn");
export function toggleSetup(force?: boolean) {
  const open = force ?? setupCard.hidden;
  setupCard.hidden = !open;
  setupBtn.setAttribute("aria-expanded", String(open)); setupBtn.setAttribute("aria-pressed", String(open));
  if (open) { toggleHelp(false); toggleInstCard(false); toggleKeysCard(false); toggleBackCard(false); }
}
export function renderKeyUI() {
  document.querySelectorAll("#rootRow button").forEach((b, i) => b.setAttribute("aria-pressed", String(i === keyRoot)));
  $("scaleSel").value = scaleKey;
  $("scaleNote").textContent = SCALES[scaleKey].raga
    ? `Sa is ${NOTE_NAMES[keyRoot]}. Strings are labelled in sargam. With snapping on, every string and fret lands on a note of the raga.`
    : "With snapping on, every string and fret lands on a note of this scale.";
}

// Runs once at startup, in page order (main.ts calls it)
export function initSetup() {
  setupBtn.onclick = () => toggleSetup();
  {
    const row = $("presetRow");
    for (const [key, name, desc] of PRESETS) {
      const b = document.createElement("button");
      b.className = "preset";
      b.innerHTML = `<b>${name}</b><span>${desc}</span>`;
      b.onclick = () => applyPreset(key);
      row.appendChild(b);
    }
    const roots = $("rootRow");
    NOTE_NAMES.forEach((n, i) => {
      const b = document.createElement("button");
      b.textContent = n; b.onclick = () => { if (learn.active) finishLearn(true, ""); setKey(i, scaleKey); };
      roots.appendChild(b);
    });
    const sel = $("scaleSel");
    sel.innerHTML = Object.entries(SCALES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("");
    sel.onchange = () => { if (learn.active) finishLearn(true, ""); setKey(keyRoot, sel.value); };
  }
  renderKeyUI();
}
