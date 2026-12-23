# Putting Sniffr Watch on the stores

Run `npm run build`. The zips land in `dist/`.

## Listing text
**Name:** Sniffr Watch: scam link checker

**Short:** Warns you about scam sites and scam links in your chats. Free, open source, no account, no tracking.

**Long:** Sniffr Watch checks each site you open and stops you before you land on a likely scam. It marks risky links in WhatsApp Web, Gmail and other chat and mail sites, and lets you paste a strange message to check its links. If you already typed something on a bad site, it tells you what to do first. It misses some scams and can sometimes warn about a good site, so stay careful.

**Single purpose:** warn people about scam websites and scam links.

## Why each permission is needed
| Permission | Why |
|---|---|
| Access to all http and https sites | A scam can be on any site, so each one has to be checked |
| `webNavigation` | To check a site, and any redirect, as it opens |
| `storage` | Settings and trusted sites |
| `alarms` | List update every 6 hours |
| `contextMenus` | "Check this link with Sniffr Watch" on right click |

**Remote code:** none. It downloads only list data.

**Data to declare:** web history (live check, after consent) and website content (only when the user presses "Ask my AI"). Privacy policy: `PRIVACY.md` in this repo.

## Notes for reviewers
- Firefox: `data_collection_permissions` requires nothing. `browsingActivity` and `websiteContent` are asked for when the user turns those features on.
- The code is not minified. `scripts/build.mjs` only copies files and writes the manifest.
