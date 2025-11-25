let game;
let player;
let cursors;
let platforms;
let traps;
let movingTraps;
let finishLine;
let playerName = "";

// 遊戲狀態
let consecutiveDeaths = 0;
let consecutiveWrongAnswers = 0;
let currentQuestionId = null;
let isDead = false;

// 設定地圖總長度
const WORLD_WIDTH = 12000; 
const WORLD_HEIGHT = 800; // 把高度設高一點，讓角色可以掉出畫面外

function startGame() {
    const input = document.getElementById('username');
    if (!input.value) return alert("請輸入名稱！");
    playerName = input.value;
    
    document.getElementById('player-name-display').innerText = playerName;
    document.getElementById('login-screen').style.display = 'none';

    const config = {
        type: Phaser.AUTO,
        width: 800,
        height: 600,
        parent: document.body,
        input: { activePointers: 3 }, // 多點觸控
        physics: {
            default: 'arcade',
            arcade: {
                gravity: { y: 1000 }, // 重力加強，手感比較紮實
                debug: false
            }
        },
        scene: {
            preload: preload,
            create: create,
            update: update
        }
    };

    game = new Phaser.Game(config);
}

function restartGame() {
    location.reload();
}

function preload() {
    let graphics = this.make.graphics({ x: 0, y: 0, add: false });
    
    // 1. 地板材質
    graphics.fillStyle(0x666666);
    graphics.fillRect(0, 0, 400, 32);
    graphics.generateTexture('ground', 400, 32);
    
    // 2. 玩家材質
    graphics.clear();
    graphics.fillStyle(0x00ff00); 
    graphics.fillRect(0, 0, 32, 32);
    graphics.generateTexture('player', 32, 32);

    // 3. 靜態陷阱 (紅色尖刺)
    graphics.clear();
    graphics.fillStyle(0xff0000); 
    graphics.beginPath();
    graphics.moveTo(0, 32);
    graphics.lineTo(16, 0);
    graphics.lineTo(32, 32);
    graphics.closePath();
    graphics.fillPath();
    graphics.generateTexture('trap', 32, 32);

    // 4. 移動陷阱 (紫色圓球)
    graphics.clear();
    graphics.fillStyle(0x9900ff); 
    graphics.fillCircle(16, 16, 16);
    graphics.generateTexture('movingTrap', 32, 32);

    // 5. 終點
    graphics.clear();
    graphics.fillStyle(0xffff00); 
    graphics.fillRect(0, 0, 50, 600);
    graphics.generateTexture('finish', 50, 600);
}

function create() {
    // 1. 設定世界邊界 (高度設為 800，比畫面 600 大，確保可以掉下去)
    this.physics.world.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    
    // 2. 建立物件群組
    platforms = this.physics.add.staticGroup();
    traps = this.physics.add.staticGroup();
    movingTraps = this.physics.add.group({
        allowGravity: false,
        immovable: true
    });

    // 3. 呼叫自定義函數來佈置「固定關卡」
    createFixedLevel(this);

    // 4. 建立玩家
    player = this.physics.add.sprite(100, 450, 'player');
    player.setCollideWorldBounds(false); // 關閉邊界碰撞，這樣才能掉出地圖死掉
    
    // 攝影機設定
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, 600);
    this.cameras.main.startFollow(player, true, 0.08, 0.08);

    // 5. 終點
    finishLine = this.physics.add.staticImage(WORLD_WIDTH - 100, 300, 'finish');

    // 6. 物理碰撞設定
    this.physics.add.collider(player, platforms);
    this.physics.add.collider(movingTraps, platforms);
    
    // 觸發事件
    this.physics.add.overlap(player, traps, hitTrap, null, this);
    this.physics.add.overlap(player, movingTraps, hitTrap, null, this);
    this.physics.add.overlap(player, finishLine, reachGoal, null, this);

    cursors = this.input.keyboard.createCursorKeys();
}

