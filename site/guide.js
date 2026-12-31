import { count } from "./count.ts";

count(window, document.body.dataset.page);

const button = document.querySelector(".cmd button"), said = button.textContent;
button.hidden = !navigator.clipboard;
button.addEventListener("click", async () => {
  await navigator.clipboard.writeText(document.querySelector(".cmd code").textContent);
  button.textContent = button.dataset.done;
  setTimeout(() => { button.textContent = said; }, 1500);
});
