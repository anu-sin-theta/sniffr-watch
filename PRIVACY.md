# Sniffr Watch privacy policy

Last updated 23 December 2026

Sniffr Watch has no accounts, no ads, no analytics and no server of its own. We never see what you browse. We don't sell or share anything, because we don't have anything.

This covers the browser extension and the Android app. The app has its own part first.

## Android app

**Notifications.** If you turn on the message guard, the app reads new notifications to find links in them. It checks those links on your phone and then drops the text. Messages are never saved and never sent anywhere. When it warns you, it keeps the site's name, which app it came from, the time and the reasons. It keeps the last 100 warnings, and you can clear them.

**What the app connects to:**
- *GitHub Pages*, to download the scam list and models. Every phone downloads the same files, so nothing in the request says what links you got. GitHub sees your IP address, as any website does.
- *A short-link service like bit.ly*, only when you tap "See where it goes". It gets that one short link and your IP address. The site at the end isn't contacted.

**Checking links before they open.** If you turn this on, the links you tap pass through the app and are checked on your phone. Good ones go straight to your browser.

Android backups are off for the app, so your warnings aren't copied to the cloud.

The rest of this page is about the browser extension.

## What stays on your device
Your settings, the sites you trust, a count of stopped visits, the saved scam list, and (until you close the browser) the result for each open tab. For sites Sniffr Watch doesn't already know, that includes the page's title, its first 1,500 characters and its form labels. Sniffr Watch never reads what you type.

On well-known sites, including Gmail and WhatsApp Web, Sniffr Watch doesn't read the page. If link marking is on, it reads only the link addresses there.

## What leaves your device

**If you keep the list on your device** (the setting until you choose): only plain downloads of the scam list from GitHub Pages. Nothing in them says what you browse.

**If you turn on live checks:**
- *GitHub Pages* gets a request for one of 4,096 small list files for each site name it checks, including links in supported chat and mail sites. The file is picked from a one-way fingerprint of the name, and a huge number of sites share each file. GitHub can't read the site from it, though it could make guesses. GitHub also sees your IP address, as any website does.
- *rdap.org and the domain registry it points to* get the name of the site, only when something about it already looks suspicious. This is how Sniffr Watch finds out how old the site is.

**If you set up your own AI and press "Ask my AI":** that page's site name, title, form labels and first 1,500 characters go to the service you entered, along with your key. Its own privacy policy applies. Sniffr Watch keeps the key on your device without encryption.

**If you press "Report a mistake":** a public GitHub form opens with the site name filled in. Nothing is sent until you submit it.

## Limited use
Sniffr Watch uses this information only to warn you about scams. Its use of information follows the Chrome Web Store User Data Policy, including the Limited Use rules.

## Delete everything
Remove the extension or the app and all of its data is gone. For questions, open an issue on this repo.