// --- 🔥 核心：固定關卡設計區 🔥 ---
function createFixedLevel(scene) {
    // A. 鋪設地板 (手動挖洞)
    // 我們用一個迴圈鋪設地板，但在特定的 x 範圍「跳過」不鋪，形成坑洞
    // 坑洞位置設定：
    const holes = [
        [1500, 1800], // 第一個洞 (寬300)
        [3200, 3600], // 第二個洞 (寬400)
        [5500, 6000], // 大洞
        [7500, 7800],
        [9200, 9600],
        [11000, 11400]
    ];

    // 從頭鋪到尾，每次鋪 400px (地板圖片寬度)
    for (let x = 0; x < WORLD_WIDTH; x += 400) {
        let isHole = false;
        // 檢查現在的 x 是否在坑洞範圍內
        for (let h of holes) {
            if (x >= h[0] && x < h[1]) {
                isHole = true;
                break;
            }
        }
        
        if (!isHole) {
            // 如果不是坑洞，就鋪地板
            platforms.create(x + 200, 584, 'ground');
        }
    }

    // B. 建立空中平台 (跳躍關卡)
    const platCoords = [
        [1650, 450], // 幫助跳過第一個洞
        [3300, 400], [3500, 300], // 階梯
        [5600, 450], [5800, 350], // 坑洞上的平台
        [7650, 400],
        [8500, 300], [8900, 300], // 高空路徑
        [9400, 400],
        [11200, 400]
    ];
    platCoords.forEach(pos => platforms.create(pos[0], pos[1], 'ground'));

    // C. 佈置靜態陷阱 (大量尖刺)
    // 這裡我們手動指定一些必死位置，或者用迴圈生成密集區
    
    // 1. 新手教學區
    traps.create(600, 550, 'trap');
    traps.create(900, 550, 'trap');

    // 2. 連續尖刺區 (需要精準跳躍)
    for(let i=0; i<5; i++) traps.create(2200 + i*100, 550, 'trap');
    
    // 3. 陷阱海
    for(let i=0; i<10; i++) traps.create(4000 + i*80, 550, 'trap');
    
    // 4. 平台上的陷阱
    traps.create(5600, 418, 'trap'); 
    
    // 5. 後段密集區
    for(let i=0; i<15; i++) traps.create(8000 + i*50, 550, 'trap');
    for(let i=0; i<5; i++) traps.create(10000 + i*200, 550, 'trap');

    // D. 佈置移動陷阱 (守門員)
    // 參數：scene, x, y, 移動距離, 時間(毫秒)
    createMovingTrap(scene, 1200, 550, 200, 2000);
    createMovingTrap(scene, 2800, 550, 300, 1000); // 快速
    createMovingTrap(scene, 3400, 250, 200, 1500); // 空中干擾
    createMovingTrap(scene, 5000, 500, 400, 2000);
    createMovingTrap(scene, 6500, 550, 300, 1200);
    createMovingTrap(scene, 7200, 400, 0, 1000); // 上下動? 目前這函數只支援左右，先放地面
    createMovingTrap(scene, 8700, 250, 200, 800); // 高空快速
    createMovingTrap(scene, 9800, 550, 500, 1500); // 長距離巡邏
    createMovingTrap(scene, 10500, 450, 300, 1000);
}

function createMovingTrap(scene, x, y, distance, duration) {
    const trap = movingTraps.create(x, y, 'movingTrap');
    scene.tweens.add({
        targets: trap,
        x: x + distance,
        duration: duration,
        ease: 'Sine.easeInOut',
        yoyo: true,
        repeat: -1
    });
}

// --- 遊戲迴圈 ---
function update() {
    if (isDead) {
        player.setVelocityX(0);
        player.body.allowGravity = false;
        player.setVelocityY(0);
        return; 
    }
    player.body.allowGravity = true;

    // --- 掉落判定修復 ---
    // 只要 Y 軸超過 700 (畫面底部是 600)，就判定為掉落死亡
    if (player.y > 700) {
        hitTrap(player, null);
        return;
    }

    // 重置指令
    let moveLeft = false;
    let moveRight = false;
    let doJump = false;

    // 1. 鍵盤
    if (cursors.left.isDown) moveLeft = true;
    if (cursors.right.isDown) moveRight = true;
    if (cursors.up.isDown) doJump = true;

    // 2