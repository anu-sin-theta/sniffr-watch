<p align="center"><img src="extension/ui/dog.svg" width="200" alt="A robot dog unfolding from its armour"></p>
<h1 align="center">Sniffr Watch</h1>
<p align="center">A free browser extension and Android app that stop you before you open a scam link.</p>

![Sniffr Watch stopping a reported scam site](docs/warning.png)

## What it does

- **Stops scam sites before they open.** It checks a public list of about 500,000 reported sites, rebuilt every 6 hours.
- **Spots new ones that aren't on any list yet.** Small models on your device look at the address and the page.
- **Marks bad links in your chats and mail,** including WhatsApp Web, Telegram, Gmail, Outlook and Instagram.
- **Checks a strange message for you.** Paste it in and Sniffr Watch checks its links.
- **Helps if you already typed something.** It shows what to do first, including India's 1930 helpline.
- **Works with your own AI if you want.** Add any OpenAI-style service in settings. It's off by default.

No account, no ads, no tracking. The extension works in Chrome and Firefox.

<img src="docs/on-page.png" alt="A warning on a fake PayPal page: Wait, don't type anything here yet">

## The Android app

![The app waiting, sniffing a link, and stopping a reported scam site](docs/app.png)

- **Watches your messages, if you let it.** It reads new notifications from apps like WhatsApp and SMS, checks their links on your phone, and warns you.
- **Checks anything you paste or share to it.** You can also select text in any app and pick Sniffr Watch.
- **Can check links before they open.** Good ones go straight to your browser. Bad ones stop at a warning.
- **Shows where a short link goes** without contacting the site at the end.

The models are built in, so it works offline from the first minute. It downloads the scam list and the newest models from GitHub when you first open it, then again every 6 hours. Your messages never leave your phone. It checks addresses only, not the page behind them, so the browser extension catches a bit more.

**Install it:** get the APK from [Releases](https://github.com/anu-sin-theta/sniffr-watch/releases), open it on your phone (Android 8 or newer) and allow installs from your browser when asked. If Android says "Restricted setting" when you turn on the message guard, open App info, tap the three dots and choose **Allow restricted settings**.

## Try the extension

Sniffr Watch isn't on the stores yet. Get the zip for your browser from [Releases](https://github.com/anu-sin-theta/sniffr-watch/releases).

**Chrome, Edge, Brave:** unzip it, open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and pick the folder. If you build it yourself, pick `dist/chrome`, not `extension`.

**Firefox 140 or newer:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and pick the zip. Firefox removes it when you close the browser, until it's on the Firefox store.

## How a link gets checked

1. **Known site?** Popular and official sites are let through.
2. **On the scam list?** Then it's stopped.
3. **Strange address?** A check for about 140 famous names on sites that aren't theirs, plus a 256 KB model, score it. A very bad score is stopped too.
4. **Strange page?** A 64 KB model looks at the words and forms. It needs a second warning sign before it interrupts you, such as a brand name on the wrong site or a site that is only days old.

### Checking one link without telling anyone

The list is split into 4,096 tiny files of about 600 bytes. Sniffr Watch turns a site name into a fingerprint, and the first three characters pick the file. It downloads that one file and looks for the match on your device. GitHub sees which file, not which site.

You can also keep the whole list on your device (about 2.5 MB), so nothing about your browsing leaves it. More in the [privacy policy](PRIVACY.md).

## How good is it?

| Test | Result |
|---|---|
| Fresh scam sites caught by the address check alone, without the list | 64% stopped, 86% at least marked |
| Ordinary sites wrongly stopped by the address check | about 1 in 1,400 |
| Real pages that got a warning, out of 1,284 | 0 |
| Real Indian bank, government and brand sites flagged, out of 101 | 0 |

**Take these with some salt.** Most of the 1,284 pages also helped train the page model, and the Indian sites are on the known list, so both of those numbers look better than real life will. The 744 fresh scam sites came from one feed that leans towards brand names in the address. On a much wider mix of 35,559 scam sites, the address check stops 33% and marks another 15%, so the scam list still does a lot of the work. The full numbers and weak spots are in [ml/README.md](ml/README.md).

No warning doesn't mean a site is safe. Never share an OTP, PIN or password with someone who contacted you first.

## What's in here

| Folder | What |
|---|---|
| `extension/` | The browser extension |
| `feed/` | Builds the public scam list and shares the models every 6 hours with GitHub Actions |
| `ml/` | Training code and the finished models |
| `test/` | Unit tests, plus full runs in real Chrome and Firefox |
| `app/` | The Android app, in Kotlin |
| `fastlane/` | Text and pictures for the F-Droid page |

## Work on it

```bash
npm install
npm run build
npm test
npm run test:chrome
npm run test:firefox
```

The browser tests need test copies of the browsers: `npx puppeteer browsers install chrome` and `npx puppeteer browsers install firefox`. For Firefox, also set `FIREFOX` to the path it prints.

For the app you need JDK 21 and the Android SDK:

```bash
cd app
./gradlew testDebugUnitTest assembleDebug
```

Sniffr Watch got a site wrong? [Tell us here](https://github.com/anu-sin-theta/sniffr-watch/issues/new?template=wrong-result.yml).

## Thanks

The scam list comes from [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database), [phishunt.io](https://phishunt.io) and [MetaMask](https://github.com/MetaMask/eth-phishing-detect). Credits and licences are in [NOTICE.md](NOTICE.md). The code is [MIT](LICENSE).
