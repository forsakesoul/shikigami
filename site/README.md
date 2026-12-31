# The website

https://shikigami.leeguoo.com/ in Chinese, `en/` English, `ja/` Japanese, `es/` Spanish, `ko/` Korean. One static page each, no framework.

Who opens the bare address with a browser that prefers another of these languages is sent to its page, and to `en/` for any language not
here. What was picked in the menu of the header is remembered in the cookie `lang` and comes first. Crawlers send no language and get every
page at its own address.

```sh
bun site/build.ts                                    # site/dist
python3 -m http.server -d site/dist 4179             # look at it
sh site/font.sh <SC.ttf> <JPN.ttf> <DoHyeon.ttf>      # after a new character in a heading, see there for the fonts
sh site/publish.sh                                   # publishes; --dry-run uploads nothing
```

- `words.ts`: every word, Chinese and English, and `words-ja.ts`, `words-es.ts`, `words-ko.ts`. Facts follow the README and `docs/`. The app has no Korean yet, so that page shows the English pictures and says so.
- `changelog.ts`: `changelog/` in each language with its RSS feed, from `docs/releases`, dated by the tags (`git fetch --tags` first). A version without a tag is not shown. `notes.ts` has only what the notes lack: Korean, headings in other languages, and Chinese for some versions that were written in English only. A new `##` section needs its heading and its Korean there.
- `page.html`, `style.css`, `page.js`: the page. Each act names its shape, hour and place in `data-…`.
- `count.ts`: one anonymous line about a visit, sent when the page is left. What is in it: `../stats/README.md`. A new part of the page or button has to be on the list in `../stats/site.ts`.
- `guide.ts`: `guide/<name>/`, pages that each answer one question people search for, in Chinese and some in English. A new one needs its name in `PAGES` of `../stats/site.ts`, and the count has to be published (`../stats/publish.sh`) before the site: until then it refuses visits to that page.
- `scene.js`: the sky, the folded paper and the red thread, in WebGL2. With reduced motion it stands still. Without WebGL2, or when the
  graphics chip goes away for good, `page.js` shows `assets/night*.mp4` instead, and nobody else loads it. `bun site/film.ts` records it again from `scene.js`.
- `assets/*.<language>.webp`: the app's own views with made-up data, `.phone` for narrow screens. `sh site/shots.sh` draws
  them again without opening a window. Needs Go and cwebp.

It is a Cloudflare Worker with static files (`wrangler.toml`). `worker.ts` runs for the bare address, and for `/install.sh` and `/install.ps1`: it sends them on to the scripts on `main` at GitHub and counts
the fetch (`../stats/README.md`). If the counting fails, they are sent on all the same. GitHub Pages is something else: `pair/` on the branch
`gh-pages` opens pairing links in the phone's app and has to stay where it is.

`assets/og.<language>.jpg` is the first screen at 1200×630. Draw it again when the headline or the command changes.
