# Food Log - Amazfit watch app

Open-source watch app maintained by Farmfield. You can clone, build, modify,
and fork it under the [MIT license](LICENSE). External contributions are not
accepted; see [CONTRIBUTING.md](CONTRIBUTING.md).

Zepp OS food logger for round Amazfit watches. App ID **20016**.

Meal, sweet and drink pickers with a combined calorie total. Saved meals are
sent over the phone-local Health Bridge relay and written to Health Connect.
Tap the calorie panel to view today's totals and meal cards directly in Food Log.
Health Overview is optional.

- Version: **0.8.17** (version code 41)
- Targets: **22 model families**, 72 device IDs, five round-screen resolutions
- Companion: **Health Bridge Public** Android app (required for phone-side saving;
  distributed separately)

## Install on your watch

### Installation methods and status

| Method | Status |
| --- | --- |
| Local Wi-Fi Zeus preview (`npm run preview -- --local --host <PC-LAN-IPv4>`) | **Confirmed on Amazfit Balance 2 hardware.** Requires Node.js and the project source on a PC. |
| Hosted Zeus preview (`npm run preview`) | Temporary Zepp-hosted preview token. Hardware-tested previously, but may return HTTP 400 / "resources do not exist" for latest Balance 2 firmware or after a newer upload invalidates the token. |
| GitHub-hosted installation QR codes below | **Experimental.** GitHub package downloads and SHA-256 checksums are verified. Scanning these `zpkd1://` QR codes through the Zepp Developer Mode scanner has **not yet been confirmed on hardware**. |
| Full multi-device `.zab` release archive | Complete build archive and reference download, **not** a single-watch installation package. Use the device-specific ZIP/QR for your watch. |

### Enable Developer Mode in Zepp

1. Open the **Zepp** app on your phone and go to **Profile → Settings → About**.
   Tap the Zepp icon **7 times in a row** until a pop-up confirms Developer Mode
   is enabled.
2. Go back to **Profile** and open your paired watch. Scroll to the bottom of the
   device page and select **Developer Mode**.
3. Make sure the watch is connected. Tap the scan icon in the top right corner
   (or **+ → Scan**), point the camera at the QR code, then confirm **Install**.
4. Wait for the watch app and phone-side Zepp service to transfer over Bluetooth.

