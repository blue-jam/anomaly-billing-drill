# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

A Google Apps Script (GAS) "fire drill" tool: sends dummy anomaly-billing emails (fake AWS overage
alerts, domain renewal penalties, fraud alerts, collection notices, etc.) to the user's own inbox at
random times, converging on a target number of sends per month via a simple Poisson-process
probability model. It is a single-file container-bound script developed locally with `clasp` + `pnpm`
and deployed to a Google Sheet.

## Commands

```bash
pnpm install          # install devDependencies (clasp, typescript, @types/google-apps-script)
pnpm run typecheck    # tsc --noEmit against src/Code.ts
pnpm run clasp:login  # authenticate clasp with a Google account
pnpm run clasp:create # create a new bound Sheets + Apps Script project (writes .clasp.json)
pnpm run clasp:push   # push src/ to the linked Apps Script project
pnpm run clasp:open   # open the Apps Script editor in a browser
```

There are no automated tests (GAS logic is verified by running `setup()` / `checkAndSend()` manually
in the Apps Script editor and inspecting the Execution log + the three sheets it manages).

## Architecture

- [src/Code.ts](src/Code.ts) — the entire script. Two entry points:
  - `setup()`: idempotent. Creates/seeds the `設定` (config), `メールテンプレート` (templates,
    20 hardcoded entries: 15 Japanese + 5 English), and `送信ログ` (send log) sheets, and installs a
    time-driven trigger for `checkAndSend()` if one doesn't already exist. Never overwrites a sheet
    that already has data rows, so it's safe to re-run.
  - `checkAndSend()`: the function a time-driven trigger calls. Reads `MONTHLY_COUNT` from `設定` and
    counts this month's sends from `送信ログ` to derive `remainingNeeded`, computes a send probability
    (`remainingNeeded / remainingTriggersThisMonth`, based on `TRIGGER_INTERVAL_HOURS` and the current
    day-of-month), and only sends when `Math.random() < probability`. `TRIGGER_INTERVAL_HOURS` (top of
    the file) must match whatever interval the installed trigger actually runs at.
- [src/appsscript.json](src/appsscript.json) — GAS manifest (timezone `Asia/Tokyo`, least-privilege
  OAuth scopes: `spreadsheets.currentonly`, `script.send_mail`, `script.scriptapp`).
- `.clasp.json` is gitignored (contains the environment-specific scriptId); `.clasp.json.example` is
  the template to copy from.
- [.github/workflows/deploy.yml](.github/workflows/deploy.yml) pushes `main` to the linked Apps Script
  project via `clasp push`. All Actions are pinned to a commit SHA (not a tag) as a supply-chain
  precaution; `CLASPRC_JSON` and `CLASP_SCRIPT_ID` repo secrets are required for it to run.

## Conventions specific to this repo

- devDependencies are pinned to exact versions (no `^`/`~`) that were already at least a week old at
  the time they were added, as a supply-chain precaution — check `npm view <pkg> time` before bumping.
- Internal helper functions in `src/Code.ts` use a trailing underscore (GAS convention for
  "not intended to be run directly from the script editor's function picker").
