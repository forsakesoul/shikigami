# The anonymous count

How many computers use Shikigami, without knowing which. `fields.ts` is all that a computer may say, `worker.ts` takes it.

- A report is taken apart when it arrives: each of its values adds one to a sum of that day. The report itself is not stored, so the sums do
  not say what belonged together. The one pair that is kept is the week of installation with the week of use, to see who stays.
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
