# IMI review desk

The [dashboard](https://kevinyamada.github.io/imi-review-desk/) opens directly. Without a team link it shows invented example clients. The full private team link unlocks the December figures in the browser.

The team figures are an encrypted snapshot of display fields. Access follows possession of the full link, so keep it within the registered team. The repository holds no key, raw files, names, identifiers or notes. No analytics or uploads are used.

## Versions

- **December 20.** Three patterns: cash in with email transfers out, email transfers both ways, international transfers both ways.
- **December 22.** Fourth pattern: cash withdrawn, by amount and by share of money received. Small income or sales ranges are joined with their neighbours instead of being compared with the whole client type. The code still computes the December 20 list, so the dashboard counts every pick that changed.
- **December 23.** Ranking unchanged. Added a held-out test of the fourth pattern (a fixed rule picks it on half the clients, the other half tests it) and a table of each pattern on its own. Comparing businesses within their industry was tested and not adopted.
- **December 23, audit.** Ranking unchanged; two fresh runs give identical ranks. An independent code review led to these fixes: a rare pattern now reports its real number of clients instead of padding to 25, the one-sided control no longer counts cases that could never be found, saved test results carry a code for the ranking they belong to and are refused for any other, and random picks are shown as approximate. Added a chart of how far down the list staff calls stay above chance, and fake cases caught by pattern.

## Local use

Everything runs on your own computer with Node 22 or later. The `private` folder is ignored by Git and is never served.

- `node tools/serve.mjs` opens the dashboard at http://localhost:4173/
- `node tools/build.mjs path/to/task2-data.zip` ranks the release, writes `private/ranked.csv` and `private/validation.json`, and seals the snapshot with the key in `private/team-key.txt`. Without that key it seals a copy for the local preview only and leaves the published snapshot alone
- `node tools/validate.mjs path/to/task2-data.zip` runs the checks alone and writes `private/validation.md`
- `node tools/make-example.mjs` rebuilds the invented example

The rankings are exploratory review priorities. They cannot establish criminal activity or prediction accuracy. The team used AI assistance to implement and test the dashboard.
