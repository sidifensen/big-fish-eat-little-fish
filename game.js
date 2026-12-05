(() => {
  "use strict";

  const canvas = document.getElementById("ocean");
  const ctx = canvas.getContext("2d", { alpha: false });
  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const { MAX_LEVEL, SIZE_STEP, starters: PLAYER_FISH, wild: ENEMY_FISH, playerSize, huntingLevel, canEat, feedingRelation, xpNeeded } = ReefFish;
  const BEAST_TIER = MAX_LEVEL;
  const BEAST_SPAWN_CHANCE = .12;
  const BEAST_SPAWN_GAP = 30;

  const STAGES = [
    { name: "浅礁幼鱼", level: 1 },
    { name: "珊瑚猎手", level: 3 },
    { name: "远洋巡游者", level: 7 },
    { name: "深海掠食者", level: 12 },
    { name: "海渊霸主", level: 17 },
  ];

  const UPGRADES = [
    { id: "speed", name: "洋流之鳍", type: "移动强化", icon: "速", desc: "游动速度提高 14%。", apply: (p) => p.up.speed += .14 },
    { id: "size", name: "巨骨异变", type: "体型强化", icon: "巨", desc: "长大一档，能吃高一级的鱼。", apply: (p) => p.up.size += SIZE_STEP },
    { id: "bite", name: "深渊巨口", type: "吞食强化", icon: "吞", desc: "吞食判定范围提升 18%，更容易咬中目标。", apply: (p) => p.up.bite += .18 },
    { id: "edible", name: "越级捕食", type: "吞食强化", icon: "猎", desc: "能吃的野生鱼上限提高一级。", apply: (p) => p.up.edible += 1 },
    { id: "reward", name: "丰收本能", type: "经济强化", icon: "赏", desc: "所有分数与吞食奖励提升 20%。", apply: (p) => p.up.reward += .2 },
    { id: "xp", name: "适应进化", type: "成长强化", icon: "生", desc: "获得的成长值提升 18%。", apply: (p) => p.up.xp += .18 },
    { id: "magnet", name: "潮汐牵引", type: "道具强化", icon: "引", desc: "道具吸附半径增加 70%。", apply: (p) => p.up.magnet += 95 * .7 },
    { id: "shield", name: "相位鳞甲", type: "防御强化", icon: "护", desc: "定时长出一层护盾，抵挡一次伤害。叠加后恢复更快。", apply: (p) => p.up.shield += 1 },
    { id: "dash", name: "相位冲刺", type: "移动强化", icon: "冲", desc: "冲刺冷却缩短 18%，冲刺时间延长。", apply: (p) => p.up.dash *= .82 },
    { id: "combo", name: "猎食狂热", type: "经济强化", icon: "连", desc: "两次捕食之间多留 1 秒，也能接上连击。", apply: (p) => p.up.combo += 1 },
    { id: "life", name: "生命韧性", type: "防御强化", icon: "命", desc: "恢复 1 点生命；生命已满时转化为护盾。", apply: (p) => { if (p.lives < p.maxLives) p.lives++; else p.shield = Math.min(2, p.shield + 1); } },
    { id: "apex", name: "顶级掠食", type: "稀有异变", icon: "王", desc: "长大一档，捕食范围和得分各增加 10%。", apply: (p) => { p.up.size += SIZE_STEP; p.up.bite += .1; p.up.reward += .1; } },
  ];

  const EVENTS = [
    { name: "暖流加速", desc: "洋流推动所有鱼加速，冲刺与追逐更激烈。", duration: 14, color: "#6ee7de" },
    { name: "珍珠雨", desc: "几颗珍珠散落在海域中，追上它们获得成长。", duration: 16, color: "#f6d98b" },
    { name: "猎食狂热", desc: "所有吞食得分提升 50%，连击更快积累。", duration: 18, color: "#ff9a72" },
    { name: "深海压迫", desc: "大型敌鱼出现率提升，风险与奖励并存。", duration: 18, color: "#ff8d82" },
    { name: "相位潮汐", desc: "这股海流里，冲刺的冷却时间减半。", duration: 15, color: "#c7a8ff" },
    { name: "鱼潮迁徙", desc: "过路鱼接连入海，留意鱼群里的掠食者。", duration: 16, color: "#9fc8ff" },
  ];

  const MODE_INFO = {
    classic: { name: "经典生存", description: "吃小鱼长大，活得更久。生命耗尽即出局。" },
    timed: { name: "计时挑战", description: "120 秒内尽量多吃，争取更高分。", duration: 120 },
    roguelike: { name: "进化三选一", description: "升到 3、7、12、17 级时，从三项强化中选一项。", items: true, events: true },
    random: { name: "随机异变", description: "追上菱形晶体，得到一项随机强化。", items: true, events: true },
    salvage: { name: "沉珠打捞", description: "90 秒内收集 8 颗金珠。合作共享进度，对战比谁先集齐。", duration: 90 },
    famine: { name: "饥潮远征", description: "撑过 150 秒。初始储粮 24 秒，每吞一条鱼补 4 秒，断粮即出局。", duration: 150 },
  };

  const images = { players: [], enemies: [] };
  let assetsReady = false;
  let assetLoadFailed = false;
  let state = "menu";
  let mode = "classic";
  let relation = "coop";
  let selectedFish = [0, 1];
  let selectedGear = ["bare", "bare"];
  let editingSeat = 0;
  let helpOpener = null;
  let players = [];
  let enemies = [];
  let items = [];
  let particles = [];
  let floaters = [];
  let bubbles = [];
  let input;
  let elapsed = 0;
  let spawnTimer = 0;
  let nextLargeAt = 0;
  let nextBeastAt = 0;
  let eventTimer = 24;
  let activeEvent = null;
  let eventDeck = [];
  let mutationTimer = Infinity;
  let itemTimer = 7;
  let upgradeQueue = [];
  let currentUpgradePlayer = null;
  let upgradeChoices = [];
  let upgradeSerial = 0;
  let lastTime = performance.now();
  let hudTimer = 0;
  let toastTimer = 0;
  let hintTimer = 0;
  let screenFlash = 0;
  let shake = 0;
  let zoneIndex = 0;
  let maxCombo = 0;
  let nextEntityId = 0;
  let reef = null;
  let playType = "solo";
  const offlinePage = location.protocol === "file:";
  const loopbackPage = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  let launchingHost = false;
  let lanRoom = null;
  let lanBusy = false;
  let pendingInternetRoom = null;
  const internetWaitSeconds = 100;
  let lanAddress = "";
  let remoteInput = 0;
  let remoteAxis = null;
  let remoteInputAt = 0;
  let localDash = 0;
  let remoteDash = 0;
  let runId = 0;
  let soundSerial = 0;
  let heardSerial = 0;
  let soundEvents = [];
  let nextLanTick = 0;
  const guestFrames = [];
  let guestClock = 0;
  let guestDrawAt = 0;
  let guestInterval = 50;
  let guestJitter = 0;
  let receivedPacket = null;
  let receivedAt = 0;
  let inputSeq = 0;
  let snapshotPending = false;
  let inputPending = false;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let background = document.createElement("canvas");
  let bgCtx = background.getContext("2d");
  let W = window.innerWidth;
  let H = window.innerHeight;
  let viewportW = W;
  let viewportH = H;
  let DPR = Math.min(window.devicePixelRatio || 1, 2);
  const zones = [
    { name: "浅海珊瑚区", zoom: 1, top: "#0b4b64", mid: "#062b42", bottom: "#020c17", tint: "rgba(33,150,167,.08)" },
    { name: "蓝洞断层", zoom: .88, top: "#083b58", mid: "#041e34", bottom: "#010812", tint: "rgba(68,112,190,.09)" },
    { name: "热泉裂谷", zoom: .76, top: "#183c46", mid: "#09232f", bottom: "#02090f", tint: "rgba(93,174,148,.07)" },
    { name: "无光海渊", zoom: .66, top: "#071c31", mid: "#030f20", bottom: "#00050b", tint: "rgba(107,74,170,.1)" },
  ];

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  async function loadAssets() {
    async function loadFish(fish, index, slots) {
      slots[index] = await loadImage(fish.sprite);
    }
    await Promise.all([
      ...PLAYER_FISH.map((fish, index) => loadFish(fish, index, images.players)),
      ...ENEMY_FISH.map((fish, index) => loadFish(fish, index, images.enemies)),
      loadImage("assets/reef.webp").then(image => { reef = image; buildBackground(); }).catch(() => {}),
    ]);
    assetsReady = true;
    refreshSetup();
  }

  function resize() {
    const oldW = W;
    const oldH = H;
    const arena = canvas.parentElement.getBoundingClientRect();
    const viewWidth = Math.max(1, Math.round(arena.width));
    const viewHeight = Math.max(1, Math.round(arena.height));
    viewportW = lanRoom ? 1440 : viewWidth;
    viewportH = lanRoom ? 810 : viewHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewWidth * DPR);
    canvas.height = Math.round(viewHeight * DPR);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    syncArena();
    if (oldW && oldH && players.length) {
      const sx = W / oldW;
      const sy = H / oldH;
      [...players, ...enemies, ...items, ...particles, ...floaters].forEach((o) => { o.x *= sx; o.y *= sy; });
      enemies.forEach((enemy) => { enemy.baseY *= sy; });
    }
    buildBackground();
    resetBubbles();
  }

  function syncArena() {
    const zoom = zones[zoneIndex].zoom;
    $("zoneName").textContent = zones[zoneIndex].name;
    W = viewportW / zoom;
    H = viewportH / zoom;
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  }

  function enterZone(index) {
    const oldW = W;
    const oldH = H;
    zoneIndex = index;
    syncArena();
    if (lanRoom?.player !== 1) {
      const offsetX = (W - oldW) / 2;
      const offsetY = (H - oldH) / 2;
      for (const object of [...players, ...enemies, ...items, ...particles, ...floaters]) {
        object.x += offsetX;
        object.y += offsetY;
      }
      enemies.forEach((enemy) => { enemy.baseY += offsetY; });
    }
    buildBackground();
    resetBubbles();
  }

  function resetBubbles() {
    const count = Math.round(clamp((viewportW * viewportH) / 62000, 12, 24));
    bubbles = Array.from({ length: count }, () => ({
      x: edgeX(), y: rand(0, H), r: rand(.5, 1.4), speed: rand(6, 14), drift: rand(-2, 2), phase: rand(0, TAU),
    }));
  }

  function edgeX() { return Math.random() < .5 ? rand(0, W * .12) : rand(W * .88, W); }

  function buildBackground() {
    const textureScale = Math.min(Math.max(canvas.width / W, canvas.height / H), 2);
    background.width = Math.max(1, Math.round(W * textureScale));
    background.height = Math.max(1, Math.round(H * textureScale));
    bgCtx.setTransform(background.width / W, 0, 0, background.height / H, 0, 0);
    const zone = zones[zoneIndex];
    const grad = bgCtx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, zone.top);
    grad.addColorStop(.48, zone.mid);
    grad.addColorStop(1, zone.bottom);
    bgCtx.fillStyle = grad;
    bgCtx.fillRect(0, 0, W, H);

    if (reef) {
      const scale = Math.max(W / reef.width, H / reef.height);
      const width = reef.width * scale;
      const height = reef.height * scale;
      bgCtx.drawImage(reef, (W - width) / 2, (H - height) / 2, width, height);
      const shade = bgCtx.createLinearGradient(0, 0, 0, H);
      shade.addColorStop(0, "#04171c46");
      shade.addColorStop(.68, "#04171c0d");
      shade.addColorStop(1, "#03151b75");
      bgCtx.fillStyle = shade;
      bgCtx.fillRect(0, 0, W, H);
      if (zoneIndex) {
        bgCtx.globalAlpha = Math.min(.72, zoneIndex * .2);
        bgCtx.fillStyle = grad;
        bgCtx.fillRect(0, 0, W, H);
        bgCtx.globalAlpha = 1;
      }
      return;
    }

    const glow = bgCtx.createRadialGradient(W * .48, -H * .12, 0, W * .48, -H * .12, H * .9);
    glow.addColorStop(0, "rgba(93,190,201,.22)");
    glow.addColorStop(.45, "rgba(32,118,143,.07)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    bgCtx.fillStyle = glow;
    bgCtx.fillRect(0, 0, W, H);

    bgCtx.fillStyle = "rgba(1,8,14,.28)";
    for (let layer = 0; layer < 3; layer++) {
      const base = H * (.78 + layer * .08);
      bgCtx.beginPath();
      bgCtx.moveTo(0, H);
      for (let x = 0; x <= W + 60; x += 60) {
        const y = base + Math.sin(x * .008 + layer * 2.1) * (18 + layer * 8) + Math.sin(x * .021) * 8;
        bgCtx.lineTo(x, y);
      }
      bgCtx.lineTo(W, H);
      bgCtx.closePath();
      bgCtx.fill();
    }

    const plantCount = Math.round(W / 46);
    for (let i = 0; i < plantCount; i++) {
      const x = rand(-10, W + 10);
      const h = rand(45, 170) * (i % 4 === 0 ? 1.35 : 1);
      const hue = i % 3 === 0 ? "rgba(31,104,104,.24)" : "rgba(18,78,85,.18)";
      drawKelp(bgCtx, x, H + 8, h, hue, i * 1.73);
    }

    bgCtx.fillStyle = zone.tint;
    bgCtx.fillRect(0, 0, W, H);
  }

  function drawKelp(c, x, y, h, color, phase) {
    c.save();
    c.strokeStyle = color;
    c.lineWidth = rand(2, 5);
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(x, y);
    c.bezierCurveTo(x - 18, y - h * .3, x + 22, y - h * .62, x + Math.sin(phase) * 16, y - h);
    c.stroke();
    for (let j = 1; j < 5; j++) {
      const py = y - h * (j / 5);
      const dir = j % 2 ? 1 : -1;
      c.beginPath();
      c.moveTo(x + Math.sin(phase + j) * 5, py);
      c.quadraticCurveTo(x + dir * 22, py - 14, x + dir * 30, py - 30);
      c.stroke();
    }
    c.restore();
  }

  function makePlayer(id, fishIndex) {
    const fish = PLAYER_FISH[fishIndex];
    const gear = ReefGear.get(selectedGear[id]);
    const player = {
      gear: gear.id, pearls: 0, reserve: 24,
      id, fishIndex, name: fish.name, color: fish.color, x: W * (playType === "solo" ? .5 : id === 0 ? .36 : .64), y: H * .54,
      vx: 0, vy: 0, level: 1, xp: 0, score: 0, eaten: 0, lives: fish.life, maxLives: fish.life,
      combo: 0, comboTimer: 0, invuln: 2.5, dashCd: 0, dashTime: 0, shield: fish.shield, shieldTimer: 16,
      up: { speed: 0, size: 0, bite: fish.bite, edible: 0, reward: 0, xp: 0, magnet: 0, shield: 0, dash: 1, combo: fish.combo },
      facing: id === 0 ? 1 : -1, aimX: id === 0 ? 1 : -1, aimY: 0, trailTimer: 0, flash: 0, out: false,
    };
    gear.fit(player);
    return player;
  }

  function playerRadius(p) { return fishExtent(images.players[p.fishIndex], playerSize(p)).height * .39; }
  function stageIndex(p) { return STAGES.filter((stage) => p.level >= stage.level).length - 1; }
  function playerLabel(id) { return playType === "solo" ? "你" : `P${id + 1}`; }

  function resetGame() {
    runId++;
    remoteDash = 0;
    zoneIndex = 0;
    syncArena();
    players = selectedFish.slice(0, playType === "solo" ? 1 : 2).map((fishIndex, player) => makePlayer(player, fishIndex));
    enemies = [];
    items = [];
    particles = [];
    floaters = [];
    upgradeQueue = [];
    currentUpgradePlayer = null;
    upgradeChoices = [];
    nextEntityId = 0;
    elapsed = 0;
    spawnTimer = 0;
    nextLargeAt = 0;
    nextBeastAt = 0;
    eventTimer = rand(19, 30);
    eventDeck = [];
    activeEvent = null;
    mutationTimer = mode === "random" ? rand(25, 45) : Infinity;
    if (mode === "salvage") { spawnItem("pearl"); spawnItem("pearl"); }
    itemTimer = 6;
    maxCombo = 0;
    screenFlash = 0;
    shake = 0;
    hintTimer = 0;
    clearMovement();
    buildBackground();
    resetBubbles();
    const openingCount = baseFishCount();
    for (let index = 0; index < openingCount; index++) spawnEnemy(true);
    $("menu").hidden = true;
    $("pauseOverlay").hidden = true;
    $("upgradeOverlay").hidden = true;
    $("resultOverlay").hidden = true;
    $("helpOverlay").hidden = true;
    document.body.classList.add("in-game");
    document.body.classList.remove("menu-open");
    $("controlHint").classList.remove("faded");
    $("liveText").textContent = "";
    $("modeTitle").textContent = MODE_INFO[mode].name;
    $("eventText").textContent = playType === "solo" ? "" : relation === "coop" ? "合作模式 · 彼此不会受伤" : "对战模式 · 可以捕食对手";
    $("controlHint").textContent = diveHint();
    $("resultTitle").textContent = "本局结算";
    $("toast").classList.remove("show");
    toastTimer = 0;
    toggleStats(false);
    $("pauseMenuBtn").hidden = false;
    state = "playing";
    canvas.focus({ preventScroll: true });
    cue("start");
    updateHUD();
  }

  function spawnEnemy(initial = false) {
    const living = players.filter((player) => !player.out);
    if (!living.length) return;
    const population = targetFishCount();
    const candidates = living.map((player) => ({ player, count: enemies.filter((enemy) => canEat(player, enemy)).length }));
    const focus = candidates.find(({ count }) => count < ReefFish.preyReserve(population)) || pick(candidates);
    const openingIndex = initial ? enemies.length : -1;
    const largeCount = enemies.filter((enemy) => enemy.tier >= 13).length;
    const largeAvailable = largeCount < 2 && elapsed >= nextLargeAt;
    let tier = ReefFish.chooseTier(huntingLevel(focus.player), focus.count, population, activeEvent?.name === "深海压迫", Math.random, largeAvailable);
    if (initial && openingIndex < living.length) tier = 1;
    if (initial && openingIndex === Math.ceil(population * .65)) tier = 2;
    if (initial && openingIndex === Math.ceil(population * .65) + 1) tier = 3;
    const beastUnlocked = living.some((player) => player.level >= 15) || elapsed >= 180;
    if (!initial && beastUnlocked && elapsed >= nextBeastAt && largeAvailable && focus.count >= ReefFish.preyReserve(population) && !enemies.some((enemy) => enemy.tier === BEAST_TIER) && Math.random() < BEAST_SPAWN_CHANCE) {
      tier = BEAST_TIER;
      nextBeastAt = elapsed + BEAST_SPAWN_GAP;
    }
    if (tier >= 13) nextLargeAt = elapsed + rand(7, 12);
    const data = ENEMY_FISH[tier - 1];
    const fromLeft = Math.random() < .5;
    const extent = fishExtent(images.enemies[tier - 1], data.size);
    const margin = extent.width / 2 + 3;
    const e = {
      id: nextEntityId++, tier, name: data.name, size: data.size, xp: data.xp, color: data.color,
      x: initial ? rand(margin, Math.max(margin + 1, W - margin)) : (fromLeft ? -margin : W + margin),
      y: rand(H * .16, H * .86), baseY: 0, vx: (fromLeft ? 1 : -1) * data.speed * rand(.75, 1.2),
      phase: rand(0, TAU), amp: rand(4, 17), dead: false,
    };
    if (initial && openingIndex < living.length) {
      const owner = living[openingIndex % living.length];
      e.x = clamp(owner.x + owner.facing * Math.min(108, W * .2), margin, W - margin);
      e.y = owner.y - .32 * Math.min(86, H * .18);
      e.vx = -owner.facing * Math.abs(e.vx);
    } else if (initial && living.some((player) => Math.hypot(e.x - player.x, e.y - player.y) < (canEat(player, e) ? 56 : 145))) {
      e.y = H * (e.y < H * .54 ? .22 : .83);
    }
    e.baseY = e.y;
    enemies.push(e);
  }

  function baseFishCount() {
    const level = Math.max(1, ...players.filter((player) => !player.out).map((player) => player.level));
    return ReefFish.fishCapacity(viewportW * viewportH, players.length, level);
  }

  function targetFishCount() {
    return baseFishCount() + (activeEvent?.name === "鱼潮迁徙" ? 1 : 0);
  }

  function spawnItem(type, x, y) {
    items.push({ id: nextEntityId++, type, x: x ?? rand(W * .15, W * .85), y: y ?? rand(H * .21, H * .78), r: type === "mutation" ? 16 : 13, life: type === "mutation" ? 18 : 14, phase: rand(0, TAU) });
  }

  function cue(name, position = W / 2, detail = 0) {
    const pan = clamp(position / W * 2 - 1, -1, 1);
    GameAudio.play(name, pan, detail);
    if (lanRoom?.player === 0 && name !== "select") {
      soundEvents.push([++soundSerial, name, pan, detail]);
      if (soundEvents.length > 12) soundEvents.shift();
    }
  }

  function addParticles(x, y, color, count = 12, power = 90) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const s = rand(power * .25, power);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.35, .8), max: .8, r: rand(1, 3.4), color });
    }
  }

  function addFloater(x, y, text, color = "#e6f3f4", size = 15) {
    floaters.push({ x, y, text, color, size, life: 1.05, max: 1.05 });
  }

  function showToast(text, duration = 2.8) {
    $("toast").textContent = text;
    $("toast").classList.add("show");
    toastTimer = duration;
  }

  function gainXP(p, amount) {
    if (p.out) return;
    const fish = PLAYER_FISH[p.fishIndex];
    p.xp += amount * (1 + p.up.xp) * (fish.xp || 1) * (activeEvent && activeEvent.name === "暖流加速" ? 1.1 : 1);
    const previousLevel = p.level;
    const previousStage = stageIndex(p);
    while (p.level < MAX_LEVEL && p.xp >= xpNeeded(p)) {
      p.xp -= xpNeeded(p);
      p.level++;
    }
    if (p.level > previousLevel) {
      addParticles(p.x, p.y, p.color, 34, 150);
      addFloater(p.x, p.y - playerSize(p), `进化 Lv.${p.level}`, p.color, 18);
      cue("grow", p.x);
      const nextStage = stageIndex(p);
      if (nextStage > previousStage) {
        showToast(`${playerLabel(p.id)} 进化为 ${STAGES[nextStage].name}`);
        if (mode === "roguelike") for (let stage = previousStage; stage < nextStage; stage++) upgradeQueue.push(p.id);
      }
    }
    if (p.level === MAX_LEVEL) p.xp = xpNeeded(p);
  }

  function rewardMultiplier(p) {
    return (1 + p.up.reward) * PLAYER_FISH[p.fishIndex].reward * (activeEvent && activeEvent.name === "猎食狂热" ? 1.5 : 1);
  }

  function eatEnemy(p, e) {
    e.dead = true;
    p.eaten++;
    if (mode === "famine") p.reserve = Math.min(32, p.reserve + 4);
    p.combo++;
    p.comboTimer = 3 + p.up.combo;
    maxCombo = Math.max(maxCombo, p.combo);
    const comboMult = 1 + Math.min(.8, (p.combo - 1) * .1);
    const score = Math.round((30 + e.tier * 18) * comboMult * rewardMultiplier(p));
    p.score += score;
    gainXP(p, ReefFish.mealXP(p.level, ENEMY_FISH[e.tier - 1]));
    addParticles(e.x, e.y, e.color, 12 + e.tier, 70 + e.tier * 8);
    addFloater(e.x, e.y - e.size * .4, `+${score}`, p.color, 14 + Math.min(7, e.tier));
    if (p.combo > 1) addFloater(p.x, p.y - playerSize(p) - 18, `${p.combo} 连击`, "#f6d98b", 13);
    cue("eat", e.x, Math.min(8, p.combo));
    if (MODE_INFO[mode].items && Math.random() < .055 + e.tier * .006) {
      spawnItem(pick(["pearl", "pearl", "star", "shield", "current"]), e.x, e.y);
    }
  }

  function hurtPlayer(p, source) {
    if (p.out || p.invuln > 0 || p.dashTime > 0) return;
    if (p.shield > 0) {
      p.shield--;
      p.invuln = 1.2;
      addParticles(p.x, p.y, "#c7a8ff", 22, 130);
      addFloater(p.x, p.y - playerSize(p), "护盾抵挡", "#c7a8ff", 15);
      cue("shield", p.x);
      return;
    }
    p.lives--;
    p.combo = 0;
    p.invuln = 2.6;
    p.flash = .35;
    screenFlash = .28;
    shake = reducedMotion.matches ? 0 : 4;
    addParticles(p.x, p.y, "#ff8d82", 26, 150);
    addFloater(p.x, p.y - playerSize(p), "生命 -1", "#ff8d82", 16);
    cue("hurt", p.x);
    if (p.lives <= 0) {
      if (["classic", "salvage", "famine"].includes(mode)) {
        p.out = true;
        p.vx = p.vy = 0;
        showToast(`${playerLabel(p.id)} 出局`);
        if (players.every((player) => player.out) || (players.length > 1 && relation === "versus")) endGame();
        return;
      }
      p.lives = p.maxLives;
      p.score = Math.max(0, Math.round(p.score * .82));
      p.xp = Math.floor(p.xp * .7);
      showToast(`${playerLabel(p.id)} 重新入海，扣除 18% 分数`);
    }
    $("eventText").textContent = `${playerLabel(p.id)} 碰到了${source}，剩余 ${p.lives} 条命。`;
  }

  function updatePlayer(p, dt) {
    if (p.out) return;
    const fish = PLAYER_FISH[p.fishIndex];
    const { x: dx, y: dy } = movementVector(p);
    const intent = Math.hypot(dx, dy);
    if (intent > .12) { p.aimX = dx / intent; p.aimY = dy / intent; }
    const currentBoost = activeEvent && activeEvent.name === "暖流加速" ? 1.18 : 1;
    const speed = (185 + Math.min(70, p.level * 5)) * fish.speed * (1 + p.up.speed) * currentBoost;
    const targetVx = dx * speed;
    const targetVy = dy * speed;
    const reversing = dx * p.vx + dy * p.vy < 0;
    const steer = 1 - Math.exp(-dt * (intent === 0 || reversing ? 20 : 14));
    p.vx += (targetVx - p.vx) * steer;
    p.vy += (targetVy - p.vy) * steer;
    if (p.dashTime > 0) {
      p.dashTime -= dt;
      p.vx = p.dashX * speed * 3.1;
      p.vy = p.dashY * speed * 3.1;
      p.trailTimer -= dt;
      if (p.trailTimer <= 0) {
        p.trailTimer = .025;
        particles.push({ x: p.x, y: p.y, vx: rand(-20, 20), vy: rand(-20, 20), life: .45, max: .45, r: rand(2, 5), color: p.color });
      }
    }
    const extent = fishExtent(images.players[p.fishIndex], playerSize(p));
    const edgeX = extent.width * .45 + 3;
    const edgeY = extent.height * .44 + 5;
    p.x = clamp(p.x + p.vx * dt, edgeX, W - edgeX);
    p.y = clamp(p.y + p.vy * dt, edgeY, H - edgeY);
    if (Math.abs(p.vx) > 8) p.facing = p.vx > 0 ? 1 : -1;
    p.invuln = Math.max(0, p.invuln - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.flash = Math.max(0, p.flash - dt);
    p.comboTimer -= dt;
    if (p.comboTimer <= 0) p.combo = 0;
    if (p.up.shield > 0) {
      p.shieldTimer -= dt;
      if (p.shieldTimer <= 0) {
        p.shieldTimer = Math.max(7, 18 - p.up.shield * 2);
        p.shield = Math.min(1 + p.up.shield, p.shield + 1);
        addFloater(p.x, p.y - playerSize(p), "相位鳞甲", "#c7a8ff", 13);
      }
    }
    if (p.dashTime <= 0) p.trailTimer -= dt;
    if (p.dashTime <= 0 && p.trailTimer <= 0 && Math.hypot(p.vx, p.vy) > 60) {
      p.trailTimer = .07;
      particles.push({ x: p.x - p.facing * playerRadius(p), y: p.y + rand(-5, 5), vx: -p.vx * .12, vy: rand(-8, 8), life: .5, max: .5, r: rand(1, 2.6), color: p.color });
    }
  }

  function dash(p) {
    if (state !== "playing" || !p || p.out || p.dashCd > 0) return;
    const fish = PLAYER_FISH[p.fishIndex];
    const eventMult = activeEvent && activeEvent.name === "相位潮汐" ? .5 : 1;
    p.dashCd = 4.2 * fish.dash * p.up.dash * eventMult;
    p.dashTime = (.24 + (1 - p.up.dash) * .17) * fish.dashDuration;
    const direction = movementVector(p);
    const length = Math.hypot(direction.x, direction.y);
    p.dashX = length > .08 ? direction.x / length : p.aimX;
    p.dashY = length > .08 ? direction.y / length : p.aimY;
    p.invuln = Math.max(p.invuln, p.dashTime + .08);
    addParticles(p.x, p.y, p.color, 12, 80);
    cue("dash", p.x);
  }

  function updateEnemies(dt) {
    const currentBoost = activeEvent && activeEvent.name === "暖流加速" ? 1.2 : 1;
    for (const e of enemies) {
      if (e.dead) continue;
      let desiredY = e.baseY + Math.sin(elapsed * 1.3 + e.phase) * e.amp;
      let reactionSpeed = 1;
      let closest = Infinity;
      for (const player of players) {
        if (player.out) continue;
        const distance = Math.hypot(e.x - player.x, e.y - player.y);
        const reactionRange = Math.min(170, W * .23) + e.tier * 1.8;
        const bearing = (player.x - e.x) * Math.sign(e.vx);
        if (distance >= closest || distance >= reactionRange || bearing < -reactionRange * .5) continue;
        const relation = feedingRelation(player, e);
        if (relation === "neutral") continue;
        const strength = 1 - distance / reactionRange;
        const direction = Math.sign(e.y - player.y) || (Math.sin(e.phase) < 0 ? -1 : 1);
        const offset = relation === "prey" ? direction * 45 : clamp(player.y - e.baseY, -76, 76);
        desiredY = e.baseY + offset * strength + Math.sin(elapsed * 1.3 + e.phase) * e.amp;
        reactionSpeed = 1 + strength * (relation === "prey" ? .95 : .65);
        closest = distance;
      }
      e.x += e.vx * currentBoost * reactionSpeed * dt;
      const extent = fishExtent(images.enemies[e.tier - 1], e.size);
      const edge = extent.height / 2 + 4;
      e.y += (clamp(desiredY, edge, H - edge) - e.y) * Math.min(1, dt * 1.4);
      const exit = extent.width / 2 + 5;
      if (e.vx < 0 ? e.x < -exit : e.x > W + exit) { e.dead = true; continue; }
      let hunter = null;
      let nearestBite = Infinity;
      const threatened = [];
      for (const player of players) {
        if (player.out) continue;
        const relation = feedingRelation(player, e);
        if (relation === "neutral") continue;
        const playerExtent = fishExtent(images.players[player.fishIndex], playerSize(player));
        const edible = relation === "prey";
        const distance = fishContactDistance(player, playerExtent, e, extent, edible ? 1 + player.up.bite : 1);
        if (distance > 1) continue;
        if (!edible) threatened.push(player);
        else if (distance < nearestBite || (distance === nearestBite && player.id === e.id % players.length)) {
          hunter = player;
          nearestBite = distance;
        }
      }
      if (hunter) eatEnemy(hunter, e);
      else for (const player of threatened) {
        hurtPlayer(player, e.name);
        if (state === "result") break;
      }
      if (state === "result") break;
    }
    enemies = enemies.filter((e) => !e.dead);
  }

  function updateVersus(dt) {
    if (relation !== "versus" || players.length < 2) return;
    const [a, b] = players;
    if (a.out || b.out) return;
    if (fishContactDistance(a, fishExtent(images.players[a.fishIndex], playerSize(a)), b, fishExtent(images.players[b.fishIndex], playerSize(b))) > 1) return;
    const relative = versusRelation(a, b);
    if (relative === "neutral") return;
    const [predator, prey] = relative === "prey" ? [a, b] : [b, a];
    if (prey.invuln > 0 || prey.dashTime > 0) return;
    if (prey.shield > 0) { hurtPlayer(prey, predator.name); return; }
    predator.score += Math.round(600 * rewardMultiplier(predator));
    predator.eaten++;
    gainXP(predator, 55);
    addParticles(prey.x, prey.y, prey.color, 36, 170);
    addFloater(prey.x, prey.y, "对手被吞食", predator.color, 18);
    hurtPlayer(prey, `${predator.name} 的吞食`);
    showToast(`${predator.id === 0 ? "P1" : "P2"} 在对战中吞食了对手！`);
    cue("eat", prey.x, 6);
  }

  function updateItems(dt) {
    for (const item of items) {
      item.life -= dt;
      if (item.life <= 0) continue;
      item.phase += dt * 2;
      for (const p of players) {
        if (p.out) continue;
        const d = Math.hypot(p.x - item.x, p.y - item.y);
        if (d < 95 + p.up.magnet && d > 1) {
          const pull = (1 - d / (110 + p.up.magnet)) * 260;
          item.x += (p.x - item.x) / d * pull * dt;
          item.y += (p.y - item.y) / d * pull * dt;
        }
        if (d < playerRadius(p) + item.r) {
          item.life = 0;
          applyItem(p, item);
          break;
        }
      }
    }
    items = items.filter((i) => i.life > 0);
  }

  function applyItem(p, item) {
    if (item.type === "mutation") {
      const upgrade = pick(UPGRADES);
      applyUpgrade(p, upgrade);
      showToast(`${playerLabel(p.id)} 获得随机异变「${upgrade.name}」`);
      return;
    }
    if (item.type === "pearl") {
      if (mode === "salvage") { p.pearls++; p.score += 150; }
      gainXP(p, 12);
      addFloater(item.x, item.y, "成长 +12", "#f6d98b", 14);
    } else if (item.type === "star") {
      const score = Math.round(350 * rewardMultiplier(p));
      p.score += score;
      addFloater(item.x, item.y, `+${score}`, "#f6d98b", 17);
    } else if (item.type === "shield") {
      p.shield = Math.min(3, p.shield + 1);
      addFloater(item.x, item.y, "护盾 +1", "#c7a8ff", 15);
    } else if (item.type === "current") {
      p.up.speed += .05;
      addFloater(item.x, item.y, "航速 +5%", "#6ee7de", 15);
    }
    cue("pickup", p.x);
    addParticles(item.x, item.y, item.type === "shield" ? "#c7a8ff" : "#f6d98b", 14, 90);
  }

  function startEvent() {
    if (!MODE_INFO[mode].events) return;
    if (!eventDeck.length) eventDeck = [...EVENTS];
    const [event] = eventDeck.splice(Math.floor(Math.random() * eventDeck.length), 1);
    activeEvent = { ...event, remaining: event.duration };
    showToast(`海域事件 · ${event.name}：${event.desc}`, 4.2);
    $("eventText").textContent = `${event.name}：${event.desc}`;
    cue("event");
    if (event.name === "珍珠雨") {
      for (let i = 0; i < 5; i++) spawnItem("pearl");
    }
    if (event.name === "鱼潮迁徙") {
      if (enemies.length < targetFishCount()) spawnEnemy();
    }
  }

  function update(dt) {
    elapsed += dt;
    hintTimer += dt;
    if (hintTimer > 9) $("controlHint").classList.add("faded");
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) $("toast").classList.remove("show");
    }
    screenFlash = Math.max(0, screenFlash - dt);
    shake = Math.max(0, shake - dt * 28);
    players.forEach((p) => updatePlayer(p, dt));
    updateEnemies(dt);
    if (state !== "playing") return;
    updateVersus(dt);
    if (state !== "playing") return;
    updateItems(dt);

    if (mode === "salvage") {
      if (salvageCount() >= 8) { endGame(); return; }
      if ((itemTimer -= dt) <= 0) {
        if (items.length < 3) spawnItem("pearl");
        itemTimer = rand(3, 6);
      }
    } else if (mode === "famine") {
      for (const player of players.filter(member => !member.out)) {
        player.reserve = Math.max(0, player.reserve - dt);
        if (!player.reserve) {
          player.out = true;
          player.lives = 0;
          showToast(`${playerLabel(player.id)} 断粮出局`);
        }
      }
      if (players.every(player => player.out) || (relation === "versus" && players.some(player => player.out))) { endGame(); return; }
    }

    spawnTimer -= dt;
    if (spawnTimer <= 0 && enemies.length < targetFishCount()) {
      spawnEnemy();
      spawnTimer = activeEvent?.name === "鱼潮迁徙" ? rand(1, 1.7) : rand(1.7, 3);
    }
    if (MODE_INFO[mode].items) {
      itemTimer -= dt;
      if (itemTimer <= 0) {
        spawnItem(pick(["pearl", "pearl", "star", "shield", "current"]));
        itemTimer = rand(7, 12);
      }
    }
    if (MODE_INFO[mode].events && !activeEvent && (eventTimer -= dt) <= 0) {
      startEvent();
      eventTimer = rand(17, 32);
    }
    if (mode === "random" && (mutationTimer -= dt) <= 0) {
      spawnItem("mutation");
      mutationTimer = rand(32, 54);
      showToast("随机异变出现 · 拾取菱形晶体获得强化", 3.4);
      cue("event");
    }
    if (activeEvent) {
      activeEvent.remaining -= dt;
      if (activeEvent.remaining <= 0) {
        $("eventText").textContent = `${activeEvent.name} 已消退，海域恢复稳定。`;
        activeEvent = null;
      }
    }
    const newZone = Math.min(zones.length - 1, Math.floor(elapsed / 55));
    if (newZone > zoneIndex) {
      enterZone(newZone);
      showToast(`进入新海域 · ${zones[zoneIndex].name}`, 3.5);
    }
    updateParticles(dt);
    if (elapsed >= (MODE_INFO[mode].duration ?? Infinity)) endGame();
    hudTimer -= dt;
    if (hudTimer <= 0) { hudTimer = .1; updateHUD(); }
    processUpgradeQueue();
  }

  function updateParticles(dt) {
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= .985;
      p.vy *= .985;
    }
    particles = particles.filter((p) => p.life > 0);
    for (const f of floaters) { f.life -= dt; f.y -= 28 * dt; }
    floaters = floaters.filter((f) => f.life > 0);
    for (const b of bubbles) {
      b.y -= b.speed * dt;
      b.x += Math.sin(elapsed + b.phase) * b.drift * dt;
      if (b.y < -8) { b.y = H + 8; b.x = edgeX(); }
    }
  }

  function fishExtent(img, size) {
    const width = ReefFish.fishWidth(size, viewportW, viewportH) / zones[zoneIndex].zoom;
    const aspect = img ? img.width / img.height : 2;
    return { width, height: width / aspect };
  }

  function fishContactDistance(first, firstExtent, second, secondExtent, reach = 1) {
    const radiusX = (firstExtent.width * reach + secondExtent.width) * .40;
    const radiusY = (firstExtent.height * reach + secondExtent.height) * .38;
    return Math.hypot((first.x - second.x) / radiusX, (first.y - second.y) / radiusY);
  }

  function versusRelation(viewer, other) {
    const ratio = playerSize(viewer) / playerSize(other);
    return ratio > 1.28 ? "prey" : ratio < 1 / 1.28 ? "danger" : "neutral";
  }

  function drawFish(img, x, y, size, facing, color, alpha = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing < 0 ? -1 : 1, 1);
    ctx.globalAlpha = alpha;
    const { width, height } = fishExtent(img, size);
    if (img) {
      ctx.shadowColor = "#001619b5";
      ctx.shadowBlur = 4 * DPR;
      ctx.drawImage(img, -width / 2, -height / 2, width, height);
    } else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(width * .06, 0, width * .41, height * .46, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-width * .24, 0);
      ctx.lineTo(-width * .5, -height * .38);
      ctx.lineTo(-width * .5, height * .38);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#22363b";
      ctx.beginPath();
      ctx.arc(width * .31, -height * .10, Math.max(1, height * .067), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBackground() {
    ctx.drawImage(background, 0, 0, W, H);
    ctx.save();
    ctx.fillStyle = "rgba(192,225,211,.13)";
    for (const b of bubbles) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPlayer(p, time) {
    if (p.out) return;
    const size = playerSize(p);
    const image = images.players[p.fishIndex];
    const extent = fishExtent(image, size);
    const alpha = p.invuln > 0 ? .87 : 1;
    const accent = p.id === 0 ? "#9de7d0" : "#ffc287";
    if (p.shield > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(199,168,255,.65)";
      ctx.lineWidth = 1.5;
      ctx.shadowColor = "#c7a8ff";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, extent.width / 2 + 5, extent.height / 2 + 5, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    const wobble = reducedMotion.matches ? 0 : Math.sin(time * 7 + p.id) * .035;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(wobble);
    drawFish(image, 0, 0, size, p.facing, p.color, alpha);
    ctx.restore();
    if (p.flash > 0) {
      ctx.save();
      ctx.globalAlpha = p.flash * 2;
      ctx.fillStyle = "#ff8d82";
      ctx.beginPath();
      ctx.arc(p.x, p.y, size * .75, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    const zoom = zones[zoneIndex].zoom;
    const labelY = Math.max(12 / zoom, p.y - extent.height / 2 - 11 / zoom);
    const label = `${playerLabel(p.id)} · ${p.level}级`;
    ctx.translate(p.x, labelY);
    ctx.scale(1 / zoom, 1 / zoom);
    const other = players[1 - p.id];
    if (relation === "versus" && other && !other.out && (!lanRoom || lanRoom.player !== p.id) && Math.hypot(other.x - p.x, other.y - p.y) < (250 / zoom + extent.width / 2)) {
      drawPreyMark(0, -3, versusRelation(other, p), label);
      ctx.restore();
      return;
    }
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    const width = ctx.measureText(label).width + 12;
    ctx.fillStyle = "#102d30eb";
    ctx.beginPath();
    ctx.roundRect(-width / 2, -11, width, 16, 7);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }

  function drawPreyMark(x, y, relation, label) {
    ctx.font = "600 10px system-ui, sans-serif";
    const textWidth = ctx.measureText(label).width;
    const width = textWidth + 22;
    const iconX = x - width / 2 + 8;
    ctx.fillStyle = "#0b2529e6";
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - 8, width, 16, 7);
    ctx.fill();
    ctx.fillStyle = { prey: "#a0e3c5", neutral: "#c9d6d5", danger: "#ffac83" }[relation];
    ctx.beginPath();
    if (relation === "prey") ctx.arc(iconX, y, 4.5, 0, TAU);
    else if (relation === "neutral") ctx.roundRect(iconX - 4.5, y - 4, 9, 8, 1.5);
    else { ctx.moveTo(iconX, y - 5.2); ctx.lineTo(iconX + 5.5, y + 4.4); ctx.lineTo(iconX - 5.5, y + 4.4); ctx.closePath(); }
    ctx.fill();
    ctx.strokeStyle = "#173435";
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    if (relation === "danger") { ctx.moveTo(iconX, y - 1.9); ctx.lineTo(iconX, y + .8); ctx.moveTo(iconX, y + 2); ctx.lineTo(iconX, y + 2.8); }
    else {
      ctx.moveTo(iconX - 2.55, y); ctx.lineTo(iconX + 2.55, y);
      if (relation === "prey") { ctx.moveTo(iconX, y - 2.55); ctx.lineTo(iconX, y + 2.55); }
    }
    ctx.stroke();
    ctx.fillStyle = "#f3efdf";
    ctx.textAlign = "left";
    ctx.fillText(label, iconX + 8, y + 3.4);
  }

  function drawEnemy(e) {
    const image = images.enemies[e.tier - 1];
    const extent = fishExtent(image, e.size);
    drawFish(image, e.x, e.y, e.size, e.vx > 0 ? 1 : -1, e.color);
    const zoom = zones[zoneIndex].zoom;
    const range = clamp(Math.min(viewportW, viewportH) * .36, 154, 270) / zoom + extent.width * .44;
    const viewers = players.filter((player) => !player.out && (!lanRoom || lanRoom.player === player.id) && Math.hypot(player.x - e.x, player.y - e.y) <= range);
    if (!viewers.length) return;
    ctx.save();
    const top = e.y - extent.height / 2 - 10 / zoom;
    ctx.translate(e.x, top < 10 / zoom ? e.y + extent.height / 2 + 10 / zoom : top);
    ctx.scale(1 / zoom, 1 / zoom);
    viewers.forEach((player, index) => {
      const tag = playType === "local" ? `P${player.id + 1}` : String(e.tier);
      drawPreyMark((index - (viewers.length - 1) / 2) * 37, 0, feedingRelation(player, e), tag);
    });
    ctx.restore();
  }

  function drawItem(item, time) {
    const y = item.y + Math.sin(time * 2.6 + item.phase) * 4;
    ctx.save();
    ctx.translate(item.x, y);
    ctx.shadowBlur = 16;
    if (item.type === "mutation") {
      ctx.strokeStyle = "#261d46";
      ctx.fillStyle = "#e4b7f5";
      ctx.shadowColor = "#d58eff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(12, 0);
      ctx.lineTo(0, 16);
      ctx.lineTo(-12, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff0f8";
      ctx.fillRect(-2, -6, 4, 12);
    } else if (item.type === "pearl") {
      ctx.shadowColor = "#f6d98b";
      const g = ctx.createRadialGradient(-4, -4, 1, 0, 0, 12);
      g.addColorStop(0, "#fff8d9"); g.addColorStop(.45, "#f6d98b"); g.addColorStop(1, "#9e7c3b");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fill();
    } else if (item.type === "star") {
      ctx.shadowColor = "#f6d98b"; ctx.fillStyle = "#ffe6a3";
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const r = i % 2 ? 5 : 12;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath(); ctx.fill();
    } else if (item.type === "shield") {
      ctx.shadowColor = "#c7a8ff"; ctx.strokeStyle = "#c7a8ff"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(10, -7); ctx.lineTo(8, 5); ctx.lineTo(0, 12); ctx.lineTo(-8, 5); ctx.lineTo(-10, -7); ctx.closePath(); ctx.stroke();
    } else {
      ctx.shadowColor = "#6ee7de"; ctx.strokeStyle = "#6ee7de"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 10, .3, 5.4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, -8); ctx.lineTo(11, -3); ctx.lineTo(5, -2); ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.textAlign = "center";
    for (const f of floaters) {
      ctx.globalAlpha = clamp(f.life / f.max, 0, 1);
      ctx.fillStyle = f.color;
      ctx.font = `${f.size}px Microsoft YaHei, sans-serif`;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  function cameraView() {
    const scale = Math.max(canvas.width / W, canvas.height / H);
    const width = canvas.width / scale, height = canvas.height / scale;
    const subject = players[lanRoom?.player ?? 0];
    const focus = subject?.out ? players.find(player => !player.out) : subject;
    return { scale, left: clamp((focus?.x ?? W / 2) - width / 2, 0, Math.max(0, W - width)), top: clamp((focus?.y ?? H / 2) - height / 2, 0, Math.max(0, H - height)) };
  }

  function draw(time) {
    const view = cameraView();
    ctx.setTransform(view.scale, 0, 0, view.scale, -view.left * view.scale, -view.top * view.scale);
    drawBackground();
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    if (state !== "menu") {
      items.forEach((i) => drawItem(i, time));
      enemies.forEach(drawEnemy);
      players.forEach((p) => drawPlayer(p, time));
      if (mode === "salvage" && items.length) {
        const crew = lanRoom ? [players[lanRoom.player]] : players;
        for (const player of crew.filter(member => member && !member.out)) {
          const target = items.reduce((nearest, item) => Math.hypot(item.x - player.x, item.y - player.y) < Math.hypot(nearest.x - player.x, nearest.y - player.y) ? item : nearest);
          if (Math.hypot(player.x - target.x, player.y - target.y) < 80) continue;
          ctx.save();
          ctx.translate(player.x, player.y);
          ctx.rotate(Math.atan2(target.y - player.y, target.x - player.x));
          ctx.translate(fishExtent(images.players[player.fishIndex], playerSize(player)).width / 2 + 12, 0);
          ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-3, -4); ctx.lineTo(-3, 4); ctx.closePath();
          ctx.fillStyle = "#f6d98b"; ctx.fill(); ctx.restore();
        }
      }
      drawParticles();
    }
    ctx.restore();
    if (screenFlash > 0) {
      ctx.fillStyle = `rgba(255,90,80,${screenFlash * .45})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function updateHUD() {
    if (!players.length) return;
    players.forEach((p, i) => {
      const n = i + 1;
      $(`p${n}Name`).textContent = p.name;
      $(`p${n}Level`).textContent = `Lv.${p.level}`;
      $(`p${n}Score`).textContent = p.score.toLocaleString("zh-CN");
      $(`p${n}Stage`).textContent = `${STAGES[stageIndex(p)].name} · ${ReefGear.get(p.gear).name}`;
      $(`p${n}Size`).textContent = Math.round(playerSize(p));
      $(`p${n}Eaten`).textContent = p.eaten;
      $(`p${n}Progress`).style.width = `${clamp(p.xp / xpNeeded(p) * 100, 0, 100)}%`;
      const combo = $(`p${n}Combo`);
      combo.textContent = p.combo > 1 ? `${p.combo} 连击` : "";
      combo.classList.toggle("show", p.combo > 1);
      const health = $(`p${n}Health`);
      if (health.children.length !== p.maxLives) health.innerHTML = Array.from({ length: p.maxLives }, () => "<i></i>").join("");
      [...health.children].forEach((el, idx) => el.classList.toggle("lost", idx >= p.lives));
      health.setAttribute("aria-label", `剩余生命 ${p.lives}/${p.maxLives}`);
      const dash = $(`p${n}Dash`);
      dash.textContent = p.out ? "已出局" : p.dashCd > 0 ? `冲刺 ${p.dashCd.toFixed(1)}s` : "冲刺就绪";
      dash.classList.toggle("ready", !p.out && p.dashCd <= 0);
      const touchDash = document.querySelector(`.dash-button[data-seat="${i}"]`);
      touchDash.classList.toggle("cooling", p.out || p.dashCd > 0);
      touchDash.querySelector("span").textContent = p.out ? "出局" : p.dashCd > 0 ? `${Math.ceil(p.dashCd)}s` : "冲刺";
    });
    const timer = $("timer");
    if (MODE_INFO[mode].duration) {
      const left = Math.max(0, Math.ceil(MODE_INFO[mode].duration - elapsed));
      timer.textContent = formatTime(left);
      timer.setAttribute("aria-label", `剩余时间 ${timer.textContent}`);
      timer.style.color = left <= 15 ? "#ff8d82" : "";
    } else {
      timer.textContent = formatTime(elapsed);
      timer.setAttribute("aria-label", `游玩时长 ${timer.textContent}`);
      timer.style.color = "";
    }
    if (mode === "salvage") $("liveText").textContent = relation === "versus" && players.length > 1 ? `珠 ${players.map(player => player.pearls).join(":")}` : `金珠 ${salvageCount()}/8`;
    else if (mode === "famine") $("liveText").textContent = `粮 ${players.map(player => Math.ceil(player.reserve)).join("/")}秒`;
    else if (activeEvent) $("liveText").textContent = `${activeEvent.name} · ${Math.ceil(activeEvent.remaining)}s`;
    else $("liveText").textContent = "";
  }

  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function processUpgradeQueue() {
    if (state !== "playing" || currentUpgradePlayer || !upgradeQueue.length) return;
    const id = upgradeQueue.shift();
    const p = players[id];
    if (!p) { processUpgradeQueue(); return; }
    currentUpgradePlayer = p;
    state = "upgrade";
    clearMovement();
    upgradeSerial++;
    upgradeChoices = [];
    const pool = [...UPGRADES];
    while (upgradeChoices.length < 3) upgradeChoices.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id);
    renderUpgrade(p.id, upgradeChoices, upgradeSerial);
    cue("pickup", p.x);
  }

  function renderUpgrade(playerId, choices, serial) {
    const canChoose = !lanRoom || lanRoom.player === playerId;
    $("upgradeTitle").textContent = playType === "solo" ? "选择强化" : `${playerLabel(playerId)} · 选择强化`;
    $("upgradeSubtitle").textContent = canChoose ? "强化持续到本局结束。" : "等待另一位玩家选择。";
    $("upgradeCards").innerHTML = choices.map((id) => UPGRADES.find((upgrade) => upgrade.id === id)).map((u) => `
      <button class="upgrade-card" type="button" data-upgrade="${u.id}" ${canChoose ? "" : "disabled"}>
        <span class="upgrade-type">${u.type}</span>
        <h3>${u.name}</h3>
        <p>${u.desc}</p>
      </button>`).join("");
    $("upgradeCards").querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (lanRoom?.player === 1) sendLan({ type: "upgrade", id: btn.dataset.upgrade, serial });
        else chooseUpgrade(btn.dataset.upgrade, serial, playerId);
      });
    });
    $("upgradeOverlay").hidden = false;
    if (canChoose) $("upgradeCards").querySelector("button")?.focus();
  }

  function applyUpgrade(p, upgrade) {
    upgrade.apply(p);
    addParticles(p.x, p.y, p.color, 24, 110);
    addFloater(p.x, p.y - playerSize(p), upgrade.name, p.color, 16);
    $("eventText").textContent = `${playerLabel(p.id)} 获得强化「${upgrade.name}」`;
    cue("pickup", p.x);
  }

  function chooseUpgrade(id, serial, playerId) {
    const p = currentUpgradePlayer;
    if (!p || state !== "upgrade" || p.id !== playerId || serial !== upgradeSerial || !upgradeChoices.includes(id)) return;
    applyUpgrade(p, UPGRADES.find((upgrade) => upgrade.id === id));
    currentUpgradePlayer = null;
    upgradeChoices = [];
    $("upgradeOverlay").hidden = true;
    state = "playing";
    canvas.focus({ preventScroll: true });
    updateHUD();
  }

  function setPaused(paused) {
    if (paused && state === "playing") {
      state = "paused";
      clearMovement();
      toggleStats(false);
      $("pauseOverlay").hidden = false;
      $("resumeBtn").focus();
    } else if (!paused && state === "paused") {
      state = "playing";
      $("pauseOverlay").hidden = true;
      $("helpOverlay").hidden = true;
      toggleStats(false);
      canvas.focus({ preventScroll: true });
      lastTime = performance.now();
    }
  }

  function endGame() {
    if (state === "result" || state === "menu") return;
    state = "result";
    clearMovement();
    renderResult();
    cue("end");
  }

  function salvageCount() {
    return relation === "versus" ? Math.max(...players.map(player => player.pearls)) : players.reduce((sum, player) => sum + player.pearls, 0);
  }

  function renderResult() {
    $("upgradeOverlay").hidden = true;
    $("pauseOverlay").hidden = true;
    const [first, second] = players;
    $("resultTitle").textContent = mode === "timed" ? "计时挑战结算" : "本局结算";
    players.forEach((player, index) => {
      $(`r${index + 1}Score`).textContent = player.score.toLocaleString("zh-CN");
      $(`r${index + 1}Detail`).textContent = `${player.eaten} 次吞食 · ${STAGES[stageIndex(player)].name} · Lv.${player.level}`;
    });
    if (second) {
      const leader = first.score === second.score ? 0 : first.score > second.score ? 1 : 2;
      const winner = first.out !== second.out ? (first.out ? 2 : 1) : leader;
      $("resultSubtitle").textContent = relation === "coop" ? `双人合计 ${(first.score + second.score).toLocaleString("zh-CN")} 分` : winner ? `P${winner} 获胜` : "平局";
      $("rMvp").textContent = leader ? `P${leader} 分数领先` : "双方同分";
    } else {
      $("resultSubtitle").textContent = first.out ? "生命耗尽" : "";
      $("rMvp").textContent = "";
    }
    $("rTime").textContent = formatTime(elapsed);
    if (mode === "salvage") {
      $("resultTitle").textContent = salvageCount() >= 8 ? "打捞完成" : "打捞结束";
      $("resultSubtitle").textContent = second && relation === "versus" ? `P1 ${first.pearls} 珠 · P2 ${second.pearls} 珠` : `已收集 ${salvageCount()} / 8 颗金珠`;
    } else if (mode === "famine") {
      $("resultTitle").textContent = elapsed >= MODE_INFO.famine.duration && players.some(player => !player.out) ? "成功渡过饥潮" : "远征结束";
    }
    $("rMode").textContent = `${MODE_INFO[mode].name} · ${!second ? "单人" : relation === "coop" ? "合作" : "对战"}`;
    $("rCombo").textContent = maxCombo;
    const guest = lanRoom?.player === 1;
    $("continueBtn").hidden = guest || Boolean(MODE_INFO[mode].duration) || players.some((player) => player.out);
    $("restartBtn").hidden = guest;
    $("resultMenuBtn").textContent = guest ? "离开房间" : "重新选鱼";
    $("resultOverlay").hidden = false;
    (guest ? $("resultMenuBtn") : $("restartBtn")).focus();
    updateHUD();
  }

  function returnToMenu() {
    state = "menu";
    players = [];
    enemies = [];
    items = [];
    particles = [];
    floaters = [];
    upgradeQueue = [];
    currentUpgradePlayer = null;
    activeEvent = null;
    zoneIndex = 0;
    syncArena();
    clearMovement();
    document.body.classList.remove("in-game");
    document.body.classList.add("menu-open");
    $("menu").hidden = false;
    $("pauseOverlay").hidden = true;
    $("upgradeOverlay").hidden = true;
    $("resultOverlay").hidden = true;
    $("helpOverlay").hidden = true;
    $("toast").classList.remove("show");
    toggleStats(false);
    $("liveText").textContent = "";
    $("modeTitle").textContent = MODE_INFO[mode].name;
    $("timer").textContent = "00:00";
    refreshSetup();
    buildBackground();
    resetBubbles();
    $("startBtn").focus({ preventScroll: true });
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      const root = document.documentElement;
      if (root.requestFullscreen) root.requestFullscreen().catch(() => showToast("当前环境无法进入全屏，请使用浏览器全屏功能。"));
      else showToast("当前浏览器不支持全屏 API。");
    } else if (document.exitFullscreen) document.exitFullscreen();
  }

  function renderFishOptions() {
    selectedFish.forEach((index, seat) => {
      const host = $(`p${seat + 1}FishOptions`);
      if (!host.childElementCount) {
        host.innerHTML = PLAYER_FISH.map((fish, number) => `<button class="fish-card" type="button" data-fish="${number}" aria-label="选择${fish.name}，${fish.perk}"><img src="${fish.sprite}" alt="" draggable="false"><span>${fish.name}</span></button>`).join("");
        host.addEventListener("click", (event) => {
          const button = event.target.closest("button[data-fish]");
          if (!button || button.disabled || (lanRoom && lanRoom.player !== seat)) return;
          const next = Number(button.dataset.fish);
          if (lanRoom) sendLan({ type: "fish", index: next });
          else { selectedFish[seat] = next; renderFishOptions(); }
          cue("select");
        });
      }
      [...host.children].forEach((button, number) => {
        const selected = number === index;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-pressed", String(selected));
        button.disabled = Boolean(lanRoom && lanRoom.player !== seat);
      });
      const fish = PLAYER_FISH[index];
      const section = host.closest(".fish-select");
      section.hidden = seat !== editingSeat;
      section.querySelector(".select-title h3").textContent = fish.name;
      section.querySelector(".select-title p").textContent = fish.perk;
      $(`p${seat + 1}Name`).textContent = fish.name;
    });
    const selected = PLAYER_FISH[selectedFish[editingSeat]];
    const gear = ReefGear.get(selectedGear[editingSeat]);
    $("gearLabel").textContent = playType === "solo" ? "随身装备" : `P${editingSeat + 1} 随身装备`;
    $("gearSelect").value = gear.id;
    $("gearDescription").textContent = gear.description;
    const lead = $("heroFish1");
    if (lead.getAttribute("src") !== selected.sprite) {
      lead.src = selected.sprite;
      lead.classList.remove("arriving");
      void lead.offsetWidth;
      lead.classList.add("arriving");
    }
    $("heroFish2").src = PLAYER_FISH[selectedFish[1 - editingSeat]].sprite;
    $("plateName").textContent = selected.name;
    $("plateNumber").textContent = String(selectedFish[editingSeat] + 1).padStart(2, "0");
    for (const button of $("seatTabs").children) {
      const seat = Number(button.dataset.seatTab);
      button.setAttribute("aria-pressed", String(seat === editingSeat));
      button.disabled = Boolean(lanRoom && lanRoom.player !== seat);
    }
  }

  function toggleStats(open) {
    $("evolutionPanel").hidden = !open;
    $("statsBtn").setAttribute("aria-expanded", String(open));
  }

  function refreshSetup() {
    const guest = lanRoom?.player === 1;
    const solo = playType === "solo";
    const internet = playType === "internet";
    const lanSelected = playType === "lan" || internet;
    for (const type of ["solo", "local", "lan", "internet"]) {
      const tab = $(`${type}Tab`);
      tab.classList.toggle("active", type === playType);
      tab.setAttribute("aria-pressed", String(type === playType));
      tab.disabled = lanBusy;
    }
    document.querySelectorAll("[data-duo]").forEach((element) => { element.hidden = solo; });
    if (solo || lanSelected) editingSeat = lanRoom?.player ?? 0;
    renderFishOptions();
    for (const label of ["p1HudLabel", "p1StatsLabel", "p1SetupLabel"]) $(label).textContent = playerLabel(0);
    $("p1ResultLabel").textContent = solo ? "总分" : "P1 总分";
    $("lanSetup").hidden = !lanSelected;
    $("lanJoin").hidden = Boolean(lanRoom);
    $("lanRoom").hidden = !lanRoom;
    $("createRoomBtn").hidden = internet && !offlinePage && !loopbackPage;
    $("createRoomBtn").disabled = !pendingInternetRoom && (lanBusy || launchingHost || !assetsReady);
    $("createRoomBtn").textContent = pendingInternetRoom ? "取消创建" : offlinePage ? "启动并创建房间" : "创建房间";
    const showJoin = !internet || (!offlinePage && !loopbackPage);
    $("joinRoomBtn").hidden = !showJoin;
    $("roomCode").hidden = !showJoin;
    $("joinRoomBtn").disabled = lanBusy || offlinePage || !assetsReady;
    $("roomCode").disabled = offlinePage;
    $("lanLauncherHelp").hidden = !offlinePage;
    $("roomBadge").textContent = lanRoom ? `${lanRoom.code} · P${lanRoom.player + 1}` : "";
    $("copyInviteBtn").hidden = !lanRoom || guest;
    const address = roomInvite();
    $("copyInviteBtn").disabled = !address;
    $("lanAddress").hidden = !address || guest;
    $("lanAddress").textContent = address ? `朋友打开 ${address}` : "";
    $("startBtn").disabled = !assetsReady || (lanSelected && (!lanRoom?.ready || guest || lanRoom.phase !== "lobby"));
    $("startBtn").firstElementChild.textContent = guest ? "等待房主开始" : assetLoadFailed ? "鱼图未载入，请完整解压后刷新" : !assetsReady ? "加载鱼群…" : lanSelected && !lanRoom ? "请先创建或加入房间" : lanSelected && !lanRoom.ready ? "等待朋友加入" : "开始游戏";
    $("modeDescription").textContent = MODE_INFO[mode].description;
    $("modeTitle").textContent = MODE_INFO[mode].name;
    for (const [selector, value] of [["#modeSelect button", mode], ["#relationSelect button", relation]]) {
      document.querySelectorAll(selector).forEach((button) => {
        const selected = (button.dataset.mode || button.dataset.relation) === value;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-pressed", String(selected));
        button.disabled = guest;
      });
    }
  }

  function roomInvite() {
    if (!lanRoom || lanRoom.player !== 0) return "";
    const internet = playType === "internet";
    const base = internet ? lanRoom.inviteBase : lanAddress;
    if (!base) return "";
    const url = new URL("/", base);
    url.searchParams.set("room", lanRoom.code);
    if (internet) url.searchParams.set("network", "internet");
    return url.href;
  }

  function switchToLan(type = "lan") {
    if (lanRoom && type !== playType) disconnectLan();
    playType = type;
    $("lanStatus").textContent = type === "internet"
      ? (offlinePage || loopbackPage ? "创建房间后，把邀请链接发给朋友。" : "打开房主发来的邀请链接即可加入。")
      : offlinePage
      ? "开房时按提示允许浏览器打开启动器。加入朋友的房间请直接打开邀请链接。"
      : "创建房间，或输入朋友给你的房间码。";
    refreshSetup();
    if (type === "internet" || offlinePage || lanAddress) return;
    ReefLAN.info().then(({ addresses }) => {
      lanAddress = loopbackPage ? addresses[0] || location.origin : location.origin;
      refreshSetup();
    }).catch(() => { if (!lanRoom && playType === "lan") $("lanStatus").textContent = "暂时无法访问联机服务，请重新打开房主的邀请链接。"; });
  }

  function createRoomFromPage() {
    if (pendingInternetRoom) {
      pendingInternetRoom.abort();
      return;
    }
    if (!offlinePage) {
      joinLan("create");
      return;
    }
    if (launchingHost) return;
    const settings = new URLSearchParams({ mode, relation, fish: String(selectedFish[0]), gear: selectedGear[0] });
    if (playType === "internet") settings.set("network", "internet");
    launchingHost = true;
    $("lanStatus").textContent = "请在浏览器提示中允许打开启动器。房间会在新页面出现。";
    refreshSetup();
    location.href = `deepbluecoop://launch/?${settings}`;
    setTimeout(() => { launchingHost = false; refreshSetup(); }, 2300);
  }

  async function joinLan(type) {
    if (lanRoom || lanBusy || offlinePage) return;
    const code = $("roomCode").value.trim().toUpperCase();
    if (type === "join" && !/^[A-F0-9]{6}$/.test(code)) {
      $("lanStatus").textContent = "请输入 6 位房间码。";
      return;
    }
    const internet = playType === "internet";
    let progress, deadline;
    lanBusy = true;
    try {
      if (internet && type === "create") {
        pendingInternetRoom = new AbortController();
        const start = Date.now();
        const updateWait = () => {
          const seconds = Math.min(internetWaitSeconds, Math.floor((Date.now() - start) / 1000));
          $("lanStatus").textContent = `正在申请公网邀请链接，已等待 ${seconds} 秒（最多 ${internetWaitSeconds} 秒）。`;
        };
        updateWait();
        progress = setInterval(updateWait, 1000);
        deadline = setTimeout(() => pendingInternetRoom.abort(new DOMException("等待超时", "TimeoutError")), internetWaitSeconds * 1000);
      } else {
        $("lanStatus").textContent = "正在连接…";
      }
      refreshSetup();
      GameAudio.unlock();
      const connection = await ReefLAN.open({ type, internet, code, mode, relation, fish: selectedFish[0], gear: selectedGear[editingSeat] }, receiveLan, () => disconnectLan("连接已断开，请重新加入。"), pendingInternetRoom?.signal);
      lanRoom = connection;
      soundEvents = [];
      heardSerial = 0;
      soundSerial = 0;
      document.body.classList.add(connection.player === 0 ? "lan-host" : "lan-guest");
      resize();
      renderFishOptions();
    } catch (error) {
      if (pendingInternetRoom?.signal.aborted) {
        $("lanStatus").textContent = pendingInternetRoom.signal.reason?.name === "TimeoutError"
          ? "连接穿透服务超时，请检查房主电脑的网络后重新创建房间。"
          : "已取消创建房间。";
      } else {
        $("lanStatus").textContent = error instanceof TypeError ? "无法连接房主服务，请检查服务是否正在运行后重试。" : error.message;
      }
    } finally {
      clearInterval(progress);
      clearTimeout(deadline);
      pendingInternetRoom = null;
      lanBusy = false;
      refreshSetup();
    }
  }

  function disconnectLan(message = "已离开房间。") {
    lanRoom?.close();
    lanRoom = null;
    snapshotPending = false;
    inputPending = false;
    guestFrames.length = 0;
    receivedPacket = null;
    remoteInput = 0;
    document.body.classList.remove("lan-host", "lan-guest");
    returnToMenu();
    resize();
    renderFishOptions();
    $("lanStatus").textContent = message;
  }

  function sendLan(command, ordered = true) {
    return lanRoom?.send(command, ordered).catch((error) => {
      if (state === "menu" && ordered) $("lanStatus").textContent = error instanceof TypeError ? "连接不稳定，请重试。" : error.message;
    });
  }

  function receiveLan(message) {
    if (!lanRoom) return;
    switch (message.type) {
      case "room": {
        const changedFish = selectedFish.some((index, player) => index !== message.fish[player]);
        lanRoom.ready = message.ready;
        lanRoom.phase = message.phase;
        mode = message.mode;
        relation = message.relation;
        selectedFish = message.fish;
        selectedGear = message.gear || ["bare", "bare"];
        $("lanStatus").textContent = message.ready ? (lanRoom.player === 0 ? "两位玩家已就位。" : "已加入，等待房主开始。") : "等待朋友加入…";
        if (message.phase === "lobby" && state !== "menu") {
          guestFrames.length = 0;
          receivedPacket = null;
          returnToMenu();
        }
        if (changedFish) renderFishOptions();
        refreshSetup();
        if (!message.ready && state === "playing" && lanRoom.player === 0) setPaused(true);
        break;
      }
      case "start":
        if (lanRoom.player === 0) resetGame();
        break;
      case "input":
        if (lanRoom.player !== 0 || message.run !== runId) break;
        remoteInput = state === "playing" ? message.mask : 0;
        remoteAxis = state === "playing" ? message.axis : null;
        remoteInputAt = performance.now();
        if (message.dash !== remoteDash) {
          remoteDash = message.dash;
          if (message.dash !== 0) dash(players[1]);
        }
        break;
      case "snapshot":
        if (lanRoom.player === 1 && lanRoom.phase === "playing") receiveSnapshot(message.packet);
        break;
      case "upgrade":
        chooseUpgrade(message.id, message.serial, 1);
        break;
      case "pause":
        if (lanRoom.ready) setPaused(message.paused);
        break;
      case "closed":
        disconnectLan("房主关闭了房间。");
        break;
      case "guest-left":
        guestFrames.length = 0;
        receivedPacket = null;
        returnToMenu();
        $("lanStatus").textContent = "朋友已离开，房间仍可加入。";
        break;
    }
  }

  function clearMovement() {
    input?.clear();
    remoteInput = 0;
    remoteAxis = null;
  }

  function movementVector(player) {
    if (lanRoom?.player === 0 && player.id === 1) {
      if (performance.now() - remoteInputAt >= 400) return { x: 0, y: 0 };
      return remoteAxis ? { x: remoteAxis[0], y: remoteAxis[1] } : input.fromMask(remoteInput);
    }
    return input.vector(player.id, playType !== "local");
  }

  function bindInput() {
    input = ReefControls.create({
      canvas,
      running: () => state === "playing" && $("helpOverlay").hidden,
      active: (seat) => state === "playing" && $("helpOverlay").hidden && Boolean(players[seat] && !players[seat].out) && (!lanRoom || lanRoom.player === seat),
      localSeat: () => lanRoom?.player ?? 0,
      target: (seat, clientX, clientY) => {
        const bounds = canvas.getBoundingClientRect();
        const player = players[seat];
        if (!player || !bounds.width || !bounds.height) return null;
        const view = cameraView();
        return { x: clientX - bounds.left - (player.x - view.left) * view.scale * bounds.width / canvas.width, y: clientY - bounds.top - (player.y - view.top) * view.scale * bounds.height / canvas.height };
      },
      onDash: (seat) => triggerDash(seat),
      onChange: () => { if (lanRoom?.player === 1) nextLanTick = 0; },
    });
  }

  function triggerDash(seat) {
    if (state !== "playing") return;
    if (lanRoom?.player === 1) {
      localDash++;
      nextLanTick = 0;
    } else dash(players[playType === "local" ? seat : 0]);
  }

  function sendSnapshot() {
    if (snapshotPending) return;
    const room = lanRoom;
    // The guest renders fish and effects. Their simulation stays on the host.
    const visibleFish = enemies.map(({ id, tier, size, color, x, y, vx }) => ({
      id, tier, size, color, x: Math.round(x * 4) / 4, y: Math.round(y * 4) / 4, vx: Math.sign(vx),
    }));
    const visibleParticles = particles.slice(-100).map(({ x, y, life, max, r, color }) => ({
      x: Math.round(x), y: Math.round(y), life: Math.round(life * 100) / 100, max, r: Math.round(r * 10) / 10, color,
    }));
    const packet = {
      run: runId, state, elapsed, zoneIndex, maxCombo, screenFlash, players, enemies: visibleFish, items,
      particles: visibleParticles, floaters: floaters.slice(-24), activeEvent,
      upgrade: currentUpgradePlayer ? [currentUpgradePlayer.id, upgradeChoices, upgradeSerial] : null,
      event: $("eventText").textContent, toast: toastTimer > 0 ? $("toast").textContent : "", sounds: soundEvents,
    };
    snapshotPending = true;
    sendLan({ type: "snapshot", packet }, false).finally(() => { if (lanRoom === room) snapshotPending = false; });
  }

  function sendGuestInput() {
    if (inputPending) return;
    const room = lanRoom;
    inputPending = true;
    const direction = movementVector(players[1]);
    const axis = [direction.x, direction.y].map((value) => Math.trunc(value * 1000) / 1000);
    const mask = Number(axis[0] < 0) | (Number(axis[0] > 0) << 1) | (Number(axis[1] < 0) << 2) | (Number(axis[1] > 0) << 3);
    sendLan({ type: "input", run: receivedPacket.run, mask, axis, dash: localDash, seq: ++inputSeq }, false)
      .finally(() => { if (lanRoom === room) inputPending = false; });
  }

  function receiveSnapshot(packet) {
    const newRun = !receivedPacket || receivedPacket.run !== packet.run;
    const oldState = state;
    const previousUpgrade = receivedPacket?.upgrade?.[2];
    if (newRun) {
      localDash = 0;
      clearMovement();
      $("controlHint").textContent = diveHint();
      $("controlHint").classList.remove("faded");
      $("menu").hidden = true;
      document.body.classList.replace("menu-open", "in-game");
      toggleStats(false);
    }
    const now = performance.now();
    const reset = newRun || oldState !== packet.state || zoneIndex !== packet.zoneIndex;
    if (!reset && packet.elapsed < receivedPacket.elapsed) return;
    bufferGuestFrame(packet, now, reset);
    receivedPacket = packet;
    receivedAt = now;
    state = packet.state;
    elapsed = packet.elapsed;
    maxCombo = packet.maxCombo;
    screenFlash = packet.screenFlash;
    activeEvent = packet.activeEvent;
    players = packet.players;
    enemies = packet.enemies;
    items = packet.items;
    particles = packet.particles;
    floaters = packet.floaters;
    if (zoneIndex !== packet.zoneIndex) enterZone(packet.zoneIndex);
    $("eventText").textContent = packet.event;
    $("toast").textContent = packet.toast;
    $("toast").classList.toggle("show", Boolean(packet.toast));
    $("controlHint").classList.toggle("faded", elapsed > 9);
    for (const [serial, name, pan, detail] of packet.sounds) {
      if (serial <= heardSerial) continue;
      heardSerial = serial;
      GameAudio.play(name, pan, detail);
    }
    if (oldState !== state && state !== "playing") clearMovement();
    $("pauseOverlay").hidden = state !== "paused";
    $("pauseMenuBtn").hidden = true;
    $("upgradeOverlay").hidden = state !== "upgrade";
    $("resultOverlay").hidden = state !== "result";
    if (newRun || oldState !== state) {
      toggleStats(false);
      if (state === "playing") { $("helpOverlay").hidden = true; canvas.focus({ preventScroll: true }); }
      if (state === "paused" && $("helpOverlay").hidden) $("resumeBtn").focus();
    }
    if (state === "upgrade" && packet.upgrade && (newRun || previousUpgrade !== packet.upgrade[2])) renderUpgrade(...packet.upgrade);
    if (state === "result" && (newRun || oldState !== "result")) renderResult();
    updateHUD();
  }

  function bufferGuestFrame(packet, now, reset) {
    const stamp = packet.elapsed * 1000;
    if (reset || packet.state !== "playing") {
      guestFrames.length = 0;
      guestClock = stamp;
      guestDrawAt = now;
      guestInterval = 50;
      guestJitter = 0;
    }
    if (packet.state !== "playing") return;
    const previous = guestFrames.at(-1);
    if (previous && stamp <= previous.stamp) return;
    if (previous) {
      const gap = now - receivedAt;
      guestInterval += .2 * (clamp(stamp - previous.stamp, 16, 300) - guestInterval);
      guestJitter += .2 * (Math.min(250, Math.abs(gap - (stamp - previous.stamp))) - guestJitter);
    }
    // Keep authoritative packet objects untouched; reuse the display copies until the next segment.
    const frame = { stamp, packet, tracks: [] };
    for (const key of ["players", "enemies", "items"]) {
      const byId = new Map(previous?.packet[key].map(object => [object.id, object]));
      frame[key] = packet[key].map(object => {
        const last = byId.get(object.id);
        const dx = last ? object.x - last.x : 0;
        const dy = last ? object.y - last.y : 0;
        if (!last || object.lives !== last.lives || Math.abs(dx) > W * .24 || Math.abs(dy) > H * .25) return object;
        const view = { ...object };
        frame.tracks.push({ view, x: last.x, y: last.y, dx, dy });
        return view;
      });
    }
    guestFrames.push(frame);
    if (guestFrames.length > 12) guestFrames.shift();
  }

  function drawGuest(time, now) {
    if (guestFrames.length < 2 || state !== "playing") { guestDrawAt = now; draw(time); return; }
    const latest = guestFrames.at(-1);
    const delay = clamp(guestInterval + 1.5 * guestJitter, 35, 250);
    const prediction = Math.min(75, guestInterval);
    // Slew the playback clock instead of restarting the interpolation on each arrival.
    const target = latest.stamp + Math.max(0, now - receivedAt) - delay;
    const speed = clamp(1 + (target - guestClock) / 240, .65, 1.4);
    const dt = clamp(now - guestDrawAt, 0, 100);
    guestDrawAt = now;
    guestClock = clamp(guestClock + dt * speed, guestFrames[0].stamp, latest.stamp + prediction);
    while (guestFrames.length > 2 && guestFrames[1].stamp <= guestClock) guestFrames.shift();
    const [before, frame] = guestFrames;
    const blend = (guestClock - before.stamp) / (frame.stamp - before.stamp);
    for (const track of frame.tracks) {
      track.view.x = track.x + track.dx * blend;
      track.view.y = track.y + track.dy * blend;
    }
    players = frame.players;
    enemies = frame.enemies;
    items = frame.items;
    try { draw(time); } finally {
      players = receivedPacket.players;
      enemies = receivedPacket.enemies;
      items = receivedPacket.items;
    }
  }

  function startSelectedGame() {
    if ($("startBtn").disabled || state !== "menu") return;
    GameAudio.unlock();
    if (lanRoom) sendLan({ type: "start" });
    else resetGame();
  }

  function requestPause(paused) {
    if (paused ? state !== "playing" : state !== "paused") return;
    if (lanRoom?.player === 1) sendLan({ type: "pause", paused });
    else if (paused || !lanRoom || lanRoom.ready) setPaused(paused);
  }

  function diveHint() {
    const legend = "＋ 可吃　− 互不伤害　! 危险";
    if (matchMedia("(pointer: coarse)").matches) return playType === "local" ? legend : `左侧拖动 · 右侧冲刺　｜　${legend}`;
    if (playType === "local") return `${legend}　·　P1 方向键 / 空格　P2 WASD / Shift`;
    return `${lanRoom ? `你是 P${lanRoom.player + 1}　·　` : ""}${legend}　·　方向键或按住鼠标游动，空格冲刺`;
  }

  function closeHelp() {
    $("helpOverlay").hidden = true;
    if (helpOpener?.isConnected && helpOpener.getClientRects().length) helpOpener.focus({ preventScroll: true });
    helpOpener = null;
  }

  function bindUI() {
    const gearSelect = $("gearSelect");
    for (const gear of ReefGear.items) gearSelect.add(new Option(gear.name, gear.id));
    gearSelect.addEventListener("change", () => {
      if (lanRoom) sendLan({ type: "gear", gear: gearSelect.value });
      else { selectedGear[editingSeat] = gearSelect.value; renderFishOptions(); }
      cue("equip");
    });
    $("seatTabs").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-seat-tab]");
      if (!button || button.disabled) return;
      editingSeat = Number(button.dataset.seatTab);
      renderFishOptions();
    });
    $("modeSelect").querySelectorAll("button").forEach((btn) => btn.addEventListener("click", () => {
      if (lanRoom) sendLan({ type: "config", mode: btn.dataset.mode });
      else { mode = btn.dataset.mode; refreshSetup(); }
      cue("select");
    }));
    $("relationSelect").querySelectorAll("button").forEach((btn) => btn.addEventListener("click", () => {
      if (lanRoom) sendLan({ type: "config", relation: btn.dataset.relation });
      else { relation = btn.dataset.relation; refreshSetup(); }
      cue("select");
    }));
    for (const type of ["solo", "local"]) {
      $(`${type}Tab`).addEventListener("click", () => {
        playType = type;
        editingSeat = 0;
        if (lanRoom) disconnectLan();
        else refreshSetup();
      });
    }
    $("lanTab").addEventListener("click", () => { if (playType !== "lan") switchToLan(); });
    $("internetTab").addEventListener("click", () => {
      if (playType === "internet") return;
      switchToLan("internet");
      if (offlinePage || loopbackPage) createRoomFromPage();
    });
    $("createRoomBtn").addEventListener("click", createRoomFromPage);
    $("joinRoomBtn").addEventListener("click", () => joinLan("join"));
    $("roomCode").addEventListener("keydown", (event) => { if (event.key === "Enter") joinLan("join"); });
    $("leaveRoomBtn").addEventListener("click", () => disconnectLan());
    $("copyInviteBtn").addEventListener("click", async () => {
      const address = roomInvite();
      if (!address) return;
      try {
        if (navigator.clipboard) await navigator.clipboard.writeText(address);
        else {
          const field = document.createElement("textarea");
          field.value = address;
          document.body.append(field);
          field.select();
          const copied = document.execCommand("copy");
          field.remove();
          if (!copied) throw new Error();
        }
        $("lanStatus").textContent = "邀请链接已复制。";
      } catch { $("lanStatus").textContent = address; }
    });
    $("startBtn").addEventListener("click", startSelectedGame);
    $("pauseBtn").addEventListener("click", () => requestPause(state === "playing"));
    $("statsBtn").addEventListener("click", () => toggleStats($("evolutionPanel").hidden));
    $("resumeBtn").addEventListener("click", () => requestPause(false));
    $("pauseMenuBtn").addEventListener("click", endGame);
    $("restartBtn").addEventListener("click", () => { if (!lanRoom || lanRoom.ready) resetGame(); });
    $("continueBtn").addEventListener("click", () => {
      if (lanRoom && !lanRoom.ready) return;
      $("resultOverlay").hidden = true;
      state = "playing";
      toggleStats(false);
      canvas.focus({ preventScroll: true });
      players.forEach((p) => { p.invuln = Math.max(p.invuln, 2); });
      showToast("继续本局");
      lastTime = performance.now();
    });
    $("resultMenuBtn").addEventListener("click", () => {
      if (lanRoom?.player === 1) disconnectLan();
      else if (lanRoom) sendLan({ type: "lobby" });
      else returnToMenu();
    });
    $("fullscreenBtn").addEventListener("click", toggleFullscreen);
    const syncSound = () => {
      $("soundBtn").setAttribute("aria-pressed", String(GameAudio.enabled));
      $("soundBtn").textContent = GameAudio.enabled ? "音效：开" : "音效：关";
    };
    syncSound();
    $("soundBtn").addEventListener("click", () => { GameAudio.setEnabled(!GameAudio.enabled); syncSound(); cue("select"); });
    const openHelp = (event) => {
      helpOpener = event.currentTarget;
      if (state === "playing") requestPause(true);
      $("helpOverlay").hidden = false;
      $("closeHelpBtn").focus();
    };
    $("menuHelpBtn").addEventListener("click", openHelp);
    $("pauseHelpBtn").addEventListener("click", openHelp);
    $("closeHelpBtn").addEventListener("click", closeHelp);
  }

  function bindKeys() {
    window.addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Tab") {
        const dialog = document.querySelector("#helpOverlay:not([hidden]) [role=dialog]") || document.querySelector(".modal-overlay:not([hidden]) [role=dialog]");
        if (dialog) {
          const buttons = [...dialog.querySelectorAll("button:not(:disabled)")].filter((button) => button.getClientRects().length);
          const first = buttons[0], last = buttons.at(-1);
          if (!buttons.length) e.preventDefault();
          else if (!dialog.contains(document.activeElement) || (e.shiftKey && document.activeElement === first) || (!e.shiftKey && document.activeElement === last)) {
            e.preventDefault(); (e.shiftKey ? last : first).focus();
          }
        }
      }
      if (e.code === "Enter" && state === "menu" && e.target === document.body && $("helpOverlay").hidden) startSelectedGame();
      if (!e.repeat && e.code === "Escape") {
        if (!$("helpOverlay").hidden) closeHelp();
        else if (state === "paused" && !$("evolutionPanel").hidden) { toggleStats(false); $("statsBtn").focus(); }
        else if (state === "playing" || state === "paused") requestPause(state === "playing");
      }
      if (!e.repeat && e.code === "KeyF") toggleFullscreen();
    });
    window.addEventListener("blur", () => { clearMovement(); if (!lanRoom && state === "playing") setPaused(true); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) { clearMovement(); if (lanRoom?.player !== 1 && state === "playing") setPaused(true); } });
    window.addEventListener("pagehide", () => { pendingInternetRoom?.abort(); lanRoom?.close(); });
    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas.parentElement);
    else window.addEventListener("resize", resize);
    matchMedia("(orientation: portrait)").addEventListener("change", clearMovement);
    document.addEventListener("fullscreenchange", () => {
      $("fullscreenBtn").textContent = document.fullscreenElement ? "退出全屏" : "全屏";
      resize();
    });
  }

  function frame(now) {
    const dt = Math.min(.034, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    if (state === "playing" && lanRoom?.player !== 1) update(dt);
    if (lanRoom?.phase === "playing" && now >= nextLanTick) {
      nextLanTick = now + 45;
      if (lanRoom.player === 0 && state !== "menu" && lanRoom.ready) sendSnapshot();
      if (lanRoom.player === 1 && receivedPacket && state === "playing") sendGuestInput();
    }
    if (state !== "menu") {
      if (lanRoom?.player === 1) drawGuest(now / 1000, now);
      else draw(now / 1000);
    }
    requestAnimationFrame(frame);
  }

  bindUI();
  bindKeys();
  bindInput();
  resize();
  refreshSetup();
  const query = new URLSearchParams(location.search);
  const invite = query.get("room");
  const internetLink = query.get("network") === "internet";
  if (invite && /^[A-F0-9]{6}$/i.test(invite)) {
    $("roomCode").value = invite.toUpperCase();
    switchToLan(internetLink ? "internet" : "lan");
    if (internetLink) joinLan("join");
  }
  if (!invite && loopbackPage && query.get("host") === "1") {
    const launchMode = query.get("mode");
    const launchRelation = query.get("relation");
    const launchFish = query.get("fish");
    if (ReefGear.valid(query.get("gear"))) selectedGear[0] = query.get("gear");
    if (Object.hasOwn(MODE_INFO, launchMode)) mode = launchMode;
    if (launchRelation === "coop" || launchRelation === "versus") relation = launchRelation;
    if (/^\d$/.test(launchFish) && Number(launchFish) < PLAYER_FISH.length) selectedFish[0] = Number(launchFish);
    renderFishOptions();
    switchToLan(internetLink ? "internet" : "lan");
    for (const key of ["host", "mode", "relation", "fish", "gear", "network"]) query.delete(key);
    history.replaceState(null, "", `${location.pathname}${query.size ? `?${query}` : ""}`);
    joinLan("create");
  }
  loadAssets().catch(() => {
    assetLoadFailed = true;
    refreshSetup();
  });
  if (query.has("test")) {
    window.__deepBlueTest = {
      gainXP: (id, amount) => { if (players[id]) { gainXP(players[id], amount); processUpgradeQueue(); } },
      startEvent: () => startEvent(),
      collectPearl: (id) => { if (mode === "salvage" && players[id]) { spawnItem("pearl", players[id].x, players[id].y); updateItems(0); update(0); } },
      setReserve: (id, seconds) => { if (mode === "famine" && players[id]) players[id].reserve = seconds; },
      nextMutation: () => { mutationTimer = 0; },
      pickMutation: (id) => { const item = items.find((candidate) => candidate.type === "mutation"); if (item && players[id]) { item.life = 0; applyItem(players[id], item); } },
      finishTimer: () => { if (mode === "timed") elapsed = MODE_INFO.timed.duration; },
      setElapsed: (seconds) => { elapsed = seconds; },
      getArena: () => ({ zoneIndex, width: W, height: H, zoom: zones[zoneIndex].zoom }),
      hurt: (id) => { if (players[id]) { players[id].invuln = 0; players[id].dashTime = 0; hurtPlayer(players[id], "受伤"); } },
      encounter: (id, tier) => {
        const player = players[id];
        const species = ENEMY_FISH[tier - 1];
        if (!player || !species || state !== "playing") return;
        player.invuln = player.dashTime = 0;
        enemies = [{ id: nextEntityId++, ...species, tier, x: player.x, y: player.y, baseY: player.y, vx: 0, phase: 0, amp: 0 }];
        updateEnemies(0);
        updateHUD();
      },
      sampleFish: () => enemies.map(({ id, tier, size, x, y, vx, baseY, amp }) => ({ id, tier, size, x, y, vx, baseY, amp, relations: players.map((player) => feedingRelation(player, { tier })) })),
      getState: () => ({ state, mode, relation, elapsed, runId: receivedPacket?.run ?? runId, activeEvent: activeEvent?.name, mutationTimer, players: players.map((p) => ({ level: p.level, score: p.score, size: playerSize(p), huntLevel: huntingLevel(p), eaten: p.eaten, lives: p.lives, xp: p.xp, x: p.x, y: p.y, out: p.out, fishIndex: p.fishIndex, dashCd: p.dashCd, dashTime: p.dashTime })), items: items.map((item) => item.type), enemyTiers: [...new Set(enemies.map((e) => e.tier))].sort((left, right) => left - right) }),
    };
  }
  requestAnimationFrame(frame);
})();
