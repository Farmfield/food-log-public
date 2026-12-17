# Food Log — Amazfit watch app

Open-source watch app maintained by Farmfield. You can clone, build, modify,
and fork it under the [MIT license](LICENSE). External contributions are not
accepted; see [CONTRIBUTING.md](CONTRIBUTING.md).

Zepp OS food logger for round Amazfit watches. App ID **20016**.

Meal, sweet and drink pickers with a combined calorie total. Saved meals are
sent over the phone-local Health Bridge relay and written to Health Connect.
Tap the calorie panel to view today’s totals and meal cards directly in Food Log. Health Overview is optional.

- Version: **0.8.17** (version code 41)
- Targets: **22 model families**, 72 device IDs, five round-screen resolutions
- Companion: **Health Bridge Public** Android app (required for phone-side saving;
  distributed separately)

## Download the watch app

Download the `.zab` watch app package from
[GitHub Releases](https://github.com/Farmfield/food-log-public/releases/latest).
GitHub also provides source archives for each release. This repository contains
the Zepp OS watch app, phone-side Zepp service, and Zepp settings page; the
Health Bridge Android companion is a separate project.

The release is one multi-device `.zab` containing the appropriate device builds.
See [watch compatibility](COMPATIBILITY.md) for the complete model list and
testing status. New targets have automated layout and package checks; they
have not been tested on every physical watch.

## Quick card and widget

The shortcut/quick card shows today's cached calories, remaining allowance,
exercise, and macros. Tap anywhere on the card to open Food Log. Add it through
your watch's Shortcut Cards settings. On models that support third-party
full-screen widgets, Food Log also provides its larger summary widget.

Both surfaces use the app's same-day cache and refresh when shown again. Open
Food Log to sync with Health Bridge; neither surface runs background phone
polling. Exercise calories use the watch sensor. Missing values show `--`.

![Rendered quick-card previews at all five resolutions](docs/quick-card-preview.png)

These are rendered layout previews, not photographs or simulator screenshots.

### Balance 2 installation test

[Food Log 0.8.17 on GitHub](https://github.com/Farmfield/food-log-public/releases/tag/v0.8.17)
includes an experimental `install-qr.png` for the Zepp Developer Mode scanner.
It points to the versioned Balance 2 ZIP with both the watch app and Zepp phone
service. The download and checksum have been verified. Installation through
GitHub redirects still needs confirmation in Zepp. This QR stays on 0.8.17
and does not use a temporary Zeus preview token.

The package contains no pairing token. See [Health Bridge](https://github.com/Farmfield/Health-Bridge-Public)
for the Android companion.

## Build

```powershell
git clone https://github.com/Farmfield/food-log-public.git
cd food-log-public
npm ci
npm test
npm run build
npm run preview
```

`npm run preview` uploads through Zeus and writes `install-qr.png` and
`preview-url.txt`. Scan the QR with Zepp Developer Mode.
Build output is written to `dist/`; `npm run build` also verifies the package.
It builds every configured target. Artwork for additional resolutions is
generated at each screen's native size from the original assets before
building. Each target's `designWidth` matches its physical width; shared UI
coordinates scale from the original 480-pixel design using the device width.
Zeus requires a Zepp developer account and its device catalogue. If prompted,
sign in with `npx zeus login` before generating a preview.

The default preview is Balance 2. To select a different model, for example:

```powershell
npm run preview -- --target "Amazfit Active 3 Premium"
```

For Balance 2 firmware that rejects a hosted preview with HTTP 400 / resources
do not exist, generate a local Wi-Fi preview instead (replace the address with
your PC's LAN IPv4 and connect the phone to the same network):

```powershell
npm run preview -- --local --host <PC-LAN-IPv4>
```

Every Zeus cloud preview upload invalidates the previous QR token. Use only the newest
`install-qr.png`. All six classic and latest-firmware Balance 2 device sources
are declared in the manifest.

## Pairing with Health Bridge Public

1. Open Health Bridge Public on Android and allow nutrition read/write access. In Settings → Watch pairing, copy the pairing token.
2. Open Food Log settings in Zepp on the phone and paste the token. If you regenerate it, paste the new value here.
3. Open Food Log on the watch and tap Sync foods. The widget shows the latest same-day summary cached by the app.

The relay uses phone loopback port 52841. Only one Health Bridge edition can listen on that port at a time. ID 20016 is for local previews. Use the assigned Zepp Console ID before publishing.

## Documentation

- `FOOD-LIST.txt` — catalogue reference.
- `food-catalog.sources.json` — nutrient and portion source assumptions.
- `device-support.json` — explicit model IDs, screen sizes, and widget capabilities.
- `COMPATIBILITY.md` — supported build targets and verification limits.

The watch app never writes health records directly. Health Bridge owns the
authenticated loopback endpoint and the Health Connect write.

## License and maintenance

Project code and original assets are licensed under MIT. Bundled Noto Sans
fonts retain their [SIL Open Font License](LICENSE-NotoSans.txt). Roboto font
licenses are included alongside the fonts under `assets/`. Dependencies retain
their respective licenses. Vendored ZML code retains Apache 2.0; see
[third-party notices](THIRD_PARTY_NOTICES.md). License texts are also included
in the release build archive.

This is a maintainer-controlled project. Issues, pull requests, Discussions,
and the wiki are disabled. Cloning and independent forks remain welcome under
the license; no support or future updates are promised.
