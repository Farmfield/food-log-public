# Watch compatibility

Version **0.8.16**, code **40**. One source repository and one multi-device `.zab` release.

All rows below are configured build targets. Automated layout checks cover all five resolutions; release verification checks every device ID and device bundle. This does **not** mean every model has been tested on physical hardware. Newly added models require on-watch validation of pairing, saving, scrolling, buttons, and cards.

| Watch family | Round screen | Quick card | Full-screen widget |
| --- | --- | --- | --- |
| Balance | 480 × 480 | Yes | Yes |
| Balance 2 | 480 × 480 | Yes | Yes |
| Balance 2 XT | 480 × 480 | Yes | Not declared |
| Balance 3 | 480 × 480 | Yes | Not declared |
| Balance 3 Ti | 480 × 480 | Yes | Not declared |
| Balance Ultra | 480 × 480 | Yes | Not declared |
| Active Max | 480 × 480 | Yes | Not declared |
| Active 2 Round | 466 × 466 | Yes | Yes |
| Active 3 Premium | 466 × 466 | Yes | Not declared |
| Cheetah Pro | 480 × 480 | Yes | Not declared |
| Cheetah Round | 454 × 454 | Yes | Not declared |
| Cheetah 2 Pro | 466 × 466 | Yes | Not declared |
| Cheetah 2 Ultra | 480 × 480 | Yes | Not declared |
| T-Rex 3 | 480 × 480 | Yes | Not declared |
| T-Rex 3 Pro 44mm | 466 × 466 | Yes | Not declared |
| T-Rex 3 Pro 48mm | 480 × 480 | Yes | Not declared |
| T-Rex Ultra | 454 × 454 | Yes | Not declared |
| T-Rex Ultra 2 | 480 × 480 | Yes | Not declared |
| T-Rex Dual Solar | 466 × 466 | Yes | Not declared |
| GTR 4 | 466 × 466 | Yes | Yes |
| Falcon | 416 × 416 | Yes | Not declared |
| Active Edge | 360 × 360 | Yes | Not declared |

The full-screen widget is declared conservatively using [Zepp’s device list](https://docs.zepp.com/docs/reference/related-resources/device-list/). “Not declared” leaves it out of that model’s package; the app and summary quick card remain included. The model matrix also preserves newer variants found in the installed Zeus device catalogue.

Only round screens and firmware supporting API level 3.0 or above are targeted. T-Rex 2, GTR Mini, GTR 3 / 3 Pro, non-Zepp watches, square watches, and bands are excluded. Firmware versions and regional variants may affect installation; all 72 declared device IDs are recorded in [device-support.json](device-support.json).

## Installation and companion

This is a developer release, not an App Store listing. Build from source and generate a fresh Zeus preview QR following the [README](README.md#build). A GitHub `.zab` asset is the build archive, not a permanent preview QR. The developer app ID is 20016.

Health Bridge Public on Android is required for nutrition sync and saving to Health Connect. Pair with your own token in the Zepp settings page. iPhone nutrition saving is not supported by this Android companion workflow.

## Verification

- Automated UI checks at 480, 466, 454, 416, and 360 pixels, including nested picker layouts and history-view updates.
- Summary quick-card bounds, repeated taps, cache refresh, and stale-day handling at all resolutions.
- Package CRCs, app/version IDs, all 72 device sources, required assets, scaled ring dimensions, and per-device widget registration.
- Hardware testing remains separate; no claim of testing all 22 watch families is made.
