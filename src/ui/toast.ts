import { $ } from "../core/dom";

// ---------- toast ----------

const toastEl = $("toast");
let toastTimer = 0;
export function setStatus(msg: string | null, { error = false, sticky = false } = {}) {
  toastEl.textContent = msg;
  toastEl.classList.toggle("error", error);
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  if (!sticky) toastTimer = setTimeout(() => toastEl.classList.remove("show"), error ? 7000 : 2600);
}
