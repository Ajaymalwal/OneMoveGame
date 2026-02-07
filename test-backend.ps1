# Backend API Test Script
Write-Host "🧪 Testing One Move Game Backend API" -ForegroundColor Cyan
Write-Host ""

$baseUrl = "http://localhost:5000"

try {
    # Test 1: Health Check
    Write-Host "1️⃣ Testing Health Endpoint..." -ForegroundColor Yellow
    $health = Invoke-RestMethod -Uri "$baseUrl/health" -Method Get
    Write-Host "   ✅ Status: $($health.status)" -ForegroundColor Green
    Write-Host "   ✅ Message: $($health.message)" -ForegroundColor Green
    Write-Host ""

    # Test 2: Register User
    Write-Host "2️⃣ Testing User Registration..." -ForegroundColor Yellow
    $timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $userData = @{
        username = "testuser_$timestamp"
        email = "test_${timestamp}@example.com"
        password = "test123"
    } | ConvertTo-Json

    $register = Invoke-RestMethod -Uri "$baseUrl/api/auth/register" -Method Post -Body $userData -ContentType "application/json"
    Write-Host "   ✅ Username: $($register.username)" -ForegroundColor Green
    Write-Host "   ✅ Coins: $($register.coins)" -ForegroundColor Green
    Write-Host "   ✅ Token: $($register.token.Substring(0, 20))..." -ForegroundColor Green
    Write-Host ""

    $token = $register.token

    # Test 3: Get Today's Puzzle
    Write-Host "3️⃣ Testing Daily Puzzle..." -ForegroundColor Yellow
    $headers = @{
        Authorization = "Bearer $token"
    }
    $puzzle = Invoke-RestMethod -Uri "$baseUrl/api/daily-puzzle/today" -Method Get -Headers $headers
    Write-Host "   ✅ Date: $($puzzle.puzzle.date)" -ForegroundColor Green
    Write-Host "   ✅ Target: $($puzzle.puzzle.target)" -ForegroundColor Green
    Write-Host "   ✅ Has Played: $($puzzle.hasPlayed)" -ForegroundColor Green
    Write-Host ""

    # Test 4: Get User Profile
    Write-Host "4️⃣ Testing User Profile..." -ForegroundColor Yellow
    $profile = Invoke-RestMethod -Uri "$baseUrl/api/user/profile" -Method Get -Headers $headers
    Write-Host "   ✅ Username: $($profile.username)" -ForegroundColor Green
    Write-Host "   ✅ Email: $($profile.email)" -ForegroundColor Green
    Write-Host "   ✅ Coins: $($profile.coins)" -ForegroundColor Green
    Write-Host ""

    Write-Host "🎉 All Tests Passed!" -ForegroundColor Green
    Write-Host ""
    Write-Host "📊 Database: MongoDB is working correctly" -ForegroundColor Cyan
    Write-Host "✅ Backend: All endpoints are functional" -ForegroundColor Cyan

} catch {
    Write-Host "❌ Test Failed: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host ""
    Write-Host "Troubleshooting:" -ForegroundColor Yellow
    Write-Host "  1. Make sure MongoDB is running (mongosh)" -ForegroundColor White
    Write-Host "  2. Make sure backend is running (cd backend; node server.js)" -ForegroundColor White
    Write-Host "  3. Check if port 5000 is available" -ForegroundColor White
}