Zepp app 6.6.0 or newer is recommended (use the latest Zepp app). The menu
labels can differ slightly by Zepp app version. Official documentation:
[Zepp App Developer Mode](https://docs.zepp.com/docs/guides/tools/zepp-app/)
and [install through scanning a QR code](https://docs.zepp.com/docs/guides/tools/watchface/guides/scanCode/).

### Choose your watch family

Open the collapsible section for your watch family and scan its QR code. Several
watch families share one device build and therefore share one package and QR
code. You do **not** need to know or enter a numeric deviceSource ID.

- Only the round Zepp OS watches listed in [COMPATIBILITY.md](COMPATIBILITY.md)
  are targeted (Zepp OS API level 3.0 or higher; 480, 466, 454, 416, and 360
  pixel round screens).
- **Amazfit Balance 2** packages include all six classic and newer-firmware
  device sources: 9568512, 9568513, 9568515, 9572608, 9572609, 9572611.
- Automated layout and package verification cover all 22 model families, but
  not every model has been tested on physical hardware.

<!-- BEGIN GENERATED INSTALLATION QR -->

### Installation QR codes (experimental GitHub hosting)

> **Status:** downloading these packages from GitHub and checking their SHA-256 hashes has been verified.
> Scanning a GitHub-hosted `zpkd1://` QR through the **Zepp** Developer Mode scanner has **not yet been confirmed on hardware**.
> Local Wi-Fi Zeus preview remains the hardware-tested installation method. Do not treat GitHub QR installation as confirmed until it has been tested through Zepp.

To install:

1. In the Zepp app, enable **Developer Mode**: **Profile → Settings → About** and tap the Zepp icon 7 times in a row until a pop-up appears.
2. Open **Profile → your paired watch → Developer Mode** (scroll to the bottom of the device page), then tap the scan icon / **+ → Scan**.
3. Make sure your watch is connected to Zepp, then scan the QR code for your watch family below.
4. Confirm **Install** and wait for the watch app and phone-side service to transfer.
5. For calorie/nutrition sync, install [Health Bridge Public](https://github.com/Farmfield/Health-Bridge-Public) and pair it in Food Log settings.

QR codes are generated locally by the release tooling and point only to version-specific GitHub Release package URLs. They contain no tracking parameters, signed URLs or pairing tokens.

<details>
<summary><strong>Amazfit Balance</strong> — one watch family (1,670,537 bytes)</summary>

![Food Log installation QR for Amazfit Balance](docs/install-qr/food-log-balance-qr.png)

- Direct package download: [food-log-balance.zip](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-balance.zip)
- Package SHA-256: `8fb76637c0303e29356507ecac57a79a2442e1eebc2cbe7f740835d67c564302`
- QR payload: `zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-balance.zip`
- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.

</details>

<details>
<summary><strong>Amazfit Balance 2</strong> — one watch family (1,660,205 bytes)</summary>

![Food Log installation QR for Amazfit Balance 2](docs/install-qr/food-log-balance-2-qr.png)

- Direct package download: [food-log-balance-2.zip](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-balance-2.zip)
- Package SHA-256: `b8dfa192193f24e9aed72869f29652b27bf7b94a8e46dc9e8340a1a43c7308ef`
- QR payload: `zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-balance-2.zip`
- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.

</details>

<details>
<summary><strong>Amazfit Balance 2 XT / Amazfit Balance 3 / Amazfit Balance 3 Ti / Amazfit Balance Ultra / Amazfit Active Max / Amazfit Cheetah 2 Ultra / Amazfit T-Rex 3 / Amazfit T-Rex 3 Pro 48mm / Amazfit T-Rex Ultra 2</strong> — 9 watch families share this package (1,658,119 bytes)</summary>

![Food Log installation QR for Amazfit Balance 2 XT, Amazfit Balance 3, Amazfit Balance 3 Ti, Amazfit Balance Ultra, Amazfit Active Max, Amazfit Cheetah 2 Ultra, Amazfit T-Rex 3, Amazfit T-Rex 3 Pro 48mm, Amazfit T-Rex Ultra 2](docs/install-qr/food-log-active-max-balance-2-xt-balance-3-balance-3-ti-balance-ultra-cheetah-2-ultra-t-rex-3-t-rex-3-pro-48mm-t-rex-ultra-2-qr.png)

**Supported models:** Amazfit Balance 2 XT, Amazfit Balance 3, Amazfit Balance 3 Ti, Amazfit Balance Ultra, Amazfit Active Max, Amazfit Cheetah 2 Ultra, Amazfit T-Rex 3, Amazfit T-Rex 3 Pro 48mm, Amazfit T-Rex Ultra 2

- Direct package download: [food-log-active-max-balance-2-xt-balance-3-balance-3-ti-balance-ultra-cheetah-2-ultra-t-rex-3-t-rex-3-pro-48mm-t-rex-ultra-2.zip](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-active-max-balance-2-xt-balance-3-balance-3-ti-balance-ultra-cheetah-2-ultra-t-rex-3-t-rex-3-pro-48mm-t-rex-ultra-2.zip)
- Package SHA-256: `58efcc39a4299a924c1e4fe47a73e6b8fdef3544e3c46387ad63f4845d35bb1d`
- QR payload: `zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-active-max-balance-2-xt-balance-3-balance-3-ti-balance-ultra-cheetah-2-ultra-t-rex-3-t-rex-3-pro-48mm-t-rex-ultra-2.zip`
- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.

</details>

<details>
<summary><strong>Amazfit Active 2 Round</strong> — one watch family (2,118,580 bytes)</summary>

![Food Log installation QR for Amazfit Active 2 Round](docs/install-qr/food-log-active-2-round-qr.png)

- Direct package download: [food-log-active-2-round.zip](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-active-2-round.zip)
- Package SHA-256: `a7b2416fc5b5f08a4d4a4142c040d338c5bcfd2f1e76f4b68ebae32ff58218ab`
- QR payload: `zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-active-2-round.zip`
- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.

</details>

<details>
<summary><strong>Amazfit Active 3 Premium / Amazfit Cheetah 2 Pro / Amazfit T-Rex 3 Pro 44mm / Amazfit T-Rex Dual Solar</strong> — 4 watch families share this package (2,116,348 bytes)</summary>

![Food Log installation QR for Amazfit Active 3 Premium, Amazfit Cheetah 2 Pro, Amazfit T-Rex 3 Pro 44mm, Amazfit T-Rex Dual Solar](docs/install-qr/food-log-active-3-premium-cheetah-2-pro-t-rex-3-pro-44mm-t-rex-dual-solar-qr.png)

**Supported models:** Amazfit Active 3 Premium, Amazfit Cheetah 2 Pro, Amazfit T-Rex 3 Pro 44mm, Amazfit T-Rex Dual Solar

- Direct package download: [food-log-active-3-premium-cheetah-2-pro-t-rex-3-pro-44mm-t-rex-dual-solar.zip](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-active-3-premium-cheetah-2-pro-t-rex-3-pro-44mm-t-rex-dual-solar.zip)
- Package SHA-256: `ac87c729f7c8891147736bea43a2feb9fcedfb71b4f6fea0afb5b1ff10f32809`
- QR payload: `zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-active-3-premium-cheetah-2-pro-t-rex-3-pro-44mm-t-rex-dual-solar.zip`
- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.

</details>

<details>
<summary><strong>Amazfit Cheetah Pro</strong> — one watch family (1,666,776 bytes)</summary>

![Food Log installation QR for Amazfit Cheetah Pro](docs/install-qr/food-log-cheetah-pro-qr.png)

- Direct package download: [food-log-cheetah-pro.zip](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-cheetah-pro.zip)
- Package SHA-256: `b6ff0abfecc711d99bbdfc721c90ca3fa0ce35d92f41566536556dcb94c9d792`
- QR payload: `zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-cheetah-pro.zip`
- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.

</details>

<details>
<summary><strong>Amazfit Cheetah Round / Amazfit T-Rex Ultra</strong> — 2 watch families share this package (2,027,586 bytes)</summary>

![Food Log installation QR for Amazfit Cheetah Round, Amazfit T-Rex Ultra](docs/install-qr/food-log-cheetah-round-t-rex-ultra-qr.png)

**Supported models:** Amazfit Cheetah Round, Amazfit T-Rex Ultra

- Direct package download: [food-log-cheetah-round-t-rex-ultra.zip](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-cheetah-round-t-rex-ultra.zip)
- Package SHA-256: `8109555bf3713bbb1c3f077f89bd3d4e518e0ecbf609c44d70a5a44ed50a4efa`
- QR payload: `zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-cheetah-round-t-rex-ultra.zip`
- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.

</details>

<details>
<summary><strong>Amazfit GTR 4</strong> — one watch family (2,114,029 bytes)</summary>

![Food Log installation QR for Amazfit GTR 4](docs/install-qr/food-log-gtr-4-qr.png)

- Direct package download: [food-log-gtr-4.zip](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-gtr-4.zip)
- Package SHA-256: `14b3d0b8e30a81d21c6d164ecfb5e7aa58b10b3938ed804429be9f5a296e4543`
- QR payload: `zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-gtr-4.zip`
- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.

</details>

<details>
<summary><strong>Amazfit Falcon</strong> — one watch family (1,952,540 bytes)</summary>

![Food Log installation QR for Amazfit Falcon](docs/install-qr/food-log-falcon-qr.png)

- Direct package download: [food-log-falcon.zip](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-falcon.zip)
- Package SHA-256: `b0903fbf4acfdf6b666750f5363d82839bf49d1a64f2983cf46b03576fa9285e`
- QR payload: `zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-falcon.zip`
- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.

</details>

<details>
<summary><strong>Amazfit Active Edge</strong> — one watch family (1,777,249 bytes)</summary>

![Food Log installation QR for Amazfit Active Edge](docs/install-qr/food-log-active-edge-qr.png)

- Direct package download: [food-log-active-edge.zip](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-active-edge.zip)
- Package SHA-256: `1d68fc0ff9c8397f44ac13cc31d511cd35ec24999d3e979183561b008c068c52`
- QR payload: `zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-active-edge.zip`
- Includes the watch app, phone-side Zepp service and settings page. No pairing token is included.

</details>

Machine-readable release manifest: [distribution.json](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/distribution.json) · Checksums: [SHA256SUMS.txt](https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/SHA256SUMS.txt)

<!-- END GENERATED INSTALLATION QR -->

### Update the watch app

1. Open the latest [GitHub release](https://github.com/Farmfield/food-log-public/releases/latest)
   or the README at `main` and find the QR code for the same watch family.
2. Scan the newer QR with Zepp Developer Mode and confirm **Install**.
3. The app keeps App ID **20016** for update continuity. Versioned packages are
   immutable and are not replaced under the same version; there is no automatic
   update channel outside the Zepp App Store.

### Pair with Health Bridge Public

1. Install [Health Bridge Public](https://github.com/Farmfield/Health-Bridge-Public)
   on Android and allow nutrition read/write access. In **Settings → Watch
   pairing**, copy the pairing token.
2. In the Zepp app, open **Food Log** settings and paste the token. If you
   regenerate it, paste the new value here.
3. Open Food Log on the watch and tap **Sync foods**. The widget shows the latest
   same-day summary cached by the app.

The relay uses phone loopback port 52841. Only one Health Bridge edition can
listen on that port at a time. No pairing token is embedded in the watch app
package. The standalone Android Food Log application is an AI-assisted meal
logger and is not a required companion for the watch app.

### Troubleshooting

- **Developer Mode is missing:** repeat **Profile → Settings → About** and tap
  the Zepp icon 7 times; update the Zepp app if needed.
- **QR code cannot be read:** open the PNG at full resolution on a monitor,
  increase screen brightness, avoid scaling/blur, and keep the whole QR inside
  the scanner frame. The QR includes the required quiet zone.
- **Watch family is not listed:** it is unsupported or not a round Zepp OS 3.0+
  watch. Do not try another model's package; installation can fail or behave
  incorrectly.
- **GitHub-hosted QR is rejected or fails to download:** this method is
  experimental and not yet confirmed in Zepp. Try the hardware-tested local
  Wi-Fi preview instead (`npm run preview -- --local --host <PC-LAN-IPv4>` on a
  PC connected to the same network), and report the observed Zepp scanner
  result. A hosted Zeus preview returning HTTP 400 / "resources do not exist"
  is a stale preview token or device-source registration problem, not an app bug.
- **Package download check:** compare a downloaded ZIP with `SHA256SUMS.txt` and
  `distribution.json`. The full `.zab` is not an individual watch installer.
- **Health Bridge sync fails:** confirm the token is saved in Food Log settings,
  Health Connect nutrition permissions are granted, and Health Bridge is the
  only listener on `127.0.0.1:52841`.

## Release assets and downloads

[GitHub Releases](https://github.com/Farmfield/food-log-public/releases/latest)
provide:

- `Food-Log-0.8.17-round-watches.zab`: full multi-device build archive with
  license notices; see [watch compatibility](COMPATIBILITY.md).
- One device-specific `food-log-<models>.zip` installation package per device
  bundle (the original `food-log-balance-2.zip` is unchanged).
- One `food-log-<models>-qr.png` Developer Mode QR per device bundle.
- [`distribution.json`](https://github.com/Farmfield/food-log-public/releases/latest/download/distribution.json):
  versioned machine-readable manifest of models, device sources, filenames,
  size, SHA-256 and URLs.
- `SHA256SUMS.txt`, `COMPATIBILITY.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md` and
  bundled third-party license notices.

GitHub-hosted installation is experimental until someone confirms the QR
through the official Zepp scanner. See
[hosting and redirect compatibility](docs/GITHUB_HOSTING.md) for the measured
GitHub response behavior and the distinction between confirmed and unconfirmed
parts of the protocol.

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

Every Zeus cloud preview upload invalidates the previous QR token. Use only the
newest `install-qr.png`. All six classic and latest-firmware Balance 2 device
sources are declared in the manifest.

## Release and distribution pipeline

The distribution pipeline extracts individual device ZIPs, validates them,
generates QR codes and `distribution.json`, and writes release documents:

```powershell
npm test
npm run verify:source
npm run build
npm run verify
npm run distribution
npm run verify:distribution
npm run verify:distribution:remote   # after publishing
npm run publish:distribution         # authenticated gh CLI; refuses to replace published packages
npm run release:prepare              # tests + build + distribution from the exact new archive
```

- `scripts/build-release.cjs` wraps the Zeus build, records the exact archive
  produced by that invocation in `dist/last-build.json`, strips Zeus
  intermediates (`.ip-package` together with the matching manifest
  `bundleInfo.csc` reference), and verifies that exact absolute archive path.
  `npm run release:prepare` passes that exact archive to the distribution step
  instead of picking an older same-version archive. Explicit `--input` can
  reproduce an intentionally selected published archive; automatic discovery
  only considers `dist/` and rejects multiple same-version candidates as
  ambiguous. The selected input path and SHA-256 are printed before extraction.
- `scripts/verify-package.cjs` resolves explicit absolute or repository-relative
  archive paths consistently with `build-distribution.cjs` (including the
  `release-input/<archive>.zab` layout used by GitHub Actions) while preserving
  automatic `dist/` discovery for existing build/preview commands.
- `scripts/build-distribution.cjs` (with shared libraries in `scripts/lib/`)
  reads the multi-device `.zab` manifest as the source of truth and discovers
  device bundles automatically. It rejects missing, duplicate, ambiguous or
  unknown device mappings, filename collisions, invalid nested archives, wrong
  app IDs/versions/names, manifest MD5 mismatches, dangling manifest intermediate
  references and embedded pairing credentials.
- Output directory replacement is guarded: protected source paths, repository
  root, filesystem root, input-archive overlaps, symlinks/junctions, arbitrary
  non-empty directories and unrelated QR files are rejected. New/empty output
  directories are allowed; previous generated outputs are replaced only when
  identified by an ownership marker or verified generated-file inventory. The
  complete staged distribution is verified before replacement and the previous
  output is restored if replacement fails. The same safeguards apply to
  configurable QR documentation directories.
- Output is written to `release/distribution/`; current QR images are also
  written to `docs/install-qr/` and the generated block in this README is
  updated.
- `scripts/verify-distribution.cjs` re-extracts/checks all packages, nested
  CRCs, licenses, credentials checks, SHA-256 checksums, and decodes every QR
  image to compare it with the intended `zpkd1://` URL. `--remote` performs
  public unauthenticated verification of the published release inventory and
  every published asset: `distribution.json` schema/content, `SHA256SUMS.txt`,
  all device ZIPs, all decoded QR payloads, the full `.zab` archive,
  compatibility documentation and license notices. It follows redirects,
  enforces timeouts/size limits, retries temporary propagation failures with
  bounds, avoids duplicate downloads, detects missing/duplicate/unexpected
  assets, and allows only explicitly documented legacy assets such as the
  original `install-qr.png` on `v0.8.17`.
- `scripts/publish-release.cjs` requires the publishing repository to match
  `distribution.repository`, validates the tag against `app.json` and the tagged
  source revision, creates new releases as drafts, uploads assets, validates the
  authenticated release inventory (names, sizes and SHA-256 digests), publishes
  the draft only after validation, and then runs public unauthenticated remote
  verification. Failed new releases stay drafts (or are returned to draft if
  public verification fails); interrupted uploads can be retried safely; existing
  published release status is never silently changed; already published
  `.zip`/`.zab` packages are never replaced with different bytes.
- The GitHub Actions `CI` workflow runs application tests, distribution tests
  (including an end-to-end mocked release workflow) and source verification. The
  `Release distribution` workflow is manually dispatched after the maintainer
  uploads the completed full `.zab` from a local Zeus build to a draft release:
  it validates the workflow tag through environment variables before
  downloading, verifies the tagged source revision matches `app.json`, requires
  exactly one full `.zab` asset, downloads into `release-input/`, verifies the
  archive using its absolute path, generates and verifies distribution
  packages/QRs/manifest, checks committed QR docs, and then uploads/publishes
  through `publish-release.cjs`. This avoids storing developer Zepp credentials
  in GitHub Actions. It uses the built-in `GITHUB_TOKEN` and requires no
  personal tokens, Zepp-hosted preview uploads or temporary signed CDN URLs.

The integrated Health Bridge Android installer fallback described in the
distribution design is **not** implemented in this release. It should only be
considered if direct GitHub-hosted installation is confirmed incompatible with
Zepp; neither `zpkd1://127.0.0.1` nor gallery QR selection is confirmed yet.
GitHub Pages is not enabled.

## Documentation

- `FOOD-LIST.txt` - catalogue reference.
- `food-catalog.sources.json` - nutrient and portion source assumptions.
- `device-support.json` - explicit model IDs, screen sizes, and widget capabilities.
- `COMPATIBILITY.md` - supported build targets and verification limits.
- `docs/GITHUB_HOSTING.md` - measured GitHub hosting behavior and confirmed vs
  unconfirmed Zepp installation details.
- `docs/install-qr/` - generated installation QR images for the current release.

The watch app never writes health records directly. Health Bridge owns the
authenticated loopback endpoint and the Health Connect write.

## License and maintenance

Project code and original assets are licensed under MIT. Bundled Noto Sans
fonts retain their [SIL Open Font License](LICENSE-NotoSans.txt). Roboto font
licenses are included alongside the fonts under `assets/`. Dependencies retain
their respective licenses. Vendored ZML code retains Apache 2.0; see
[third-party notices](THIRD_PARTY_NOTICES.md). License texts are also included
in the release build archive and published alongside the distribution files.

This is a maintainer-controlled project. Issues, pull requests, Discussions,
and the wiki are disabled. Cloning and independent forks remain welcome under
the license; no support or future updates are promised.
