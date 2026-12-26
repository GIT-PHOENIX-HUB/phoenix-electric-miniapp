# Phoenix Electric Telegram Mini App

The app Phoenix Electric customers open inside Telegram.

| Screen | What it does |
|---|---|
| Request Service | Sends a service request, with urgency, address or shared location |
| Size My Generator | Estimates a Generac size. A licensed electrician must confirm it, and the screen says so |
| Generator Maintenance | Asks for a visit, with a preferred day. Not booked until staff confirm |
| Ask a Question | An automated assistant. The conversation can be turned into a service request |
| About | Licences, service area, contact |

Name, phone and address are typed once and filled in on the other forms while the app is open.

Requests go to [phoenix-echo-bot](https://github.com/GIT-PHOENIX-HUB/phoenix-echo-bot), which checks
them and passes them to the Phoenix runtime.

## Files

```
miniapp/            the app: plain HTML, CSS and JavaScript, no build step
  index.html        every screen
  app.js            forms, sending, retries, chat
  danger-rules.js   which words mean danger, and the 911 wording (same file as in the bot)
  sizing.js         generator sizing rules, and what they leave out
  config.js         server address
  DEPLOYMENT.md     how a person puts it live
  BOTFATHER_SETUP.md
contract/           the exact requests the app sends, shared with the bot's tests
tests/              see below
archive/            replaced files, kept with notes
```

## Checks

```bash
npm ci
npm run check         # lint and the main tests
npm run test:fit      # real app + real bot + stand-in runtime; needs phoenix-echo-bot beside this repo
npm run test:real     # real app + real bot + real runtime code; see the top of the test file
npm run test:layout   # phone-sized browser; needs Playwright with Chromium
```

Tests use stand-ins and made-up customers. They contact no one.

## Related

- [phoenix-echo-bot](https://github.com/GIT-PHOENIX-HUB/phoenix-echo-bot): the server side
- [phoenix-command-app](https://github.com/GIT-PHOENIX-HUB/phoenix-command-app): the employee app, once in this repo

The first version of this app was written by Browser Echo (BBB), Phoenix Electric's browser-based AI agent.

---

*Phoenix Electric: Colorado Licensed Electrical Contractor #101501, Authorized Generac Dealer. Proprietary.*
