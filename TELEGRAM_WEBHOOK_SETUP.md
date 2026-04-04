# Telegram Bot Webhook Setup

## Overview

The backend now supports **webhooks** instead of polling for Telegram bot updates. This prevents the `409 Conflict` error when multiple instances run and is the recommended production approach.

---

## How It Works

- **Polling (dev)**: Bot continuously polls Telegram for updates. Only one instance can poll at a time.
- **Webhook (production)**: Telegram sends updates to your server endpoint. Multiple instances can receive webhooks safely.

---

## Environment Variables

Add these to your Render service (or `.env` file):

```env
# Required: Your bot token from @BotFather
TELEGRAM_BOT_TOKEN=83xxxxxx:AAxxxxxxxxxxxxxxxxxxxxx

# Webhook configuration (production only)
TELEGRAM_WEBHOOK_URL=https://your-backend.onrender.com
TELEGRAM_WEBHOOK_PATH=/api/telegram/webhook
TELEGRAM_WEBHOOK_SECRET=some-random-secret-string-here

# Optional: Admin chat for alerts
TELEGRAM_ADMIN_CHAT_ID=123456789
TELEGRAM_ADMIN_IDS=123456789,987654321
```

### Variable Details

| Variable | Description | Example |
|----------|-------------|---------|
| `TELEGRAM_BOT_TOKEN` | Bot token from @BotFather | `123456:ABC-DEF...` |
| `TELEGRAM_WEBHOOK_URL` | Your backend's public URL | `https://your-app.onrender.com` |
| `TELEGRAM_WEBHOOK_PATH` | Webhook endpoint path | `/api/telegram/webhook` |
| `TELEGRAM_WEBHOOK_SECRET` | Secret to verify webhook requests | `my-secret-string` |

---

## Setup Steps

### 1. Get Your Bot Token

If you don't have one yet:
1. Message [@BotFather](https://t.me/BotFather) on Telegram
2. Send `/newbot` and follow prompts
3. Copy the token (e.g., `123456789:ABC-DEF...`)

**⚠️ CRITICAL**: The token in your error log is now public. You **must** revoke it:
1. Message [@BotFather](https://t.me/BotFather)
2. Send `/mybots` → select your bot → API Token → Revoke current token
3. Generate a new token and update your env vars

### 2. Configure Render Environment

In your Render dashboard:

1. Go to your backend service → Environment
2. Add these variables:
   ```
   TELEGRAM_BOT_TOKEN=<your-new-token>
   TELEGRAM_WEBHOOK_URL=https://your-backend.onrender.com
   TELEGRAM_WEBHOOK_PATH=/api/telegram/webhook
   TELEGRAM_WEBHOOK_SECRET=<generate-random-string>
   ```
3. Save changes (triggers redeploy)

### 3. Generate Webhook Secret

Create a random secret string (32+ characters):

```bash
# On Linux/Mac
openssl rand -hex 32

# On Windows PowerShell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))

# Or just use a password generator
```

### 4. Deploy and Verify

After deploy, your bot will automatically:
- Detect webhook config
- Call `setWebHook` on Telegram API
- Start receiving updates at `/api/telegram/webhook`

Check logs for:
```
"Telegram bot webhook configured"
```

---

## Testing Locally

For local development, **leave webhook vars empty** to use polling:

```env
# .env (local)
TELEGRAM_BOT_TOKEN=your-token
# No TELEGRAM_WEBHOOK_URL = uses polling
```

**Important**: Only run ONE local instance at a time or you'll get 409 errors.

---

## Webhook Endpoint

The webhook endpoint is automatically registered at:

```
POST https://your-backend.onrender.com/api/telegram/webhook
```

Telegram will:
1. Send updates as POST requests
2. Include `X-Telegram-Bot-Api-Secret-Token` header (if you set `TELEGRAM_WEBHOOK_SECRET`)
3. Expect 200 response

The backend validates the secret token and processes updates via `bot.processUpdate(req.body)`.

---

## Troubleshooting

### Still Getting 409 Errors

**Cause**: Another instance is still polling.

**Fix**:
1. Manually delete webhook: `https://api.telegram.org/bot<YOUR_TOKEN>/deleteWebhook`
2. Or set webhook via curl:
   ```bash
   curl -X POST https://api.telegram.org/bot<YOUR_TOKEN>/setWebHook \
     -d "url=https://your-backend.onrender.com/api/telegram/webhook" \
     -d "secret_token=<YOUR_SECRET>"
   ```

### Webhook Not Receiving Updates

**Check**:
1. Webhook URL is publicly accessible (not localhost)
2. Server responds with 200 status
3. Secret token matches in env and Telegram
4. Run: `https://api.telegram.org/bot<YOUR_TOKEN>/getWebhookInfo` to see webhook status

### Bot Commands Not Working

**Check**:
1. Bot is initialized: look for `"Telegram bot initialized successfully"` in logs
2. Commands are registered in [backend/services/telegramBot.js](backend/services/telegramBot.js)
3. Send `/start` to your bot to test

---

## Production Checklist

- [x] Revoked old bot token (the one in logs)
- [ ] Generated new bot token
- [ ] Set `TELEGRAM_BOT_TOKEN` in Render env vars
- [ ] Set `TELEGRAM_WEBHOOK_URL` (e.g., `https://yourdomain.onrender.com`)
- [ ] Set `TELEGRAM_WEBHOOK_SECRET` (random 32+ char string)
- [ ] Deployed and verified webhook is active
- [ ] Tested bot commands in Telegram
- [ ] Removed webhook vars from local `.env` (use polling locally)

---

## App Center Launch Readiness (Added)

Use this quick list when preparing Telegram App Center submission:

- [ ] Set `TELEGRAM_INIT_DATA_MAX_AGE_SECONDS` in backend env (recommended: `86400`).
- [ ] Confirm backend enforces `auth_date` freshness and timing-safe hash compare.
- [ ] Publish Privacy Policy URL: `/privacy.html`.
- [ ] Publish Terms of Service URL: `/terms.html`.
- [ ] Verify Privacy/Terms links are visible inside the Mini App UI footer.
- [ ] Verify `CORS_ORIGINS` includes your production Mini App domain.
- [ ] Confirm webhook secret validation is enabled in production.

### Suggested Submission URLs

- Privacy Policy: `https://your-frontend-domain/privacy.html`
- Terms of Service: `https://your-frontend-domain/terms.html`

---

## Key Files

- [backend/services/telegramBot.js](backend/services/telegramBot.js) - Bot initialization, webhook handler
- [backend/server.js](backend/server.js) - Webhook route registration
- [backend/.env.example](backend/.env.example) - Example env vars

---

## References

- [Telegram Bot API: setWebhook](https://core.telegram.org/bots/api#setwebhook)
- [node-telegram-bot-api Docs](https://github.com/yagop/node-telegram-bot-api)
- [Render Environment Variables](https://render.com/docs/environment-variables)
