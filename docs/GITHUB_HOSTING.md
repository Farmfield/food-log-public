# GitHub hosting and `zpkd1://` compatibility

This document separates what has been verified from what still requires a real
Zepp Developer Mode scan. The distribution tooling is designed around the
verified parts and avoids relying on unconfirmed behavior.

## Confirmed: local Zeus installation

The installed Zeus CLI (`@zeppos/zeus-cli` 1.10.3) implementation in
`node_modules/@zeppos/zeus-cli/private-modules/zeppos-app-utils/dist/modules/build.js`
(`createLocalPreviewServer`) does the following for `zeus preview --local`:

1. Builds a multi-device `.zab` and reads `manifest.json`.
2. Selects the device-specific `.zpk` and writes its unchanged binary contents
   to a temporary `.zip` file.
3. Serves that file on a local HTTP server at `/<workspace>.zip` with:
   - `HTTP 200`
   - `Content-Type: application/zip`
   - `Content-Length: <exact package byte size>`
4. Encodes the QR payload as:
   `zpkd1://<LAN IPv4>:<port>/<path>.zip`

This local Wi-Fi flow was tested on an Amazfit Balance 2 and is the
hardware-confirmed installation method for this project. It proves that Zepp
Developer Mode installs from a `.zip` containing `device.zip` and `app-side.zip`
served over HTTP with the `zpkd1://` scheme. It does **not** prove how Zepp
handles `github.com` as the host, HTTPS, redirects or
`application/octet-stream`.

## Verified: GitHub package downloads

Measured against the versioned `v0.8.17` release on 2026-12-17 with a plain
HTTP client following redirects (no cookies, authentication or browser):

### Versioned release URL (used in generated QRs)

Example:
`https://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-balance-2.zip`

| Property | Measured behavior |
| --- | --- |
| Initial response | `302` to `release-assets.githubusercontent.com/github-production-release-asset/...` |
| Redirect count | 1 |
| Final response | `200` |
| Final `Content-Type` | `application/octet-stream` (not `application/zip`) |
| Final `Content-Length` | `1660205` (exact package size) |
| Final `Content-Disposition` | `attachment; filename=food-log-balance-2.zip` |
| Authentication / cookies | Not required |
| Final bytes | SHA-256 `b8dfa192193f24e9aed72869f29652b27bf7b94a8e46dc9e8340a1a43c7308ef` — matches the package |
| Redirect target | Temporary signed CDN URL with an expiry (about one hour in the observed run) |

The initial `github.com` URL is stable for the versioned release. The signed CDN
URL in the `Location` header is temporary and is **never** placed in a QR code,
manifest or README.

### `releases/latest/download` URL (not used in generated QRs)

Example:
`https://github.com/Farmfield/food-log-public/releases/latest/download/food-log-balance-2.zip`

- `302` from `releases/latest/download/...` to the versioned
  `releases/download/v0.8.17/...` URL (this response also sets GitHub session
  cookies for browsers, but following the redirect does not require a cookie
  jar).
- `302` from the versioned URL to the same kind of signed CDN URL.
- Final `200`, `application/octet-stream`, `Content-Length: 1660205`, same
  SHA-256 bytes.

Because the latest route adds an extra redirect and resolves to whichever
release GitHub currently marks latest, the generated installation QRs use the
version-specific URL instead. Whether Zepp accepts either route remains
unconfirmed.

### HTTP-to-HTTPS behavior

Requesting `http://github.com/.../releases/download/v0.8.17/food-log-balance-2.zip`
returns `301` with `Location: https://github.com/...`, followed by the normal
`302` to the CDN and final `200` (3 redirects total). Generated `zpkd1://` URLs
do not embed `http://` or a temporary CDN URL.

### Other hosting options

- **GitHub Pages** is not enabled. The project rules require explicit approval
  before enabling a new public website or static hosting surface, and no
  evidence yet shows that it is necessary.
- **Temporary signed asset URLs** are not suitable for QR payloads because they
  expire.
- **Android-hosted loopback server** (Health Bridge fallback) is not implemented
  in this release. Two assumptions remain unconfirmed: whether Zepp accepts a
  `zpkd1://127.0.0.1` address, and whether Zepp Developer Mode allows selecting a
  QR image from the phone gallery.

## Unconfirmed: direct GitHub QR installation in Zepp

The generated QR payloads look like:

`zpkd1://github.com/Farmfield/food-log-public/releases/download/v0.8.17/food-log-balance-2.zip`

`zpkd1://` does not itself prove HTTPS, port rules or redirect handling; the
only hardware-confirmed evidence is the local Zeus server behavior above. The
following still require testing by a person scanning the QR through the
official Zepp app's Developer Mode scanner:

1. Whether Zepp accepts `github.com` as the `zpkd1://` host without an explicit
   port.
2. Whether Zepp follows the GitHub `302` redirect to
   `release-assets.githubusercontent.com`.
3. Whether Zepp accepts the final `application/octet-stream` response and
   `Content-Disposition: attachment` headers instead of the `application/zip`
   response used by Zeus's local server.
4. Whether the version-specific path and long multi-model filename are accepted
   by the scanner.

Until that test is completed successfully, GitHub-hosted QR installation is
marked **experimental / unconfirmed** in the README and release notes. The
packages themselves, redirect targets and SHA-256 checksums are verified by
`npm run verify:distribution:remote`.

## Post-publish verification of v0.8.17

`npm run verify:distribution:remote` performs public, unauthenticated
verification of the release inventory and all 30 published distribution assets:
`distribution.json`, `SHA256SUMS.txt`, all 10 device-specific packages, all 10
QR PNG images (decoded and compared with their exact `zpkd1://` payloads), the
full multi-device `.zab` archive, `COMPATIBILITY.md` and the license notices.
Every download returned HTTP 200 after 1 redirect, with
`Content-Type: application/octet-stream`, a matching `Content-Length` and
matching SHA-256. The legacy `install-qr.png` asset on `v0.8.17` is explicitly
allowed by the verifier's documented legacy-asset list without downloading or
modifying it. GitHub can take a short moment to make a newly uploaded asset
available on its versioned URL; remote verification uses bounded retries for
temporary propagation failures such as a brief 404.

The release workflow (`Release distribution`) creates/uploads into a draft,
validates the authenticated asset inventory, publishes the draft only after
validation, and performs this public verification afterward. Failed or
incomplete draft releases remain drafts; already published releases are never
silently unpublished or replaced with different package bytes.

## Status summary

| Method | Status |
| --- | --- |
| Local Wi-Fi Zeus preview | Confirmed on Amazfit Balance 2 hardware |
| GitHub package download + SHA-256 | Verified for every device package |
| Direct GitHub-hosted QR through Zepp scanner | Unconfirmed; requires hardware scan |
| Optional Android-hosted loopback installer | Not implemented; assumptions unconfirmed |
