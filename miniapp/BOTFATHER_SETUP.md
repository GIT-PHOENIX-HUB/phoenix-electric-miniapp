# BotFather Configuration

`<bot name>` below is the name you gave the bot. It ends in `bot`. The same name goes in `PHOENIX_TELEGRAM_BOT_USERNAME` in
phoenix-echo-bot, where it is required.

## 1. Bot Identity
- `/setname` → Phoenix Electric ⚡
- `/setdescription` → Licensed Colorado Electrical Contractor & Authorized Generac Dealer. Request service, size a generator, or book maintenance instantly.
- `/setabouttext` → 🔥 Phoenix Electric LLC | ⚡ CO License #101501 | Top 1% Contractor | ⛑️ Authorized Generac Sales & Service | 📍 Denver Metro & Northern Colorado | 📞 (720) 441-7499

## 2. Bot Profile Picture
- `/setuserpic` → Upload phoenix-icon-4k-transparent.png

## 3. Commands
`/setcommands` →
```
start - Open Phoenix Electric
service - Request electrical service
generator - Size a Generac generator
maintenance - Book generator maintenance
help - Get help or contact info
terms - Terms of service
support - Customer support
```

## 4. Menu Button (Mini App Launch)
- `/setmenubutton` → URL: `https://echo.phoenixelectric.life/miniapp` → Button text: `⚡ Phoenix Electric`

## 5. Main Mini App (Profile Button)
- Bot Settings > Configure Main Mini App → URL: `https://echo.phoenixelectric.life/miniapp`

## 6. Payments (Phase 2)
- `/mybots` → `<bot name>` → Payments → Stripe TEST MODE first

## 7. Security
If the token may have been seen by anyone: `/mybots` → `<bot name>` → API Token → Revoke current token. Put the new one in
`PHOENIX_TELEGRAM_BOT_TOKEN` for the bot and the runtime, and restart both. Until then the bot cannot answer anyone.
