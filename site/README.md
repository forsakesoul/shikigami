# The website

https://shikigami.leeguoo.com/ in Chinese, `en/` in English. Two static pages, no framework.

```sh
bun site/build.ts                                    # site/dist
python3 -m http.server -d site/dist 4179             # look at it
sh site/font.sh <WDXLLubrifontSC-Regular.ttf>        # after a new character in a heading
sh site/publish.sh                                   # publishes; --dry-run uploads nothing
```

- `words.ts`: every word, both languages. Facts follow the README and `docs/`.
- `page.html`, `style.css`, `page.js`: the page. Each act names its shape, hour and place in `data-…`.
- `scene.js`: the sky, the folded paper and the red thread, in WebGL2. With reduced motion it stands still, without WebGL2 the page works on a plain background.
- `assets/app.*.webp`: the Mac app with `-demo`, so the data is made up.

It is a Cloudflare Worker with static files only (`wrangler.toml`). GitHub Pages is something else: `pair/` on the branch
`gh-pages` opens pairing links in the phone's app and has to stay where it is.
