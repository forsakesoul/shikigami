// bun site/film.ts → assets/night*.mp4 and .webp: the film for browsers without WebGL2, drawn by scene.js frame by frame
// in a Chrome without a window. Needs ffmpeg and cwebp; CHROME names another browser.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

const here = import.meta.dir, FPS = 24, SECONDS = 12;
const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const js = await (await Bun.build({ entrypoints: [here + "/scene.js"], target: "browser" })).outputs[0]!.text();

/** Runs in the browser. Time goes forth and back with soft turns, so that the end meets the beginning. */
const shoot = (w: number, h: number) => `<!doctype html><style>canvas{width:${w}px;height:${h}px}</style><canvas></canvas><script type="module">
let tick, ms = 0;
performance.now = () => ms;
window.requestAnimationFrame = (f) => { tick = f; return 1; };
const { scene } = await import("/scene.js"), canvas = document.querySelector("canvas"), frames = ${FPS * SECONDS};
const paper = scene(canvas);
paper.fold("fox"); paper.jump(JSON.parse(decodeURIComponent(location.hash.slice(1))));
while (ms < 6000) tick(ms += 20);
const at = (i) => 6000 + 3000 * Math.asin(0.95 * Math.sin((i / frames) * 2 * Math.PI)) / Math.asin(0.95);
for (let i = -frames; i < frames; i++) {
  // Half steps: slower ones make the scene drop its resolution.
  tick(ms = at(i - 0.5)); tick(ms = at(i));
  if (i >= 0) await fetch("/" + i, { method: "POST", body: canvas.toDataURL() }); // toBlob waits for an idle moment that may never come
}
await fetch("/end", { method: "POST" });
</script>`;

// Place and size are those of the first screen in page.html and page.js.
for (const [name, w, h, place] of [
  ["night", 1280, 720, { day: 1, x: 0.45, y: 0.06, size: 1.12 }],
  ["night.phone", 400, 864, { day: 1, x: 0, y: 0.64, size: 0.32 }],
] as const) {
  const dir = await mkdtemp(tmpdir() + "/film-"), end = Promise.withResolvers<void>();
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(r) {
    const path = new URL(r.url).pathname;
    if (path === "/scene.js") return new Response(js, { headers: { "Content-Type": "text/javascript" } });
    if (r.method !== "POST") return new Response(shoot(w, h), { headers: { "Content-Type": "text/html" } });
    if (path === "/end") end.resolve(); else await Bun.write(`${dir}${path}.png`, Buffer.from((await r.text()).split(",")[1]!, "base64"));
    return new Response();
  } });
  const browser = Bun.spawn([chrome, "--headless=new", `--user-data-dir=${dir}/profile`, "--no-first-run", "--force-device-scale-factor=2", `${server.url}#${encodeURIComponent(JSON.stringify(place))}`], { stdout: "ignore", stderr: "ignore" });
  await Promise.race([end.promise, browser.exited.then(() => { throw new Error("the browser stopped"); })]);
  browser.kill(); await browser.exited; server.stop(true);
  const out = `${here}/assets/${name}`, size = name === "night" ? "1600:900" : "600:1296";
  await Bun.$`ffmpeg -y -v error -framerate ${FPS} -i ${dir}/%d.png -vf scale=${size}:flags=lanczos:out_color_matrix=bt709,format=yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:v libx264 -preset veryslow -crf 26 -movflags +faststart -an ${out}.mp4`;
  await Bun.$`ffmpeg -y -v error -i ${dir}/0.png -vf scale=${size}:flags=lanczos ${dir}/poster.png`;
  await Bun.$`cwebp -quiet -q 80 -m 6 -sharp_yuv ${dir}/poster.png -o ${out}.webp`;
  await rm(dir, { recursive: true, force: true });
  console.log(name, Bun.file(out + ".mp4").size, Bun.file(out + ".webp").size);
}
