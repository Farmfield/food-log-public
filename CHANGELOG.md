# Changelog

## 0.8.17 (code 41) — 2026-12-17

- Corrected the installed app name and localized Zepp label to **Food Log**.
  The repository retains its `food-log-public` name.
- Package verification now checks the installed name in every device bundle.
- Added the GitHub distribution pipeline: one installable ZIP and QR image per
  device bundle, `distribution.json`, complete checksums, local and remote
  verification, a reusable release workflow and distribution tests. GitHub-hosted
  QR scanning through Zepp remains experimental and unconfirmed on hardware.
- Corrected release-tooling reliability: absolute/repository-relative archive
  path handling, exact build-archive selection for `release:prepare`, removal of
  dangling `.ip-package` manifest metadata, guarded output replacement with
  rollback, full published-asset remote verification, draft release publication
  after authenticated inventory validation, repository/tag/source validation and
  end-to-end release pipeline tests.

## 0.8.16 (code 40) — 2026-12-17

- One multi-device release for 22 round-watch model families and 72 device IDs.
- Adapted app controls, nested food pickers, history views, and artwork for
  480, 466, 454, 416, and 360 pixel round screens.
- Replaced the launcher-only quick card with a cached daily nutrition summary.
  The entire card remains tappable and refreshes on resume.
- Kept the full-screen widget on models declared to support it; all targets
  include the shortcut card.
- Added release checks for complete device coverage, widget registration,
  and actual packaged artwork dimensions.
- Additional watches are build targets awaiting physical-watch validation.

## 0.8.15 (code 39) — 2026-12-17

- Initial MIT-licensed public source release and Balance 2 developer package.
- Established maintainer-controlled development with external contributions
  disabled on GitHub.
