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
| Customer request → gateway → runtime | The runtime's form routes are placeholders, so the bot saves requests and alerts staff. Checked against the real runtime code with `npm run test:real` |
| Telegram notification to staff | Built in the bot with retries. Off until a chat ID is set, and the app asks customers to call until then |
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
- Any load of 22 kW or more. The app gives no size and asks the customer to send their details

Rules in use that need an electrician's approval. Each takes the larger answer:

- No coverage choice cuts the load. Essentials Only used to take 25% off, which could go below what was picked
- A home size is required. Each choice counts as the top of its range. "I don't know" counts as 4,500 sq ft
- A home over 4,500 sq ft gets no model or price. An electrician sizes it
- A home counts for at least 1.5 watts per square foot, as in the runtime
- Under 8 kW of load gets at least a 14 kW unit, under 14 kW at least 18 (shown as 20), under 22 kW at least 22,
  as in the runtime. The 7, 10, 16 and 24 kW units are therefore never the first suggestion

**Open question for the electrician: how much room to leave for altitude and natural gas.** Both lower what a
generator can deliver. Today the app can suggest a 22 kW unit for a load of 21.9 kW, and only says that they are not counted.

The runtime also has its own list of units and prices, different from this app's. Staff see what the customer saw.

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
