// Simple test script for backend API
const testBackend = async () => {
  const BASE_URL = 'http://localhost:5000';
  
  console.log('🧪 Testing Backend API...\n');
  
  try {
    // Test 1: Health Check
    console.log('1. Testing health endpoint...');
    const healthRes = await fetch(`${BASE_URL}/health`);
    const health = await healthRes.json();
    console.log('✅ Health:', health);
    console.log('');
    
    // Test 2: Register User
    console.log('2. Testing user registration...');
    const testUser = {
      username: `test_${Date.now()}`,
      email: `test_${Date.now()}@example.com`,
      password: 'test123'
    };
    
    const registerRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testUser)
    });
    
    if (!registerRes.ok) {
      const error = await registerRes.json();
      console.log('❌ Register failed:', error);
      return;
    }
    
    const userData = await registerRes.json();
    console.log('✅ User registered:', {
      username: userData.username,
      coins: userData.coins,
      token: userData.token ? 'Present' : 'Missing'
    });
    console.log('');
    
    // Test 3: Get Daily Puzzle
    console.log('3. Testing daily puzzle endpoint...');
    const puzzleRes = await fetch(`${BASE_URL}/api/daily-puzzle/today`, {
      headers: { 'Authorization': `Bearer ${userData.token}` }
    });
    
    const puzzleData = await puzzleRes.json();
    console.log('✅ Daily Puzzle:', {
      date: puzzleData.puzzle.date,
      target: puzzleData.puzzle.target,
      hasPlayed: puzzleData.hasPlayed
    });
    console.log('');
    
    console.log('🎉 All tests passed!');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
  }
};

testBackend();
