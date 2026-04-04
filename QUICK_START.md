# Quick Start Guide - Telegram Mini App Authentication

## 🚀 Get Started in 5 Minutes

### Step 1: Clone/Update Project
```bash
cd d:/Projects/OneMoveGame
```

### Step 2: Backend Setup
```bash
cd backend

# Copy example env
cp .env.example .env

# Edit .env with your values
# - TELEGRAM_BOT_TOKEN (get from @BotFather on Telegram)
# - MONGODB_URI (local or Atlas)

npm install
npm start
```

**Expected Output:**
```
╔════════════════════════════════════════╗
║   🎮 One Move Game Backend Server    ║
╠════════════════════════════════════════╣
║  Server: http://localhost:5000        ║
║  Health: http://localhost:5000/health ║
║  Environment: development             ║
╚════════════════════════════════════════╝
```

### Step 3: Frontend Setup (New Terminal)
```bash
cd d:/Projects/OneMoveGame

# Copy example env
cp .env.example .env.local

npm install
npm run dev
```

**Expected Output:**
```
  VITE v4.x.x  ready in xxx ms

  ➜  Local:   http://localhost:5173/
  ➜  press h to show help
```

### Step 4: Login with Test Data
- Open `http://localhost:5173`
- You'll see the Telegram Login Screen
- Enter a test user ID (or use default `123456789`)
- Click "Test Login"
- You're in! 🎮

---

## 📱 How It Works

### Development Mode
```
App → Not in Telegram → Show Test Login
     → Enter test user ID → Get test Telegram data
     → Send to backend → Authenticate → Success!
```

### Production Mode
```
Telegram Mini App → Telegram SDK initializes
                 → Pass initData to app
                 → Send to backend
                 → Verify HMAC signature
                 → Authenticate → Success!
```

---

## 🗄️ Database

### Option 1: Local MongoDB
```bash
# Install: https://www.mongodb.com/try/download/community

# Start:
mongod

# Check connection:
mongo mongodb://localhost:27017/one-move-game
```

### Option 2: MongoDB Atlas (Cloud - Recommended)
```
1. Go to https://www.mongodb.com/cloud/atlas
2. Create account & cluster
3. Get connection string
4. Add to backend/.env:
   MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/one-move-game
```

---

## 🔧 Environment Variables

### Backend (.env)
```env
NODE_ENV=development
MONGODB_URI=mongodb://localhost:27017/one-move-game
JWT_SECRET=any-random-string-here-32-chars-min
TELEGRAM_BOT_TOKEN=your-bot-token-from-botfather
PORT=5000
CORS_ORIGIN=http://localhost:5173
REFERRAL_REFERRED_TON_MIN=0.01
REFERRAL_REFERRED_TON_MAX=0.04
```

### Frontend (.env.local)
```env
VITE_API_URL=http://localhost:5000/api
VITE_DEBUG=true
```

---

## 🤖 Telegram Bot Setup

### Get Bot Token
1. Open Telegram → Search **@BotFather**
2. `/start` → `/newbot`
3. Enter bot name & username
4. Copy the token
5. Add to backend/.env as `TELEGRAM_BOT_TOKEN`

### For Mini App (Production)
1. In BotFather, `/setdomain`
2. `/newapp` to create Mini App
3. Deploy frontend to your domain
4. Point to your domain

---

## 📊 File Structure

**New Files Created:**
```
✅ backend/utils/telegram.js - Telegram verification & test data
✅ backend/.env.example - Environment template
✅ src/services/telegram.js - Telegram SDK wrapper
✅ src/utils/persistence.js - Local data caching
✅ src/components/screens/TelegramLoginScreen.jsx - Login UI
✅ .env.example - Frontend env template
✅ TELEGRAM_AUTH_SETUP.md - Complete guide
✅ DEPENDENCIES_UPDATE.md - Package info
✅ this file
```

**Updated Files:**
```
✏️ backend/models/User.js - Added Telegram fields
✏️ backend/middleware/auth.js - Added Telegram verification
✏️ backend/routes/auth.js - Added Telegram endpoints
✏️ src/services/api.js - Added Telegram auth API
✏️ src/App.jsx - Integrated authentication flow
```

---

## 🧪 Testing

### Test Endpoints

**Get test data:**
```bash
curl -X POST http://localhost:5000/api/auth/telegram/test \
  -H "Content-Type: application/json" \
  -d '{"userId": 123456789}'
```

**Authenticate:**
```bash
curl -X POST http://localhost:5000/api/auth/telegram \
  -H "Content-Type: application/json" \
  -d '{"initData": "your-init-data-here"}'
```

**Check health:**
```bash
curl http://localhost:5000/health
```

---

## ⚠️ Common Issues

### MongoDB Connection Failed
```
❌ Error: connect ECONNREFUSED 127.0.0.1:27017

✅ Solution:
- Ensure MongoDB is running: mongod
- Check MONGODB_URI in .env
- Verify port 27017 is open
```

### CORS Error
```
❌ Access denied from http://localhost:5173

✅ Solution:
- Add to CORS_ORIGIN in backend/.env
- Format: http://localhost:5173
- Restart backend server
```

### Token Expired
```
❌ "Not authorized, token failed"

✅ Solution:
- Clear localStorage & reload
- Re-login to get new token
- Tokens expire after 30 days
```

### Invalid Telegram Data
```
❌ "Hash verification failed"

✅ Solution:
- Ensure TELEGRAM_BOT_TOKEN is correct
- In dev mode, NODE_ENV must be "development"
- Use the test endpoint to generate valid data
```

---

## 📈 Features

✅ **Telegram Mini App Login** - Secure auth via Telegram  
✅ **Test Mode** - Mock Telegram data for development  
✅ **Automatic User Creation** - New users registered on first login  
✅ **Local Persistence** - Reduced server calls for game data  
✅ **JWT Authentication** - Secure token-based sessions  
✅ **MongoDB Storage** - Persistent user data in cloud  
✅ **Session Management** - Automatic logout on token expiry  
✅ **Cached Data** - Puzzles, leaderboard, progress stored locally  

---

## 🔐 Security

- ✅ Telegram data verified with HMAC-SHA256
- ✅ Passwords hashed with bcryptjs
- ✅ JWT tokens expire after 30 days
- ✅ Sensitive data not stored in localStorage
- ✅ CORS configured for specific origins
- ✅ Environment variables in .env (not in code)

---

## 📚 Documentation

Complete setup guide: [TELEGRAM_AUTH_SETUP.md](./TELEGRAM_AUTH_SETUP.md)  
Dependencies info: [DEPENDENCIES_UPDATE.md](./DEPENDENCIES_UPDATE.md)  
Original docs: [README.md](./README.md)  

---

## ✨ What's Next?

1. ✅ Backend & Frontend set up
2. ✅ Telegram authentication working
3. ✅ MongoDB storing user data
4. ✅ Local persistence caching data
5. Next: Deploy to production!

**For Production:**
- Use real Telegram bot token
- Set NODE_ENV=production
- Use MongoDB Atlas or managed database
- Deploy to Heroku, AWS, or your server
- Configure Telegram Mini App domain
- Update CORS_ORIGIN to your domain

---

**Questions?** Check [TELEGRAM_AUTH_SETUP.md](./TELEGRAM_AUTH_SETUP.md) for detailed troubleshooting.

**Ready to deploy?** Run: `npm run build` and deploy dist/ folder.
