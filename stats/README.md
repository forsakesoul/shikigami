# The anonymous count

How many computers use Shikigami, without knowing which. `fields.ts` is all that a computer may say, `worker.ts` takes it.

- A report is taken apart when it arrives: each of its values adds one to a sum of that day. The report itself is not stored, so the sums do
  not say what belonged together. The one pair that is kept is the week of installation with the week of use, to see who stays.
- `v` is the explanation the user saw, and a report has exactly the fields of that one (`SINCE` in `fields.ts`). Reports of all explanations
  are taken. The sums `step:`, `sent:`, `drafted:`, `fault:` and `ai:` come only from the second one, so their share is of `sent:yes` and `sent:no`
  together, not of `computers`. One computer can add to several `fault:`.
- The country comes from Cloudflare (`request.cf.country`). The address is compared by Cloudflare's rate limiter for a minute, in memory, and
  is not stored. The User-Agent is not read. The logs of the Worker are off.
- Any field or value outside `fields.ts` is refused, and so is anything above 1 KB.
- There is no address to read the sums from. Whoever owns the Cloudflare account reads them with `wrangler d1 execute`.
- Cloudflare keeps restore points of a D1 database for up to 30 days, and they cannot be turned off. They hold the same sums at earlier moments.

While very few computers report, the sums of a day come close to what a single one said. There is still nothing in them that tells whose it was.

## What it costs

One report is one request, one row read and one row written: a day is one row, without a second index.

| Computers a day | Requests and rows written a month | Free plan (100,000 of each a day) | Paid plan (10 million requests, 50 million rows a month) |
|---|---|---|---|
| 1,000 | 30,000 | 1% | under 1% |
| 100,000 | 3 million | all of it: the limit is here | 30% and 6% |

Both limits are shared by everything in the account. Above the free limit reports are refused, which costs nothing and disturbs nobody.
The limit of 20 requests a minute for one address slows down who sends made-up reports. It cannot rule them out: without an identity nobody
can tell a made-up report from a real one.

```sh
sh stats/publish.sh             # publishes; --dry-run uploads nothing
```

# The visits of the website

The same Worker takes them at `/site` and puts them into a table of their own. `site.ts` is all that a page may say, `../site/count.ts` says it.

- One line when the page is left for the first time: page and language, phone or computer, the kind of place somebody came from, the lowest
  part reached, which buttons were pressed (each once), and one of four lengths of time. What happens after coming back to the tab is not counted.
- No cookie, nothing stored in the browser, no number for a visitor, no full address of where somebody came from. Whoever comes twice is two visits.
- The line becomes sums of the day and is not stored. Only the source, the device and the lowest part are kept together with whether somebody
  pressed an install command or the releases. Of a guide (`../site/guide.ts`) only two sums are kept: how often it was left, and how often
  somebody wanted to install from there. `summary()` has them under `pages`.
- Nothing is sent with Do Not Track or Global Privacy Control, by programs that say what they are, or from any address but the real one. The page
  looks at the User-Agent for that and does not send it.
- **Our own visits** to the real address count, as nothing is stored that could tell them apart. `?nocount` in the address leaves out that one page view.
  Programs that pretend to be a person count too.

Sums of a period: `TOTALS` in `site.ts`, and `summary()` makes the funnel, the parts and the rates of it. Each day: `DAILY`. New installations of
the app come from the download count of the releases. They cannot be matched with visits, so that rate only compares two totals.

# The installers

`shikigami.leeguoo.com/install.sh` and `/install.ps1` lead to the scripts on GitHub. The website's Worker (`../site/worker.ts`) adds one to
`fetch:sh` or `fetch:ps1` of the day, in the same table as the visits. Not counted: programs that say they only look, such as search engines and
previews of a link, and more than 20 a minute from one address. The address is compared in memory as above and not stored.

This counts fetches, not computers: a second try counts again. Updates, Homebrew and whoever uses the address on GitHub do not come by here.

A visit or a fetch costs one request and one written row, as a report does, and shares the same limits.
