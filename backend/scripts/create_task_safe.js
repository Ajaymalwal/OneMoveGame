
async function createTask() {
    try {
        const taskData = {
            title: "Watch Ad",
            description: "Watch a short video to earn coins",
            type: "video",
            reward: 25,
            videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            order: 1
        };

        console.log('Creating task...');
        const res = await fetch('http://localhost:5000/api/tasks', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
                // No auth header needed now
            },
            body: JSON.stringify(taskData)
        });
        const data = await res.json();
        console.log('Task creation result:', data);

    } catch (error) {
        console.error('Error:', error);
    }
}

createTask();
