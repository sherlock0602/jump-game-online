const express = require('express');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// 讓 Render 決定 Port，如果沒有就用 3000
const PORT = process.env.PORT || 3000;

app.use(express.static('public'));
app.use(bodyParser.json());

// --- 題目 API (維持不變) ---
function getQuestions() {
    try {
        const data = fs.readFileSync(path.join(__dirname, 'data', 'questions.json'));
        return JSON.parse(data);
    } catch (e) {
        // 避免讀取錯誤導致崩潰，給個預設題
        return [{ id: 1, question: "預設題目: 1+1=?", answer: "2" }];
    }
}

app.get('/api/question', (req, res) => {
    const questions = getQuestions();
    const randomQ = questions[Math.floor(Math.random() * questions.length)];
    res.json({ id: randomQ.id, question: randomQ.question });
});

app.post('/api/check', (req, res) => {
    const { id, answer } = req.body;
    const questions = getQuestions();
    const targetQ = questions.find(q => q.id === id);
    if (!targetQ) return res.json({ correct: false });
    const isCorrect = targetQ.answer.trim().toLowerCase() === answer.trim().toLowerCase();
    res.json({ correct: isCorrect });
});

// --- 🔥 多房間管理系統 🔥 ---

// 儲存所有房間的狀態
// 結構: { 'room_id': { players: {}, status: 'waiting'/'playing', timer: IntervalObj, timeLeft: 20 } }
const rooms = {};

// 快速查詢：透過 socket.id 找到他在哪個房間
const socketRoomMap = {}; 

io.on('connection', (socket) => {
    console.log('新連線:', socket.id);

    // 1. 玩家請求加入遊戲
    socket.on('joinGame', (playerName) => {
        // 尋找是否有「等待中」且「未滿」的房間
        let targetRoomId = null;

        for (const roomId in rooms) {
            const room = rooms[roomId];
            if (room.status === 'waiting' && Object.keys(room.players).length < 5) {
                targetRoomId = roomId;
                break;
            }
        }

        // 如果沒找到適合的房間，就創造一個新的
        if (!targetRoomId) {
            targetRoomId = 'room_' + Date.now(); // 用時間戳記當 ID
            rooms[targetRoomId] = {
                id: targetRoomId,
                players: {},
                status: 'waiting',
                timer: null,
                timeLeft: 20
            };
            console.log(`建立新房間: ${targetRoomId}`);
        }

        // 加入房間 Socket.io 群組
        socket.join(targetRoomId);
        socketRoomMap[socket.id] = targetRoomId;

        // 設定玩家資料
        const randomColor = Math.floor(Math.random() * 16777215);
        rooms[targetRoomId].players[socket.id] = {
            id: socket.id,
            name: playerName,
            color: randomColor,
            x: 100,
            y: 450,
            flipX: false
        };

        const currentRoom = rooms[targetRoomId];
        const playerCount = Object.keys(currentRoom.players).length;

        console.log(`玩家 ${playerName} 加入了 ${targetRoomId} (人數: ${playerCount})`);

        // 廣播給「該房間」的所有人更新列表
        io.to(targetRoomId).emit('updatePlayerList', Object.values(currentRoom.players));

        // 該房間第一個人加入，啟動倒數
        if (playerCount === 1) {
            startRoomCountdown(targetRoomId);
        }

        // 該房間滿 5 人，直接開始
        if (playerCount >= 5) {
            startRoomGame(targetRoomId);
        }
    });

    // 2. 玩家移動 (只廣播給同房間的人)
    socket.on('playerMovement', (movementData) => {
        const roomId = socketRoomMap[socket.id];
        if (roomId && rooms[roomId] && rooms[roomId].players[socket.id]) {
            const p = rooms[roomId].players[socket.id];
            p.x = movementData.x;
            p.y = movementData.y;
            p.flipX = movementData.flipX;

            // 廣播給同房間「除了自己以外」的人
            socket.to(roomId).emit('playerMoved', p);
        }
    });

    // 3. 斷線處理
    socket.on('disconnect', () => {
        const roomId = socketRoomMap[socket.id];
        
        if (roomId && rooms[roomId]) {
            console.log(`玩家離開房間 ${roomId}: ${socket.id}`);
            
            // 移除玩家
            delete rooms[roomId].players[socket.id];
            delete socketRoomMap[socket.id];

            // 通知同房間的人
            io.to(roomId).emit('playerDisconnected', socket.id);
            io.to(roomId).emit('updatePlayerList', Object.values(rooms[roomId].players));

            // 如果房間沒人了，清理房間與計時器
            if (Object.keys(rooms[roomId].players).length === 0) {
                console.log(`房間 ${roomId} 空了，刪除房間`);
                clearInterval(rooms[roomId].timer);
                delete rooms[roomId];
            }
        }
    });
});

// --- 房間邏輯函數 ---

function startRoomCountdown(roomId) {
    if (!rooms[roomId]) return;

    console.log(`房間 ${roomId} 開始倒數`);
    rooms[roomId].timeLeft = 20;

    // 初始廣播
    io.to(roomId).emit('timerUpdate', rooms[roomId].timeLeft);

    rooms[roomId].timer = setInterval(() => {
        if (!rooms[roomId]) return; // 防呆

        rooms[roomId].timeLeft--;
        io.to(roomId).emit('timerUpdate', rooms[roomId].timeLeft);

        if (rooms[roomId].timeLeft <= 0) {
            startRoomGame(roomId);
        }
    }, 1000);
}

function startRoomGame(roomId) {
    if (!rooms[roomId]) return;

    console.log(`房間 ${roomId} 遊戲開始！`);
    
    // 停止倒數
    clearInterval(rooms[roomId].timer);
    rooms[roomId].status = 'playing';

    // 通知該房間所有人
    io.to(roomId).emit('gameStart', Object.values(rooms[roomId].players));
}

server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});