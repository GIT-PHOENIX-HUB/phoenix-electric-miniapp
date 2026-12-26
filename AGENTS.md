# Rules for agents working in this repo

This is what Phoenix Electric's customers see. It is public, and so is the repo.

## Hard rules
- Never commit customer data, keys, tokens, internal addresses, private prices or staff details.
- No deletion. Move a replaced file to `archive/<name>-<date>/` with a short README saying why.
- No force push, no direct commits to `main`. Open a draft pull request; Shane decides merges.
- Never deploy or message a real person from here.

## What the app must never do
- Say a request was received unless the bot answered `received: true` with a receipt number.
  `saved` and `alerted` both true means "saved, and our staff were alerted". Anything else means "please call". `tg.sendData` gives no result and does
  nothing unless the app was opened from a chat keyboard button, so it is never proof.
- Show a generator model or price before an item is picked, or a unit smaller than what was picked.
- Hide the 911 message when someone picks Emergency or types danger words, or remove the fixed 911 line on the
  forms and chat. It covers words no list knows. Every 911 message is in English and Spanish.
- Have danger rules of its own. `miniapp/danger-rules.js` is the same file as `src/danger-rules.js` in phoenix-echo-bot.
  Change both together, with its hash: `contract/danger-rules.sha256` here, `tests/fixtures/danger-rules.sha256` there.
  The rules have two levels: `certain` shows the full red warning, `possible` a shorter one. Every box a customer can type in is checked.
- Name a generator model or a price when the load comes within `ROOM_BELOW_RATING` (`miniapp/sizing.js`) of the unit's rating:
  those go to an electrician. That number is a placeholder until a licensed electrician confirms it. Never call a sum of picked
  items a "whole home" size, and never add an electrical value (watts, a margin, a derating) that an electrician has not given.
- Size a home without a home size, or give a model for a home over 4,500 sq ft.
- Show a generator size without saying a licensed electrician must confirm it.
- Invent a sizing rule. Add a missing one to the list in `BUILD_DOC.md` instead.
- Call a visit booked. Staff confirm bookings.
- Lose what the customer typed when sending fails.
- Name a Telegram bot, in the app, a link or a document. The name is a setting of phoenix-echo-bot (`PHOENIX_TELEGRAM_BOT_USERNAME`).

## Working here
- Node 22. `npm ci`, then `npm run check`. Write the failing test first.
- `tests/helpers/app.js` opens the real page with a stand-in Telegram and server.
- `contract/submissions.json` is what the bot expects. Change it together with
  `tests/fixtures/miniapp-submissions.json` in phoenix-echo-bot, then run `npm run test:fit`.
- New files in `miniapp/` must also be added to the upload list in `miniapp/DEPLOYMENT.md`.
