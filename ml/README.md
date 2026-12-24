# Scam link and page models (first version, 23 Dec 2026)

Two small classifiers for the browser extension. No message model. Everything in `models/` totals about 430 KB.

| File | Purpose |
|---|---|
| `models/link.bin`, `link.json`, `link.mjs` | Scores a hostname; the JSON also holds brand rules, thresholds and the allow list |
| `models/page.bin`, `page.json`, `page.mjs` | Scores page words plus structure (forms, links, brand mismatch) |

The browser versions of all of this live in `extension/core/` and `extension/content/collect.js`. On 255 saved pages, browser and Python gave the same level every time (`test/parity.mjs`).

## Results
**Link rules + model**, trained only on Phishing.Database and Tranco. Thresholds set on one half of safe hosts and measured on the other half:

| Level | False alarms | Live phishunt feed | Unseen scam domains |
|---|---|---|---|
| high | 0.072% | 52.6% | 32.5% |
| medium | 0.591% | 65.6% | 47.2% |

An earlier version also trained on a mixed dataset with one source that states no licence. It scored higher (65.6% live at high), but it was dropped before release.

**Page model**, 5-fold, near-copies kept in one fold, 22,727 scam and 1,195 safe pages:

| Level | False alarms | Scam pages | Scam campaigns |
|---|---|---|---|
| high | 0.2% | 45.1% | 47.5% |
| medium | 1.0% | 67.5% | 60.5% |

### With the famous names check (24 Dec 2026)
`link_names.mjs` adds 143 names scammers copy and 1,595 real sites that also carry them. It knows brands, not scam sites. Address check only, without the scam list:

| Set | Stopped before | Stopped now | Marked too, before | Marked too, now |
|---|---|---|---|---|
| 744 live scams, not trained on | 52.8% | 63.8% | 13.2% | 21.8% |
| 35,559 scams held out of training | 32.3% | 33.3% | 14.8% | 15.3% |
| 232,983 real sites ranked 300k to 1M | 0.02% | 0.02% | 0.01% | 0.17% |

The names were picked by hand after seeing a few misses, so expect a bit less on new scams. Reported sites were left out of the real sites.

## Known limits
- phishunt selects brand names in addresses, which favours the rules. The brand list was written after seeing that feed.
- Page false alarms are understated. Scam pages (2024) and safe pages (2026) were captured by different tools. On an earlier check of 137 pages from well-known domains inside the 2024 capture, 7.3% were flagged high and 19.0% medium. Many are scams on free hosting, but genuine Microsoft and Yammer sign-in pages were also flagged high.
- The page thresholds were chosen on the same safe pages they are reported on, and 1,195 pages cannot measure 0.1% reliably.
- The page model has not been tried on scam sites that are live now.
- Indian sites are in the link allow list, so the 0/101 link result is not independent.

## Rebuild
`pick_safe.py` > `crawl.mjs` > `link_data.py` > `link_train.py` > `link_export.py` > `link_names.mjs` > `page_scam.py` > `page_train.py` > `page_check.py` > `parity.mjs`, run from this folder.

## Data
Phishing.Database (MIT), phishunt (CC0, test only), Tranco, flwrlabs/fed-phishing-urls (testing only, because one of its sources, kmack/Phishing_urls, states no licence), nyuuzyou/phishing-snapshots (CC0, 10 of 28 parts). `data/` is git-ignored and contains real scam HTML: parse it, never open it in a browser.
