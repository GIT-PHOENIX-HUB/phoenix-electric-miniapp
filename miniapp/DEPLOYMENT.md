# Phoenix Electric Mini App — Deployment Guide

> These are instructions for a person. Nothing in this repo deploys anything.
> Host names, addresses and chat IDs are placeholders on purpose: this repo is public.

## Architecture
```
Customer taps a bot button, link or menu
        ↓
Telegram opens the app: https://echo.phoenixelectric.life/miniapp/
  (static files only)
        ↓
Customer sends a form or a question
        ↓
POST /api/miniapp/submit or /api/miniapp/chat
        ↓
phoenix-echo-bot checks the Telegram signature and the details
        ↓
The bot saves the request, offers it to the Phoenix runtime, and alerts staff in Telegram.
  The customer sees which of those really happened.
```

## Step 1: Upload the app files
All seven are needed: `index.html`, `style.css`, `config.js`, `design-system.js`, `sizing.js`, `danger-rules.js`, `app.js`.
```bash
# On the server
sudo mkdir -p /opt/phoenix-echo-gateway/miniapp

# From this repo's miniapp/ folder
scp index.html style.css config.js design-system.js sizing.js danger-rules.js app.js \
  <user>@<server>:/opt/phoenix-echo-gateway/miniapp/
```

## Step 2: Nginx
```nginx
# Inside the existing server block for echo.phoenixelectric.life
location /miniapp/ {
    alias /opt/phoenix-echo-gateway/miniapp/;
    index index.html;
}
location = /miniapp { return 301 /miniapp/$is_args$args; }
location /api/miniapp/ {
    proxy_pass http://127.0.0.1:18790;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 60s;
}
```
`Host` and `X-Forwarded-Proto` matter: the bot uses them to accept only its own address.
```bash
sudo nginx -t && sudo systemctl reload nginx
```
This Nginx block has not been run by the person who wrote it. Check it on the server first.

## Step 3: Connect the staff chat and switch on the bot side
The runtime does not store these forms yet, so **the staff alert is how the office finds out. Do not open the app
to customers until it works.** While it is off, the app asks customers to call instead.

Follow `runbooks/SETUP.md` in `phoenix-echo-bot` from step 1 to step 5. It is written for a person who does not program, and also
says how to find the number of the staff chat and what to set first when you upgrade. When you are done, these are set for the bot:

| Setting | What it is |
|---|---|
| `PHOENIX_TELEGRAM_ENABLED` | `true` |
| `PHOENIX_TELEGRAM_BOT_TOKEN` | The bot's token from BotFather. The runtime needs the same one |
| `PHOENIX_TELEGRAM_BOT_USERNAME` | The bot's name. Required: Telegram stays off without it |
| `PHOENIX_MINIAPP_NOTIFY_CHAT_ID` | The staff chat. The bot must be in it |
| `PHOENIX_MINIAPP_ENABLED` | `true` |
| `PHOENIX_TELEGRAM_MINIAPP_URL` | `https://echo.phoenixelectric.life/miniapp/` |
| `PHOENIX_MINIAPP_ALLOWED_ORIGIN` | `https://echo.phoenixelectric.life` |

When the bot starts it shows `Telegram: on` and `Staff alerts: on`. **If it does not, stop here.**

## Step 4: BotFather setup (see BOTFATHER_SETUP.md)

## Step 5: Test
1. Browser: https://echo.phoenixelectric.life/miniapp/ opens. Sending says to use Telegram. That is right.
2. Telegram: open your bot → tap the menu button → send one test request → Request Saved with a `PE-` number, and staff get a note with the same number.
3. Send a test maintenance request with a note and a preferred day. Staff can see both, with the name, phone, address and reference number.
4. Open the generator link below on your phone. The generator screen opens.

The bot also keeps every request in full in `.phoenix-intake/requests.jsonl` on its server, readable only by the account that runs it.

## Direct links
Put your bot's name in place of `<bot name>`, and try each link yourself before you give it to anyone.
```
Main App:      https://t.me/<bot name>?startapp
Generator:     https://t.me/<bot name>?startapp=generator
Service:       https://t.me/<bot name>?startapp=service
Maintenance:   https://t.me/<bot name>?startapp=maintenance
Question:      https://t.me/<bot name>?startapp=question
```

## Security
The bot's token is a password. If anyone may have seen it, replace it: step 7 of BOTFATHER_SETUP.md.
