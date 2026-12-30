# The website

https://shikigami.leeguoo.com/ in Chinese, `en/` in English. Two static pages, no framework.

Who opens the bare address with a browser that prefers English, or neither of the two, is sent to `en/`. What was picked with the link in the
header is remembered in the cookie `lang` and comes first. Crawlers send no language and get both pages at their own address.

```sh
bun site/build.ts                                    # site/dist
python3 -m http.server -d site/dist 4179             # look at it
sh site/font.sh <WDXLLubrifontSC-Regular.ttf>        # after a new character in a heading
sh site/publish.sh                                   # publishes; --dry-run uploads nothing
```

- `words.ts`: every word, both languages. Facts follow the README and `docs/`.
- `page.html`, `style.css`, `page.js`: the page. Each act names its shape, hour and place in `data-…`.
- `count.ts`: one anonymous line about a visit, sent when the page is left. What is in it: `../stats/README.md`. A new part of the page or button has to be on the list in `../stats/site.ts`.
- `scene.js`: the sky, the folded paper and the red thread, in WebGL2. With reduced motion it stands still, without WebGL2 the page works on a plain background.
- `assets/*.zh.webp`, `*.en.webp`: the app's own views with made-up data, `.phone` for narrow screens. `sh site/shots.sh` draws
  them again without opening a window. Needs Go and cwebp.

It is a Cloudflare Worker with static files (`wrangler.toml`). Only the bare address runs a script, `worker.ts`. GitHub Pages is something else: `pair/` on the branch
`gh-pages` opens pairing links in the phone's app and has to stay where it is.
