# Build Doc: phoenix-electric-miniapp
**Owner:** GIT-PHOENIX-HUB | **Last Updated:** 2026-12-25

"Done" below means built and tested on branch `claude/miniapp-buildout`. Nothing here is live until
Shane merges and deploys it.

## Mini app

| Objective | State |
|---|---|
| Test setup | Done: `npm test`, plus `test:fit` and `test:layout` |
| Service request, generator sizing, maintenance booking, ask a question | Done |
| Customer intake | Done: shared contact details, and a chat that becomes a request |
| Input checks, clear errors, retry | Done |
| Phone layout | Done: checked in Chromium at 320 and 390 wide, dark and light. Not checked on a real phone |
| Customer request → gateway → runtime | Done against a stand-in runtime |
| Telegram notification to staff | Built in the bot, switched off until a chat ID is set |
| Move `server-handler.js` and `bot-commands.js` to the gateway repo | Done; old copies are in `archive/` |
| CI on pull requests | Done: `.github/workflows/ci.yml` |
| Agent rules | Done: `AGENTS.md`, `CLAUDE.md` |
| Live on the server, connected to the live gateway | **Needs Shane** |

## Command app

It was removed from this repo in March 2026 (see `archive/`) and lives in `phoenix-command-app`. Its
objectives, from TypeScript cleanup to Azure deployment, belong in that repo's build doc.

## Sizing rules that are missing

The app uses only the rules it already had and guesses at nothing else. These need an electrician's
decision before the tool can account for them:

- Altitude
- Natural gas or propane
- Starting power for motors such as A/C and pumps
- The size of the electrical panel
- Any load above 24 kW. The app gives no size and asks the customer to send their details
- Home size alone. The rule counts half a watt per square foot, so a large home with no items picked still
  gets the smallest unit. The app now says that is not a useful estimate, but the rule is unchanged

## Stack decisions

| Decision | Choice | Why |
|---|---|---|
| App framework | None | Small app in a phone web view |
| Tests | Node's built-in runner with jsdom | Runs the real page; one small dependency |

## Change process

1. Branch from main.
2. Small, clear commits.
3. Pull request with a description.
4. Review by @GIT-PHOENIX-HUB/humans-maintainers.
5. CI passes.
6. Squash merge to main.

No force push. No direct commits to main. No deletion without the `guardian-override-delete` label.
