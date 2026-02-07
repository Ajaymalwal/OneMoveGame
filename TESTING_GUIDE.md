# Testing Guide - Telegram Mini App Authentication

## 🧪 Testing Checklist

### Backend Tests

#### 1. Health Check
```bash
curl http://localhost:5000/health
```
Expected: `{ status: "OK", message: "...", timestamp: "..." }`

#### 2. Get Test Data (Development)
```bash
curl -X POST http://localhost:5000/api/auth/telegram/test \
  -H "Content-Type: application/json" \
  -d '{"userId": 123456789}'
```

Response includes:
```json
{
  "success": true,
  "testData": {
    "user": { "id": 123456789, "first_name": "Test", ... },
    "auth_date": 1706234567,
    "hash": "abc123...",
    "initData": "user=%7B%22id%22..."
  }
}
```

#### 3. Authenticate with Test Data
```bash
# Get test data
TEST_RESPONSE=$(curl -s -X POST http://localhost:5000/api/auth/telegram/test \
  -H "Content-Type: application/json" \
  -d '{"userId": 987654321}')

# Extract initData
INIT_DATA=$(echo $TEST_RESPONSE | jq -r '.testData.initData')

# Authenticate
curl -X POST http://localhost:5000/api/auth/telegram \
  -H "Content-Type: application/json" \
  -d "{\"initData\": \"$INIT_DATA\"}"
```

Expected Response:
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "_id": "user_id",
    "telegramId": 987654321,
    "telegramFirstName": "Test",
    "coins": 150,
    "currentLevel": 1,
    "completedLevels": []
  }
}
```

#### 4. Use Token to Access Protected Endpoint
```bash
TOKEN="your-jwt-token-from-previous-request"

curl -X GET http://localhost:5000/api/user/profile \
  -H "Authorization: Bearer $TOKEN"
```

#### 5. MongoDB Connection Test
```bash
# From MongoDB CLI
mongo mongodb://localhost:27017/one-move-game
db.users.find()
```

### Frontend Tests

#### 1. Development Mode Login
1. Open `http://localhost:5173`
2. You should see the Telegram Login Screen
3. Enter test user ID (e.g., 111111111)
4. Click "Test Login"
5. Should authenticate and show game

#### 2. Check Local Storage
```javascript
// Open browser console (F12)
console.log(localStorage.getItem('user'))
console.log(localStorage.getItem('token'))
```

Expected: User object and JWT token

#### 3. Verify Caching
```javascript
// In browser console
import { getCachedUserData } from '@/utils/persistence'
getCachedUserData()
```

#### 4. Test Persistence
1. Login successfully
2. Close the app
3. Reopen browser at `http://localhost:5173`
4. Should auto-login without re-entering credentials

#### 5. Test Logout
1. Click on Profile tab
2. Click logout button
3. Should return to login screen
4. localStorage should be cleared

---

## 🔍 Debugging

### Enable Debug Mode

**Backend:**
```env
LOG_LEVEL=debug
NODE_ENV=development
```

**Frontend:**
```env
VITE_DEBUG=true
```

### Browser Console Debug

```javascript
// Check authentication status
console.log('Token:', localStorage.getItem('token'))
console.log('User:', localStorage.getItem('user'))

// Check cache
import { getCacheStats } from '@/utils/persistence'
console.log('Cache:', getCacheStats())

// Verify Telegram context
import { isInTelegramContext, getTelegramUserId } from '@/services/telegram'
console.log('In Telegram:', isInTelegramContext())
console.log('Telegram ID:', getTelegramUserId())
```

### Network Tab
1. Open DevTools (F12)
2. Go to Network tab
3. Look for API calls:
   - POST /api/auth/telegram
   - POST /api/auth/telegram/test
4. Check request/response bodies

### MongoDB Debugging

```javascript
// Check users collection
db.users.find().pretty()

// Check specific user
db.users.findOne({ telegramId: 123456789 })

// Count users
db.users.countDocuments()

// Check user stats
db.users.aggregate([
  {
    $group: {
      _id: null,
      total: { $sum: 1 },
      avgCoins: { $avg: "$coins" }
    }
  }
])
```

---

## 🧬 Test Scenarios

### Scenario 1: First Time User (Happy Path)
```
1. Open app in dev mode
2. See login screen ✓
3. Enter user ID (e.g., 99999999) ✓
4. Click "Test Login" ✓
5. Authenticate successfully ✓
6. See home screen with coins ✓
7. Check MongoDB - new user created ✓
```

### Scenario 2: Returning User
```
1. Login as existing user (use same ID as Scenario 1)
2. Should authenticate immediately ✓
3. Load cached user data ✓
4. Play game and earn coins
5. Close app and reopen ✓
6. Should auto-login ✓
7. Coins persisted ✓
```

### Scenario 3: Invalid Token
```
1. Manually clear token: localStorage.removeItem('token')
2. Try to access protected route ✓
3. Should redirect to login screen ✓
```

### Scenario 4: Multiple Users
```
1. Create user 111111111 and play game
2. Logout
3. Create user 222222222 and play game
4. Logout
5. Login as user 111111111
6. Should have saved progress ✓
7. Check MongoDB - both users exist ✓
```

