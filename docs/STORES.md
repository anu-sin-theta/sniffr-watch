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

**Remote code:** none. It downloads only list data. With live checks on, it also asks the public domain registry (RDAP) how old a suspicious site is, which sends that site's name.

**Data to declare:** web history (live check, after consent) and website content (only when the user presses "Ask my AI"). Privacy policy: `PRIVACY.md` in this repo.

## Notes for reviewers
- Firefox: `data_collection_permissions` requires nothing. `browsingActivity` and `websiteContent` are asked for when the user turns those features on.
- The code is not minified. `scripts/build.mjs` only copies files and writes the manifest.

## Pictures
`docs/store/` has five 1280x800 screenshots and the 440x280 Chrome tile.

## F-Droid
The recipe is `docs/fdroid/io.github.anu_sin_theta.sniffrwatch.yml`. F-Droid wants apps to be developed in public for at least 6 months, or to already have users. The first public commit was 23 December 2026, so plan for late June 2027, or earlier if the app has clear users.

When it's time:
1. Release a new version: raise `versionCode` and `versionName`, add `fastlane/.../changelogs/<versionCode>.txt`, tag it `app-vX.Y.Z` and upload `sniffr-watch-X.Y.Z.apk`.
2. Update the version, full commit hash and current version in the recipe.
3. Fork [fdroiddata](https://gitlab.com/fdroid/fdroiddata), put the recipe in `metadata/`, and open a merge request called "New app: Sniffr Watch".
4. Explain the scanner exception: `ml/models/link.bin` is the link model's weights, plain numbers and no code, made by the training code in `ml/`. `page.bin` isn't used by the app.
5. Fill in their checklist honestly, including how the app was made.

F-Droid can ship the app with our own signature, so people can switch between GitHub and F-Droid, but only if their build matches ours exactly. `app/gradle.properties` fixes the CPU count for that reason. Version 1.0.0 was built before this and won't match, so submit a newer one. Before each release, compare the APK with the `unsigned-apk` file from the App workflow.
