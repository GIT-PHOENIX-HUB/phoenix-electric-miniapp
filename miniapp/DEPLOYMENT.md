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

## Step 3: Switch on the bot side
Follow `runbooks/channels/MINI-APP.md` in `phoenix-echo-bot`.

## Step 4: BotFather setup (see BOTFATHER_SETUP.md)

## Step 5: Test
1. Browser: https://echo.phoenixelectric.life/miniapp/ opens. Sending says to use Telegram. That is right.
2. Telegram: Open @PhoenixEchoBot → tap menu button → send one test request → Request Saved with a `PE-` number, and staff get a note with the same number.
3. Deep link: https://t.me/PhoenixEchoBot?startapp=generator

## Step 6: Make sure a person gets every request
The runtime does not store these forms yet, so **the staff alert is how the office finds out. Do not open the app
to customers until it works.** Set `PHOENIX_MINIAPP_NOTIFY_CHAT_ID` in `phoenix-echo-bot`. While it is off, the app
asks customers to call instead.

To check it, send a test maintenance request with a note and a preferred day. Confirm that staff can see both, with
the name, phone, address and reference number. The bot also keeps every request in full in
`.phoenix-intake/requests.jsonl` on its server, readable only by the account that runs it.

## Direct Links
```
Main App:      https://t.me/PhoenixEchoBot?startapp
Generator:     https://t.me/PhoenixEchoBot?startapp=generator
Service:       https://t.me/PhoenixEchoBot?startapp=service
Maintenance:   https://t.me/PhoenixEchoBot?startapp=maintenance
Question:      https://t.me/PhoenixEchoBot?startapp=question
```

## Security
Rotate bot token after deployment via BotFather.
