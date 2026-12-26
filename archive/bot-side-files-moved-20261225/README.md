# Archived: bot-side files (moved 2026-12-25)

These two files were pieces for the gateway to copy in. The gateway now has its own versions, so
nothing uses these. `BUILD_DOC.md` had this move on its list.

| File | Now lives in `phoenix-echo-bot` |
|---|---|
| `server-handler.js` | `src/miniapp-routes.js` (requests), `src/http-auth.js` (sign-in check), `src/miniapp-notify.js` (staff note) |
| `bot-commands.js` | `src/adapters/telegram-commands.js` |

Do not copy these back:
- The sign-in check here accepts old signatures forever. The gateway's check expires after an hour.
- The `tel:` buttons here are not a link type Telegram documents for inline buttons.
