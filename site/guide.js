import { count } from "./count.ts";

count(window, document.body.dataset.page);

const button = document.querySelector(".cmd button"), said = button.textContent;
button.hidden = !navigator.clipboard;
button.addEventListener("click", async () => {
  const code = document.querySelector(".cmd code");
  try { await navigator.clipboard.writeText(code.textContent); }
  catch { getSelection().selectAllChildren(code); return; }
  button.textContent = button.dataset.done;
  setTimeout(() => { button.textContent = said; }, 1500);
});