### Scenario 5: Cache Expiration
```
1. Login successfully
2. Open console: localStorage.setItem('user', '{}') (clear cache)
3. Close/reopen app
4. Should auto-login from token ✓
5. Should fetch fresh user data if needed ✓
```

### Scenario 6: Offline Support
```
1. Login successfully
2. Go to Network tab, select "Offline"
3. Game should still work from cache ✓
4. Try to submit progress
5. Should fail gracefully ✓
```

---

## 📊 Test Results Template

```
Test Suite: Telegram Mini App Authentication
Date: __________
Tester: __________

✓ Backend Health Check: PASS / FAIL
✓ Test Data Generation: PASS / FAIL
✓ Telegram Authentication: PASS / FAIL
✓ Token Generation: PASS / FAIL
✓ Protected Endpoint Access: PASS / FAIL
✓ MongoDB Storage: PASS / FAIL

✓ Frontend Login Screen: PASS / FAIL
✓ Test Mode Login: PASS / FAIL
✓ Local Storage Cache: PASS / FAIL
✓ Auto-login on Return: PASS / FAIL
✓ Logout Functionality: PASS / FAIL
✓ Multiple Users: PASS / FAIL
✓ Offline Support: PASS / FAIL

Issues Found:
1. __________
2. __________
3. __________

Notes:
__________
```

---

## 🚨 Error Handling Tests

### Test 1: Invalid Token
```
Expected Error: "Not authorized, token failed"
Actual: __________
Status: PASS / FAIL
```

### Test 2: Missing Init Data
```
Expected Error: "No init data provided"
Actual: __________
Status: PASS / FAIL
```

### Test 3: Invalid User ID
```
Expected Error: "Invalid Telegram data"
Actual: __________
Status: PASS / FAIL
```

### Test 4: MongoDB Connection Failure
```
Expected Error: "Server error"
Actual: __________
Status: PASS / FAIL
```

### Test 5: Invalid JWT Secret
```
Expected Error: "Token verification failed"
Actual: __________
Status: PASS / FAIL
```

---

## 📈 Performance Testing

### Load Test
```bash
# Using Apache Bench
ab -n 1000 -c 10 http://localhost:5000/health

# Expected: < 100ms response time
```

### Cache Performance
```javascript
// Measure cache lookup time
console.time('Cache lookup')
const user = getCachedUserData()
console.timeEnd('Cache lookup')
// Expected: < 5ms
```

### API Response Time
```javascript
// Measure auth API call
console.time('Auth API')
await authAPI.telegramAuth(initData)
console.timeEnd('Auth API')
// Expected: < 1000ms
```

---

## ✅ Final Verification Checklist

### Backend
- [ ] Server starts without errors
- [ ] MongoDB connection successful
- [ ] Health endpoint works
- [ ] Test data generation works
- [ ] Telegram verification works
- [ ] JWT token generation works
- [ ] User creation in MongoDB works
- [ ] Protected endpoints require token

### Frontend
- [ ] App loads without errors
- [ ] Login screen appears
- [ ] Test mode login works
- [ ] Token stored in localStorage
- [ ] User data cached
- [ ] Auto-login on app reload
- [ ] Game displays correctly
- [ ] Logout clears storage

### Integration
- [ ] Backend and frontend communicate
- [ ] No CORS errors
- [ ] No console errors
- [ ] Cache reduces API calls
- [ ] Offline functionality works
- [ ] Multiple users work independently
- [ ] Tokens expire properly
- [ ] Session persists across page reloads

---

## 🎓 Common Testing Commands

### Quick Test All
```bash
# Backend test
curl http://localhost:5000/health && echo "\n✓ Backend OK"

# Frontend test
curl http://localhost:5173 | grep -q "<div id=\"root\"" && echo "✓ Frontend OK"
```

### Full Auth Flow
```bash
# 1. Get test data
TOKEN_RESPONSE=$(curl -s -X POST http://localhost:5000/api/auth/telegram/test \
  -H "Content-Type: application/json" \
  -d '{"userId": 555555555}')

# 2. Extract initData
INIT_DATA=$(echo $TOKEN_RESPONSE | jq -r '.testData.initData')

# 3. Authenticate
AUTH_RESPONSE=$(curl -s -X POST http://localhost:5000/api/auth/telegram \
  -H "Content-Type: application/json" \
  -d "{\"initData\": \"$INIT_DATA\"}")

# 4. Extract token
JWT=$(echo $AUTH_RESPONSE | jq -r '.token')

# 5. Use token
curl -s -X GET http://localhost:5000/api/user/profile \
  -H "Authorization: Bearer $JWT" | jq '.'
```

---

## 📝 Notes

- Always use different user IDs for different test scenarios
- Clear browser cache between tests if needed
- Restart backend if environment variables change
- Check both browser console and backend logs for errors
- Use Chrome DevTools for debugging (F12)
- Monitor network requests in Network tab

---

**All tests passing? You're ready for production!** 🚀
