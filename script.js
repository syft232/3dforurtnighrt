// ============================================================
// 2D FORTNITE — game.js
// Right-hand gun · 4 AI difficulties · Instant B-to-build
// ============================================================

const canvas = document.getElementById('gameCanvas');
const ctx    = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;

// ---- Constants ----
const TILE    = 100;   // 1000/100=10 tiles wide, 500/100=5 tiles tall
const WALL_W  = TILE;  // exactly one tile wide so adjacent walls touch
const WALL_H  = 10;
const WALL_HP = 160;
const HAND_R  = 32;

const WEAPONS = {
  shotgun: {
    id: 'shotgun', name: 'SHOTGUN', slot: 1,
    dmg: 90, minDmg: 10, falloffEnd: 180,
    rate: 900, reload: 2200, mag: 6, spread: 0.0, range: 220,
    color: '#e07030', tracerColor: '#ff4400',
    barrelLen: 32, barrelH: 7,
  },
};

// ---- Difficulty configs ----
const DIFFICULTIES = {
  easy:   { label: 'EASY',   color: '#4fd46a', speed: 0.8,  aimNoise: 0.44, rateMulti: 3.2,  aggroDist: 220, buildThreshold: 0.0, coinReward: 10  },
  medium: { label: 'MEDIUM', color: '#ffd93d', speed: 1.3,  aimNoise: 0.14, rateMulti: 1.5,  aggroDist: 360, buildThreshold: 0.5, coinReward: 25  },
  hard:   { label: 'HARD',   color: '#ff6b6b', speed: 1.8,  aimNoise: 0.04, rateMulti: 1.05, aggroDist: 560, buildThreshold: 0.65,coinReward: 50  },
  aimbot: { label: 'AIMBOT', color: '#cc77ff', speed: 2.3,  aimNoise: 0.0,  rateMulti: 0.82, aggroDist: 800, buildThreshold: 0.8, coinReward: 100 },
};
let selectedDiff = 'medium';

// ---- State ----
let state    = 'start';
let gameMode = 'ai'; // 'ai' or 'friend'
let keys     = {};
let mouse    = { wx: W/2, wy: H/2, down: false, prevDown: false };

let player, enemy, tracers, particles, walls, dmgIndicators;
let shotsFired, shotsHit, dmgDealt;
let lastTime = 0;

// ============================================================
// INPUT
// ============================================================
document.addEventListener('keydown', e => {
  keys[e.key] = true;
  keys[e.key.toLowerCase()] = true;
  // Prevent arrow keys scrolling the page
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
  if (state !== 'play') return;
  // P1
  if (e.key.toLowerCase() === 'r') startReload(player);
  if (e.key.toLowerCase() === 'e') placeWall(player, performance.now());
  // P2 build handled in updateP2 via key state
});
document.addEventListener('keyup', e => {
  keys[e.key] = false;
  keys[e.key.toLowerCase()] = false;
});

canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  mouse.wx = e.clientX - r.left;
  mouse.wy = e.clientY - r.top;
});
canvas.addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true;  });
canvas.addEventListener('mouseup',   e => { if (e.button === 0) mouse.down = false; });

// Nav
document.getElementById('toModeBtn')     .addEventListener('click', () => { show('modeScreen');   hide('startScreen');  });
document.getElementById('backToStartBtn').addEventListener('click', () => { show('startScreen');  hide('modeScreen');   });
document.getElementById('to1v1Btn')      .addEventListener('click', () => { show('diffScreen');   hide('modeScreen');   });
document.getElementById('to1v1FriendBtn').addEventListener('click', () => { gameMode = 'friend'; startFriendGame(); });
document.getElementById('backToModeBtn') .addEventListener('click', () => { show('modeScreen');   hide('diffScreen');   });
document.getElementById('outfitShopBtn') .addEventListener('click', () => { show('outfitScreen'); hide('startScreen');  });
document.getElementById('outfitBackBtn') .addEventListener('click', () => { show('startScreen');  hide('outfitScreen'); });
document.getElementById('gunShopBtn')    .addEventListener('click', () => { show('gunScreen');    hide('startScreen');  });
document.getElementById('gunBackBtn')    .addEventListener('click', () => { show('startScreen');  hide('gunScreen');    });
document.getElementById('winBtn')           .addEventListener('click', startGame);
document.getElementById('loseBtn')          .addEventListener('click', startGame);
document.getElementById('winMenuBtn')       .addEventListener('click', () => { hide('winScreen');        show('startScreen'); refreshCoinDisplay(); buildOutfitGrid(); });
document.getElementById('loseMenuBtn')      .addEventListener('click', () => { hide('loseScreen');       show('startScreen'); refreshCoinDisplay(); });
document.getElementById('friendPlayAgainBtn').addEventListener('click', () => { hide('friendWinScreen'); startFriendGame(); });
document.getElementById('friendMenuBtn')    .addEventListener('click', () => { hide('friendWinScreen'); show('startScreen'); });

// Difficulty cards
document.querySelectorAll('.fn-diff-card').forEach(card => {
  card.addEventListener('click', () => { selectedDiff = card.dataset.diff; startGame(); });
});

// ---- Coin system (in-memory only, resets on refresh) ----
window.coins          = 0;
window.ownedOutfits   = ['#ffd93d'];
window.selectedOutfit = '#ffd93d';

function addCoins(amount) {
  window.coins += amount;
  refreshCoinDisplay();
}

function refreshCoinDisplay() {
  const el = document.getElementById('coinCount');
  if (el) el.textContent = window.coins;
}

function addCoins(amount) {
  window.coins += amount;
  
  refreshCoinDisplay();
}

function refreshCoinDisplay() {
  const el = document.getElementById('coinCount');
  if (el) el.textContent = window.coins;
}

// ---- Outfit shop ----
const OUTFITS = [
  { name:'Default',  color:'#ffd93d', price: 0    },
  { name:'Sky Blue', color:'#29b6f6', price: 20   },
  { name:'Coral',    color:'#ff6b6b', price: 30   },
  { name:'Lime',     color:'#a5d63a', price: 30   },
  { name:'Purple',   color:'#ce93d8', price: 50   },
  { name:'White',    color:'#f0f0f0', price: 50   },
  { name:'Orange',   color:'#ff9800', price: 75   },
  { name:'Pink',     color:'#f48fb1', price: 75   },
  { name:'Mint',     color:'#80cbc4', price: 100  },
  { name:'Red',      color:'#ef5350', price: 150  },
];
function buildOutfitGrid() {
  const grid = document.getElementById('outfitGrid');
  grid.innerHTML = '';
  OUTFITS.forEach(o => {
    const owned    = window.ownedOutfits.includes(o.color);
    const selected = window.selectedOutfit === o.color;
    const btn      = document.createElement('button');
    btn.className  = 'fn-outfit-btn' + (selected ? ' fn-outfit-active' : '') + (owned ? '' : ' fn-outfit-locked');
    btn.dataset.color = o.color;
    btn.style.borderColor = selected ? o.color : o.color + '44';
    btn.style.boxShadow   = selected ? `0 0 14px ${o.color}66` : '';

    const badge = owned
      ? (selected ? `<div class="fn-outfit-badge owned selected">EQUIPPED</div>` : `<div class="fn-outfit-badge owned">OWNED</div>`)
      : `<div class="fn-outfit-badge price">🪙 ${o.price}</div>`;

    btn.innerHTML = `
      <div class="fn-outfit-swatch" style="background:${o.color}${owned?'':'88'}"></div>
      <div class="fn-outfit-name">${o.name}</div>
      ${badge}`;

    btn.addEventListener('click', () => {
      if (owned) {
        // Equip it
        window.selectedOutfit = o.color;
        
        buildOutfitGrid();
      } else {
        // Try to buy
        if (window.coins >= o.price) {
          addCoins(-o.price);
          window.ownedOutfits.push(o.color);
          window.selectedOutfit = o.color;
          
          buildOutfitGrid();
        } else {
          // Flash the price badge red briefly
          const badge = btn.querySelector('.fn-outfit-badge');
          if (badge) { badge.style.color = '#ff4444'; setTimeout(() => badge.style.color = '', 600); }
        }
      }
    });
    grid.appendChild(btn);
  });
}
buildOutfitGrid();

function show(id) { document.getElementById(id).classList.remove('hidden'); }
function hide(id) { document.getElementById(id).classList.add('hidden'); }

// ============================================================
// TILE-LOCKED WALL PLACEMENT
// Wall runs perpendicular to facing, snapped to tile grid edges
// ============================================================
function getWallPlacement(entity) {
  const snapped = Math.round(entity.angle / (Math.PI/2)) * (Math.PI/2);
  const faceX   = Math.round(Math.cos(snapped));
  const faceY   = Math.round(Math.sin(snapped));

  let cx, cy, wallAngle;
  if (Math.abs(faceX) >= Math.abs(faceY)) {
    // Facing LEFT or RIGHT → vertical wall sits on a vertical grid line
    // cx  = that vertical grid line (exact multiple of TILE)
    cx = faceX > 0
      ? Math.ceil( (entity.x + entity.r + 1) / TILE) * TILE
      : Math.floor((entity.x - entity.r - 1) / TILE) * TILE;
    // cy  = CENTRE of the tile row the entity is currently in
    //       so the wall spans from the grid line above to the one below
    cy        = Math.floor(entity.y / TILE) * TILE + TILE / 2;
    wallAngle = Math.PI / 2;
  } else {
    // Facing UP or DOWN → horizontal wall sits on a horizontal grid line
    cy = faceY > 0
      ? Math.ceil( (entity.y + entity.r + 1) / TILE) * TILE
      : Math.floor((entity.y - entity.r - 1) / TILE) * TILE;
    // cx  = CENTRE of the tile column the entity is currently in
    cx        = Math.floor(entity.x / TILE) * TILE + TILE / 2;
    wallAngle = 0;
  }
  return { cx, cy, angle: wallAngle };
}

function placeWall(entity, ts) {
  if (entity.materials < 10) return;
  const { cx, cy, angle } = getWallPlacement(entity);
  if (cx < 0 || cx > W || cy < 0 || cy > H) return;

  // Don't stack on existing wall
  for (const w of walls) {
    if (Math.abs(w.cx - cx) < 4 && Math.abs(w.cy - cy) < 4) return;
  }

  // Don't place if wall would overlap the entity that placed it (no self-trapping)
  const testWall = { cx, cy, angle, w: WALL_W, h: WALL_H };
  if (circleHitsOBB(entity.x, entity.y, entity.r + 2, testWall)) return;

  walls.push({
    cx, cy, angle,
    w: WALL_W, h: WALL_H,
    hp: WALL_HP, maxHp: WALL_HP,
    color: entity.isPlayer ? '#7a5c14' : '#5a3a8a',
    dying: false,
  });
  entity.materials -= 10;
  entity.lastBuild  = ts;
  spawnParticles(cx, cy, '#d4a853', 6);
}

// ============================================================
// INIT
// ============================================================
function startGame() {
  gameMode = 'ai';
  ['startScreen','modeScreen','diffScreen','winScreen','loseScreen','friendWinScreen'].forEach(id => { const el=document.getElementById(id); if(el) el.classList.add('hidden'); });
  shotsFired = 0; shotsHit = 0; dmgDealt = 0;

  const outfitColor = window.selectedOutfit || '#ffd93d';
  player = makeEntity(TILE * 1.5, TILE * 2.5, outfitColor, true,  50);
  enemy  = makeEntity(TILE * 8.5, TILE * 2.5, '#00b4d8',   false, 50);

  const diff = DIFFICULTIES[selectedDiff] || DIFFICULTIES.medium;
  enemy.speed          = diff.speed;
  enemy.aimNoise       = diff.aimNoise;
  enemy.rateMulti      = diff.rateMulti;
  enemy.aggroDist      = diff.aggroDist;
  enemy.buildThreshold = diff.buildThreshold;

  const tag = document.getElementById('enemyDiffTag');
  if (tag) { tag.textContent = diff.label; tag.style.color = diff.color; }

  tracers = []; particles = []; walls = []; dmgIndicators = [];
  state    = 'play';
  lastTime = performance.now();
  requestAnimationFrame(loop);
}

function startFriendGame() {
  ['startScreen','modeScreen','diffScreen','winScreen','loseScreen','friendWinScreen'].forEach(id => { const el=document.getElementById(id); if(el) el.classList.add('hidden'); });
  shotsFired = 0; shotsHit = 0; dmgDealt = 0;

  const outfitColor = window.selectedOutfit || '#ffd93d';
  player = makeEntity(TILE * 1.5, TILE * 2.5, outfitColor, true, 50);
  enemy  = makeEntity(TILE * 8.5, TILE * 2.5, '#ef5350',   true, 50); // isPlayer=true so no AI runs
  enemy.isPlayer = false; // keep flag false for hit detection, but control manually
  enemy.isP2     = true;

  const tag = document.getElementById('enemyDiffTag');
  if (tag) { tag.textContent = 'P2'; tag.style.color = '#ef5350'; }

  tracers = []; particles = []; walls = []; dmgIndicators = [];
  state    = 'play';
  lastTime = performance.now();
  requestAnimationFrame(loop);
}

function makeEntity(x, y, color, isPlayer, materials) {
  return {
    x, y, r: 20,
    speed: isPlayer ? 1.6 : 1.3,
    hp: 150, maxHp: 150,
    shield: 50, maxShield: 50,
    angle: 0, color, isPlayer, alive: true,
    // Inventory — both weapons always available
    activeWeapon: 'shotgun',
    magAmmo: { shotgun: WEAPONS.shotgun.mag },
    reloading: false, reloadStart: 0, lastShot: 0,
    recoil: 0,  // 0–1, decays each frame, used to kick gun back visually
    materials,
    lastBuild: 0,
    aiState: 'approach', aiTimer: 0, strafeDir: 1,
    aimNoise: 0.14, rateMulti: 1.5, aggroDist: 290, buildThreshold: 0.5,
  };
}

function switchWeapon(entity, id) {
  if (entity.activeWeapon === id) return;
  if (entity.reloading) { entity.reloading = false; } // cancel reload on switch
  entity.activeWeapon = id;
}

function currentWeapon(entity) {
  return WEAPONS[entity.activeWeapon];
}

// ============================================================
// LOOP
// ============================================================
function loop(ts) {
  if (state !== 'play') return;
  const dt = Math.min(ts - lastTime, 50);
  lastTime = ts;
  update(dt, ts);
  draw();
  requestAnimationFrame(loop);
}

function update(dt, ts) {
  if (player.alive) updatePlayer(dt, ts);
  if (enemy.alive) {
    if (gameMode === 'friend') updateP2(dt, ts);
    else                       updateEnemy(dt, ts);
  }
  // Decay recoil
  player.recoil = Math.max(0, player.recoil - dt * 0.008);
  enemy.recoil  = Math.max(0, enemy.recoil  - dt * 0.008);
  updateTracers(dt);
  updateParticles();
  updateDmgIndicators();
  updateHUD();
  checkEnd();
  mouse.prevDown = mouse.down;
}

// ============================================================
// PLAYER
// ============================================================
function updatePlayer(dt, ts) {
  let dx = 0, dy = 0;
  // P1: WASD only — no arrow keys
  if (keys['w']) dy -= 1;
  if (keys['s']) dy += 1;
  if (keys['a']) dx -= 1;
  if (keys['d']) dx += 1;
  if (dx || dy) { const l = Math.hypot(dx, dy); dx /= l; dy /= l; }

  const nx = clamp(player.x + dx * player.speed * (dt/16), player.r, W - player.r);
  const ny = clamp(player.y + dy * player.speed * (dt/16), player.r, H - player.r);
  if (!collidesWithWalls(nx, player.y, player.r)) player.x = nx;
  if (!collidesWithWalls(player.x, ny, player.r)) player.y = ny;

  if (gameMode === 'friend') {
    player.angle = Math.atan2(enemy.y - player.y, enemy.x - player.x);
  } else {
    // Aim from entity center - slight correction for muzzle offset is handled in fireInstant
    player.angle = Math.atan2(mouse.wy - player.y, mouse.wx - player.x);
  }

  const wep = currentWeapon(player);
  if (player.reloading && ts - player.reloadStart >= wep.reload) {
    player.magAmmo[player.activeWeapon] = wep.mag;
    player.reloading = false;
  }

  const shooting = gameMode === 'friend'
    ? (keys[' '] && !player._prevSpace)
    : (mouse.down && !mouse.prevDown);
  player._prevSpace = keys[' '];

  if (!player.reloading && shooting && ts - player.lastShot >= wep.rate) {
    player.magAmmo[player.activeWeapon] > 0 ? fireInstant(player, ts) : startReload(player);
  }
}

// ============================================================
// ENEMY AI
// ============================================================
function updateEnemy(dt, ts) {
  const dx   = player.x - enemy.x;
  const dy   = player.y - enemy.y;
  const dist = Math.hypot(dx, dy);
  const toP  = Math.atan2(dy, dx);

  enemy.aiTimer -= dt;
  if (enemy.aiTimer <= 0) {
    enemy.strafeDir *= -1;
    enemy.aiTimer = 1200 + Math.random() * 800;
  }

  // State lock: once a state is entered, hold it for at least 600ms
  // This is the definitive glitch fix — no transitions mid-movement
  if (!enemy.stateLockUntil) enemy.stateLockUntil = 0;
  const ENGAGE   = WEAPONS.shotgun.range * 0.85;
  const RETREAT  = WEAPONS.shotgun.range * 0.38;
  const now      = performance.now();

  if (now > enemy.stateLockUntil) {
    let next = enemy.aiState;
    if      (dist > ENGAGE + 25)  next = 'approach';
    else if (dist < RETREAT - 15) next = 'retreat';
    else                          next = 'strafe';

    if (next !== enemy.aiState) {
      enemy.aiState      = next;
      enemy.stateLockUntil = now + 600;
    }
  }

  let mx = 0, my = 0;
  if (enemy.aiState === 'approach') {
    mx = Math.cos(toP) * enemy.speed * (dt/16);
    my = Math.sin(toP) * enemy.speed * (dt/16);
  } else if (enemy.aiState === 'retreat') {
    // Back away and strafe
    mx += Math.cos(toP + Math.PI) * enemy.speed * (dt/16);
    my += Math.sin(toP + Math.PI) * enemy.speed * (dt/16);
    mx += Math.cos(toP + Math.PI/2 * enemy.strafeDir) * enemy.speed * 0.5 * (dt/16);
    my += Math.sin(toP + Math.PI/2 * enemy.strafeDir) * enemy.speed * 0.5 * (dt/16);
  } else {
    // strafe sideways while shooting
    mx += Math.cos(toP + Math.PI/2 * enemy.strafeDir) * enemy.speed * (dt/16);
    my += Math.sin(toP + Math.PI/2 * enemy.strafeDir) * enemy.speed * (dt/16);
  }

  const nx = clamp(enemy.x + mx, enemy.r, W - enemy.r);
  const ny = clamp(enemy.y + my, enemy.r, H - enemy.r);
  if (!collidesWithWalls(nx, enemy.y, enemy.r)) enemy.x = nx;
  if (!collidesWithWalls(enemy.x, ny, enemy.r)) enemy.y = ny;

  // Smooth aim tracking — no per-frame random noise (that's what caused the shaking)
  // Noise is applied as a fixed offset that only changes when a shot is fired
  if (!enemy.aimOffset) enemy.aimOffset = 0;
  enemy.angle = toP + enemy.aimOffset;

  const ewep = currentWeapon(enemy);
  if (enemy.reloading && ts - enemy.reloadStart >= ewep.reload) {
    enemy.magAmmo[enemy.activeWeapon] = ewep.mag;
    enemy.reloading = false;
  }

  if (!enemy.reloading && dist <= ENGAGE + 25 &&
      ts - enemy.lastShot >= ewep.rate * enemy.rateMulti) {
    // Pick a new random aim offset right before firing — not every frame
    enemy.aimOffset = (Math.random() - 0.5) * enemy.aimNoise * 2;
    enemy.magAmmo[enemy.activeWeapon] > 0 ? fireInstant(enemy, ts) : startReload(enemy);
  }

  // AI builds when low on HP (difficulty threshold)
  if (enemy.materials >= 10 && ts - enemy.lastBuild > 2500 &&
      (enemy.hp / enemy.maxHp) < enemy.buildThreshold) {
    placeWall(enemy, ts);
  }
}

// ============================================================
// SHOOTING — instant raycast from right-hand muzzle
// ============================================================

// Returns the right-hand muzzle tip in world space
function getMuzzlePos(entity) {
  const cos = Math.cos(entity.angle);
  const sin = Math.sin(entity.angle);
  // Muzzle tip: forward by r+barrel, right by HAND_R
  return {
    x: entity.x + cos * (entity.r + 30) - sin * HAND_R,
    y: entity.y + sin * (entity.r + 30) + cos * HAND_R,
  };
}

// ============================================================
// PLAYER 2 (friend mode) — Arrow keys move, P shoot, O build
// ============================================================
function updateP2(dt, ts) {
  let dx = 0, dy = 0;
  if (keys['ArrowUp'])    dy -= 1;
  if (keys['ArrowDown'])  dy += 1;
  if (keys['ArrowLeft'])  dx -= 1;
  if (keys['ArrowRight']) dx += 1;
  if (dx || dy) { const l = Math.hypot(dx, dy); dx /= l; dy /= l; }

  const nx = clamp(enemy.x + dx * enemy.speed * (dt/16), enemy.r, W - enemy.r);
  const ny = clamp(enemy.y + dy * enemy.speed * (dt/16), enemy.r, H - enemy.r);
  if (!collidesWithWalls(nx, enemy.y, enemy.r)) enemy.x = nx;
  if (!collidesWithWalls(enemy.x, ny, enemy.r)) enemy.y = ny;

  // Auto-aim at P1
  enemy.angle = Math.atan2(player.y - enemy.y, player.x - enemy.x);

  const wep = currentWeapon(enemy);
  if (enemy.reloading && ts - enemy.reloadStart >= wep.reload) {
    enemy.magAmmo[enemy.activeWeapon] = wep.mag;
    enemy.reloading = false;
  }

  // Shoot with O
  const shooting = keys['o'] && !enemy._prevO;
  enemy._prevO = keys['o'];
  if (!enemy.reloading && shooting && ts - enemy.lastShot >= wep.rate) {
    enemy.magAmmo[enemy.activeWeapon] > 0 ? fireInstant(enemy, ts) : startReload(enemy);
  }

  // Build with P
  const building = keys['p'] && !enemy._prevP;
  enemy._prevP = keys['p'];
  if (building) placeWall(enemy, ts);
}

function fireInstant(entity, ts) {
  const wep = currentWeapon(entity);
  const muz = getMuzzlePos(entity);

  // Compute the TRUE aim angle from the muzzle position to the target/mouse
  // This fixes the aiming offset caused by the right-hand gun position
  let aimAngle;
  if (entity.isPlayer && gameMode !== 'friend') {
    // Player in AI mode: aim from muzzle to mouse
    aimAngle = Math.atan2(mouse.wy - muz.y, mouse.wx - muz.x);
  } else {
    // Friend mode or AI: aim from muzzle to opponent center
    const tgt = entity.isPlayer ? enemy : player;
    aimAngle = Math.atan2(tgt.y - muz.y, tgt.x - muz.x);
  }
  const spread = (Math.random() - 0.5) * wep.spread * 2;
  const ang    = aimAngle + spread;
  const rdx    = Math.cos(ang), rdy = Math.sin(ang);

  // Wall penetration fix: check if the path from entity center to muzzle
  // crosses a wall — if so the muzzle is on the wrong side, block the shot
  let ox = muz.x, oy = muz.y;
  const cToMDx = muz.x - entity.x, cToMDy = muz.y - entity.y;
  const cToMLen = Math.hypot(cToMDx, cToMDy);
  if (cToMLen > 0) {
    const cdx = cToMDx / cToMLen, cdy = cToMDy / cToMLen;
    for (const w of walls) {
      if (w.dying) continue;
      const t = rayOBB(entity.x, entity.y, cdx, cdy, w, 0);
      if (t < cToMLen) {
        // Muzzle is behind a wall — fire from just in front of wall instead
        ox = entity.x + cdx * (t - 2);
        oy = entity.y + cdy * (t - 2);
        break;
      }
    }
  }

  let bestT = wep.range, hitType = null, hitWall = null;
  const target = entity.isPlayer ? enemy : player;
  if (target.alive) {
    const t = rayCircle(ox, oy, rdx, rdy, target.x, target.y, target.r);
    if (t < bestT) { bestT = t; hitType = 'entity'; }
  }
  for (const w of walls) {
    if (w.dying) continue;
    const t = rayOBB(ox, oy, rdx, rdy, w, 4);
    if (t < bestT) { bestT = t; hitType = 'wall'; hitWall = w; }
  }

  const hitX = ox + rdx * bestT;
  const hitY = oy + rdy * bestT;

  // Shotgun: distance-based damage falloff, thicker red tracer
  let dmg = wep.dmg;
  if (wep.id === 'shotgun' && hitType === 'entity') {
    const hitDist = Math.hypot(hitX - ox, hitY - oy);
    const t = Math.min(hitDist / wep.falloffEnd, 1);
    dmg = Math.round(wep.dmg + (wep.minDmg - wep.dmg) * t);
  }

  tracers.push({
    x1: ox, y1: oy, x2: hitX, y2: hitY,
    fromPlayer: entity.isPlayer,
    isShotgun: wep.id === 'shotgun',
    life: wep.id === 'shotgun' ? 80 : 120,
    maxLife: wep.id === 'shotgun' ? 80 : 120,
    color: wep.tracerColor,
  });

  if (hitType === 'entity') {
    applyDamage(target, dmg);
    spawnParticles(hitX, hitY, target.color, wep.id === 'shotgun' ? 14 : 8);
    if (entity.isPlayer)  { shotsHit++; dmgDealt += dmg; spawnDmgIndicator(hitX, hitY, dmg, true); }
    if (!entity.isPlayer) { flashDmg(); spawnDmgIndicator(hitX, hitY, dmg, false); }
  } else if (hitType === 'wall' && hitWall) {
    hitWall.hp -= dmg;
    spawnParticles(hitX, hitY, '#d4a853', 5);
    if (hitWall.hp <= 0) hitWall.dying = true;
  }

  entity.magAmmo[entity.activeWeapon]--;
  entity.lastShot = ts;
  entity.recoil   = 1.0;  // kick gun back
  if (entity.isPlayer) { shotsFired++; spawnMuzzle(entity); }
  if (entity.magAmmo[entity.activeWeapon] <= 0) startReload(entity);
}

function startReload(e) {
  const wep = currentWeapon(e);
  if (e.reloading || e.magAmmo[e.activeWeapon] >= wep.mag) return;
  e.reloading   = true;
  e.reloadStart = performance.now();
}

// ---- Raycast helpers ----
function rayCircle(ox, oy, dx, dy, cx, cy, cr) {
  const fx = ox-cx, fy = oy-cy;
  const b  = 2*(fx*dx+fy*dy), c = fx*fx+fy*fy-cr*cr, d = b*b-4*c;
  if (d < 0) return Infinity;
  const t = (-b - Math.sqrt(d)) * 0.5;
  return t > 0 ? t : Infinity;
}
function rayOBB(ox, oy, dx, dy, obb, expand) {
  const cos=Math.cos(-obb.angle), sin=Math.sin(-obb.angle);
  const lox=(ox-obb.cx)*cos-(oy-obb.cy)*sin, loy=(ox-obb.cx)*sin+(oy-obb.cy)*cos;
  const ldx=dx*cos-dy*sin, ldy=dx*sin+dy*cos;
  const ex  = expand || 0;
  const hw=obb.w/2 + ex, hh=obb.h/2 + ex;
  const tx1=(-hw-lox)/(ldx||1e-10), tx2=(hw-lox)/(ldx||1e-10);
  const ty1=(-hh-loy)/(ldy||1e-10), ty2=(hh-loy)/(ldy||1e-10);
  const tmin=Math.max(Math.min(tx1,tx2),Math.min(ty1,ty2));
  const tmax=Math.min(Math.max(tx1,tx2),Math.max(ty1,ty2));
  if (tmax < 0 || tmin > tmax) return Infinity;
  return tmin >= 0 ? tmin : tmax;
}

// Point-inside-OBB test — used to detect if muzzle is inside a wall
function bulletHitsOBB(px, py, obb) {
  const cos = Math.cos(-obb.angle), sin = Math.sin(-obb.angle);
  const lx  = (px - obb.cx)*cos - (py - obb.cy)*sin;
  const ly  = (px - obb.cx)*sin + (py - obb.cy)*cos;
  return Math.abs(lx) < obb.w/2 && Math.abs(ly) < obb.h/2;
}

// Aim endpoint (for laser sight line)
function getAimEndpoint(entity) {
  const wep = currentWeapon(entity);
  const muz = getMuzzlePos(entity);
  const ox = muz.x, oy = muz.y;
  const rdx = Math.cos(entity.angle), rdy = Math.sin(entity.angle);
  let bestT = wep.range;
  for (const w of walls) {
    if (w.dying) continue;
    const t = rayOBB(ox, oy, rdx, rdy, w);
    if (t < bestT) bestT = t;
  }
  const target = entity.isPlayer ? enemy : player;
  if (target.alive) {
    const t = rayCircle(ox, oy, rdx, rdy, target.x, target.y, target.r);
    if (t < bestT) bestT = t;
  }
  return { ox, oy, x: ox + rdx * bestT, y: oy + rdy * bestT };
}

// ============================================================
// COLLISION
// ============================================================
function collidesWithWalls(cx, cy, r) {
  for (const w of walls) {
    if (!w.dying && circleHitsOBB(cx, cy, r, w)) return true;
  }
  return false;
}
function circleHitsOBB(cx, cy, cr, obb) {
  const cos=Math.cos(-obb.angle), sin=Math.sin(-obb.angle);
  const lx=(cx-obb.cx)*cos-(cy-obb.cy)*sin;
  const ly=(cx-obb.cx)*sin+(cy-obb.cy)*cos;
  return Math.abs(lx) < obb.w/2 + cr && Math.abs(ly) < obb.h/2 + cr;
}

// ============================================================
// DAMAGE
// ============================================================
function applyDamage(e, dmg) {
  if (e.shield > 0) { const sd = Math.min(e.shield, dmg); e.shield -= sd; dmg -= sd; }
  e.hp -= dmg;
  if (e.hp <= 0) { e.hp = 0; e.alive = false; }
}

// ============================================================
// TRACERS & PARTICLES
// ============================================================
function updateTracers(dt) {
  tracers.forEach(t => t.life -= dt);
  tracers = tracers.filter(t => t.life > 0);
  walls = walls.filter(w => {
    if (w.dying) { spawnParticles(w.cx, w.cy, '#d4a853', 10); return false; }
    return true;
  });
}
function updateParticles() {
  particles.forEach(p => { p.x+=p.vx; p.y+=p.vy; p.vx*=0.88; p.vy*=0.88; p.life--; });
  particles = particles.filter(p => p.life > 0);
}
function spawnDmgIndicator(x, y, dmg, fromPlayer) {
  dmgIndicators.push({
    x, y,
    vx: (Math.random() - 0.5) * 1.4,
    vy: -3.0 - Math.random() * 1.0,
    text: '-' + Math.round(dmg),
    fromPlayer,
    life: 75,
    maxLife: 75,
  });
}

function updateDmgIndicators() {
  dmgIndicators.forEach(d => {
    d.x    += d.vx;
    d.y    += d.vy;
    d.vy   *= 0.92;  // slow down as it rises
    d.life--;
  });
  dmgIndicators = dmgIndicators.filter(d => d.life > 0);
}

function drawDmgIndicators() {
  dmgIndicators.forEach(d => {
    const alpha = d.life / d.maxLife;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(d.x, d.y);
    ctx.font        = 'bold 26px Nunito, sans-serif';
    ctx.textAlign   = 'center';
    ctx.textBaseline = 'middle';
    // Heavy black outline for readability
    ctx.strokeStyle = 'rgba(0,0,0,0.95)';
    ctx.lineWidth   = 6;
    ctx.strokeText(d.text, 0, 0);
    // Bright red fill
    ctx.fillStyle = d.fromPlayer ? '#ff1a1a' : '#ffffff';
    ctx.fillText(d.text, 0, 0);
    ctx.restore();
  });
  ctx.globalAlpha = 1;
}

function spawnParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, s = 1.5 + Math.random() * 2.5;
    particles.push({ x, y, vx: Math.cos(a)*s, vy: Math.sin(a)*s, color, life: 10 + Math.random()*8|0 });
  }
}
function spawnMuzzle(e) {
  const muz = getMuzzlePos(e);
  for (let i = 0; i < 5; i++) {
    const a = e.angle + (Math.random()-.5)*0.7, s = 2 + Math.random()*3;
    particles.push({ x: muz.x, y: muz.y, vx: Math.cos(a)*s, vy: Math.sin(a)*s, color: '#ffd93d', life: 8 + Math.random()*5|0 });
  }
}
let flashTimer;
function flashDmg() {
  document.getElementById('dmgFlash').style.background = 'rgba(220,30,30,0.35)';
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { document.getElementById('dmgFlash').style.background = 'transparent'; }, 140);
}

// ============================================================
// END CHECK
// ============================================================
function checkEnd() {
  if (!enemy.alive && state === 'play') {
    state = 'over';
    setTimeout(() => {
      if (gameMode === 'friend') {
        document.getElementById('friendWinTitle').textContent = 'PLAYER 1 WINS!';
        show('friendWinScreen');
      } else {
        const acc    = shotsFired > 0 ? Math.round(shotsHit/shotsFired*100) : 0;
        const reward = DIFFICULTIES[selectedDiff]?.coinReward || 10;
        addCoins(reward);
        document.getElementById('winStats').innerHTML =
          `Accuracy &nbsp;<strong>${acc}%</strong><br>Damage Dealt &nbsp;<strong>${Math.floor(dmgDealt)}</strong><br>Walls Built &nbsp;<strong>${(50 - player.materials) / 10 | 0}</strong><br>Coins Earned &nbsp;<strong>🪙 +${reward}</strong>`;
        show('winScreen');
      }
    }, 600);
  }
  if (!player.alive && state === 'play') {
    state = 'over';
    setTimeout(() => {
      if (gameMode === 'friend') {
        document.getElementById('friendWinTitle').textContent = 'PLAYER 2 WINS!';
        show('friendWinScreen');
      } else {
        document.getElementById('loseStats').innerHTML =
          `Damage Dealt &nbsp;<strong>${Math.floor(dmgDealt)}</strong><br>Walls Built &nbsp;<strong>${(50 - player.materials) / 10 | 0}</strong>`;
        show('loseScreen');
      }
    }, 600);
  }
}

// ============================================================
// HUD
// ============================================================
function updateHUD() {
  setPct('playerShieldBar', player.shield / player.maxShield);
  setPct('playerHpBar',     player.hp     / player.maxHp);
  setText('playerShieldNum', Math.ceil(player.shield));
  setText('playerHpNum',     Math.ceil(player.hp));

  setPct('enemyShieldBar', enemy.shield / enemy.maxShield);
  setPct('enemyHpBar',     enemy.hp     / enemy.maxHp);
  setText('enemyShieldNum', Math.ceil(enemy.shield));
  setText('enemyHpNum',     Math.ceil(enemy.hp));

  const wep = currentWeapon(player);
  setText('weaponLabel', wep.name);
  setText('magAmmo',     player.magAmmo[player.activeWeapon]);
  setText('totalAmmo',   wep.mag);
  setText('reloadLabel', player.reloading ? '⟳ RELOADING...' : (player.magAmmo[player.activeWeapon] === 0 ? '[R] RELOAD' : ''));
  setText('matCount', player.materials);
  // P2 wood display
  const p2mat = document.getElementById('p2MatCount');
  if (p2mat) {
    p2mat.textContent = (gameMode === 'friend' && enemy) ? enemy.materials : '';
    document.getElementById('p2MaterialsHud').style.display = (gameMode === 'friend') ? 'flex' : 'none';
  }
}
function setPct(id, p) { document.getElementById(id).style.width = (clamp(p, 0, 1) * 100) + '%'; }
function setText(id, v) { document.getElementById(id).textContent = v; }

// ============================================================
// DRAW
// ============================================================
function draw() {
  drawFloor();
  drawWallPreview();
  drawWalls();
  drawAimLine();
  drawTracers();
  drawParticles();
  if (enemy.alive)  drawCharacter(enemy);
  if (player.alive) drawCharacter(player);
  if (player.alive) drawReloadRing(player);
  drawDmgIndicators();
}

function drawFloor() {
  // Base tiles
  for (let x = 0; x < W; x += TILE)
    for (let y = 0; y < H; y += TILE) {
      ctx.fillStyle = ((x/TILE + y/TILE) % 2 === 0) ? '#4caf50' : '#43a047';
      ctx.fillRect(x, y, TILE, TILE);
    }

  // Grid lines — draw them on the tile edges (same coords walls snap to)
  ctx.strokeStyle = 'rgba(0,0,0,0.13)'; ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += TILE) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += TILE) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  // Highlight the tile the wall preview will land on
  if (player && player.alive && state === 'play') {
    const { cx, cy, angle } = getWallPlacement(player);
    const canPlace = player.materials >= 10 &&
      !walls.some(w => Math.abs(w.cx - cx) < 4 && Math.abs(w.cy - cy) < 4);

    if (cx >= 0 && cx <= W && cy >= 0 && cy <= H) {
      ctx.save();
      const isVert = Math.abs(angle - Math.PI / 2) < 0.1;
      // Highlight the full tile on each side of the wall line
      ctx.fillStyle = canPlace ? 'rgba(244,200,68,0.12)' : 'rgba(255,80,80,0.10)';
      if (isVert) {
        // Vertical wall: cx is the grid line, cy is the tile-row centre
        ctx.fillRect(cx - TILE, cy - TILE/2, TILE, TILE);
        ctx.fillRect(cx,        cy - TILE/2, TILE, TILE);
      } else {
        // Horizontal wall: cy is the grid line, cx is the tile-col centre
        ctx.fillRect(cx - TILE/2, cy - TILE, TILE, TILE);
        ctx.fillRect(cx - TILE/2, cy,        TILE, TILE);
      }
      // Glow the exact grid line segment the wall will sit on
      ctx.strokeStyle = canPlace ? 'rgba(244,200,68,0.7)' : 'rgba(255,80,80,0.5)';
      ctx.lineWidth   = 2.5;
      ctx.shadowColor = canPlace ? '#f4c844' : '#ff4444';
      ctx.shadowBlur  = 8;
      ctx.beginPath();
      if (isVert) {
        ctx.moveTo(cx, cy - TILE/2);
        ctx.lineTo(cx, cy + TILE/2);
      } else {
        ctx.moveTo(cx - TILE/2, cy);
        ctx.lineTo(cx + TILE/2, cy);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
    }
  }

  // Border
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, W, H);
}

// Ghost preview of where wall would be placed (always visible)
function drawWallPreview() {
  // P1 preview (gold)
  if (player && player.alive) drawOneWallPreview(player, '#f4c844', '#ffd93d');
  // P2 preview in friend mode (red/orange)
  if (gameMode === 'friend' && enemy && enemy.alive) drawOneWallPreview(enemy, '#ff4400', '#ff6622');
}

function drawOneWallPreview(entity, mainColor, glowColor) {
  const { cx, cy, angle } = getWallPlacement(entity);
  if (cx < 0 || cx > W || cy < 0 || cy > H) return;

  const canPlace = entity.materials >= 10 &&
    !walls.some(w => Math.abs(w.cx - cx) < 4 && Math.abs(w.cy - cy) < 4);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.globalAlpha = canPlace ? 0.32 : 0.18;
  ctx.fillStyle   = canPlace ? mainColor : '#888';
  ctx.beginPath(); ctx.roundRect(-WALL_W/2, -WALL_H/2, WALL_W, WALL_H, 3); ctx.fill();
  ctx.globalAlpha = canPlace ? 0.6 : 0.25;
  ctx.strokeStyle = canPlace ? mainColor : '#666';
  ctx.lineWidth   = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(-WALL_W/2, 0); ctx.lineTo(WALL_W/2, 0); ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = canPlace ? 0.9 : 0.3;
  ctx.fillStyle   = canPlace ? '#fff' : '#888';
  [-WALL_W/2, WALL_W/2].forEach(sx => {
    ctx.beginPath(); ctx.arc(sx, 0, 2.5, 0, Math.PI*2); ctx.fill();
  });
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawWalls() {
  walls.forEach(w => {
    ctx.save();
    ctx.translate(w.cx, w.cy);
    ctx.rotate(w.angle);
    const hpPct = w.hp / w.maxHp;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(-w.w/2 + 3, -w.h/2 + 4, w.w, w.h);

    // Body
    ctx.globalAlpha = 0.65 + 0.35 * hpPct;
    ctx.fillStyle = w.color;
    ctx.beginPath(); ctx.roundRect(-w.w/2, -w.h/2, w.w, w.h, 3); ctx.fill();

    // Plank lines
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const lx = -w.w/2 + w.w/4 * i;
      ctx.beginPath(); ctx.moveTo(lx, -w.h/2); ctx.lineTo(lx, w.h/2); ctx.stroke();
    }

    // HP bar
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(-w.w/2, -w.h/2 - 6, w.w, 4);
    ctx.fillStyle = hpPct > 0.5 ? '#52c46a' : '#ff5252';
    ctx.fillRect(-w.w/2, -w.h/2 - 6, w.w * hpPct, 4);

    ctx.restore();
  });
  ctx.globalAlpha = 1;
}

function drawAimLine() {
  if (player.alive && gameMode !== 'friend') {
    drawOneAimLine(player, '#ff3030', '#ff4444');
  }
  if (gameMode === 'friend') {
    if (player.alive) drawOneAimLine(player, '#ffd93d', '#ffee88');
    if (enemy.alive)  drawOneAimLine(enemy,  '#ff3030', '#ff5555');
  }
}

function drawOneAimLine(entity, lineColor, dotColor) {
  const muz = getMuzzlePos(entity);
  const wep = currentWeapon(entity);

  // Compute true aim direction from muzzle (same as fireInstant)
  let aimAngle;
  if (entity.isPlayer && gameMode !== 'friend') {
    aimAngle = Math.atan2(mouse.wy - muz.y, mouse.wx - muz.x);
  } else {
    const tgt = entity.isPlayer ? enemy : player;
    aimAngle = Math.atan2(tgt.y - muz.y, tgt.x - muz.x);
  }
  const rdx = Math.cos(aimAngle), rdy = Math.sin(aimAngle);

  // Mirror the wall-check from fireInstant
  let ox = muz.x, oy = muz.y;
  const cToMDx = muz.x - entity.x, cToMDy = muz.y - entity.y;
  const cToMLen = Math.hypot(cToMDx, cToMDy);
  if (cToMLen > 0) {
    const cdx = cToMDx / cToMLen, cdy = cToMDy / cToMLen;
    for (const w of walls) {
      if (w.dying) continue;
      const t = rayOBB(entity.x, entity.y, cdx, cdy, w, 0);
      if (t < cToMLen) { ox = entity.x + cdx * (t - 2); oy = entity.y + cdy * (t - 2); break; }
    }
  }

  let bestT = wep.range;
  let wallBlocked = false;
  for (const w of walls) {
    if (w.dying) continue;
    const t = rayOBB(ox, oy, rdx, rdy, w, 4);
    if (t < bestT) { bestT = t; wallBlocked = true; }
  }
  const target = entity.isPlayer ? enemy : player;
  if (target && target.alive) {
    const t = rayCircle(ox, oy, rdx, rdy, target.x, target.y, target.r);
    if (t < bestT) { bestT = t; wallBlocked = false; }
  }

  const ex = ox + rdx * bestT, ey = oy + rdy * bestT;

  ctx.save();
  ctx.globalAlpha  = 0.75;
  ctx.strokeStyle  = lineColor;
  ctx.lineWidth    = 2;
  ctx.shadowColor  = lineColor;
  ctx.shadowBlur   = 8;
  ctx.setLineDash([8, 5]);
  ctx.lineDashOffset = (performance.now() / 35) % 13;
  ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.9;
  ctx.fillStyle   = wallBlocked ? '#ff4444' : dotColor;
  ctx.shadowColor = wallBlocked ? '#ff0000' : dotColor;
  ctx.shadowBlur  = 10;
  ctx.beginPath(); ctx.arc(ex, ey, wallBlocked ? 5 : 4, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.restore();
}

// ============================================================
// CHARACTER — gun on RIGHT hand (positive perpendicular offset)
// ============================================================
function drawCharacter(e) {
  ctx.save();
  ctx.translate(e.x, e.y);

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath(); ctx.ellipse(3, 6, e.r*0.85, e.r*0.4, 0, 0, Math.PI*2); ctx.fill();

  // ---- Gun (right-hand side, with recoil kick) ----
  ctx.save();
  ctx.rotate(e.angle);

  const RECOIL_MAX = 7;
  const recoilPx   = e.recoil * RECOIL_MAX;
  const gx = e.r + 1 - recoilPx;
  const gy = HAND_R;

  // Forearm
  ctx.fillStyle = shadeColor(e.color, -30);
  ctx.beginPath(); ctx.ellipse(e.r * 0.45, gy * 0.85, e.r * 0.3, e.r * 0.16, 0, 0, Math.PI*2); ctx.fill();

  // Gun body (shotgun — wider, shorter)
  ctx.fillStyle = '#3a3a3a';
  ctx.beginPath(); ctx.roundRect(gx, gy - 5, 22, 10, 2); ctx.fill();
  // Barrel (double-barrel hint)
  ctx.fillStyle = '#222';
  ctx.fillRect(gx + 16, gy - 4, 13, 4);
  ctx.fillRect(gx + 16, gy + 1, 13, 4);
  // Grip
  ctx.fillStyle = '#2a2a2a';
  ctx.beginPath(); ctx.roundRect(gx + 1, gy + 4, 8, 10, 2); ctx.fill();
  // Wood stock detail
  ctx.fillStyle = '#7a4a1a';
  ctx.fillRect(gx - 4, gy - 3, 7, 6);
  // Muzzle tips
  ctx.fillStyle = '#333';
  ctx.beginPath(); ctx.arc(gx + 29, gy - 2, 2.5, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(gx + 29, gy + 3, 2.5, 0, Math.PI*2); ctx.fill();

  ctx.restore();

  // ---- Body circle — plain, no eyes ----
  if (e.isPlayer) { ctx.shadowColor = e.color; ctx.shadowBlur = 14; }
  ctx.fillStyle = e.color;
  ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI*2); ctx.fill();
  ctx.shadowBlur = 0;

  // Radial shading
  const g = ctx.createRadialGradient(-e.r*0.3, -e.r*0.3, 1, 0, 0, e.r);
  g.addColorStop(0, 'rgba(255,255,255,0.30)');
  g.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI*2); ctx.fill();

  // Outline
  ctx.strokeStyle = e.isPlayer ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.45)';
  ctx.lineWidth   = e.isPlayer ? 2 : 1.5;
  ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI*2); ctx.stroke();

  // Name tag
  ctx.fillStyle = e.isPlayer ? '#ffd93d' : '#00b4d8';
  ctx.font = 'bold 10px Nunito, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.fillText(e.isPlayer ? 'YOU' : 'AI', 0, -e.r - 5);

  ctx.restore();
}

function drawReloadRing(e) {
  if (!e.reloading) return;
  const prog = Math.min((performance.now() - e.reloadStart) / currentWeapon(e).reload, 1);
  ctx.save(); ctx.translate(e.x, e.y);
  ctx.strokeStyle = '#ffd93d'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, e.r + 8, -Math.PI/2, -Math.PI/2 + prog * Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawTracers() {
  tracers.forEach(t => {
    ctx.save();
    ctx.globalAlpha = (t.life / t.maxLife) * (t.fromPlayer ? 0.85 : 0.6);
    const col = t.color || (t.fromPlayer ? '#ffd93d' : '#ff5555');
    ctx.strokeStyle = col;
    ctx.lineWidth   = t.isShotgun ? 3.5 : (t.fromPlayer ? 2 : 1.5);
    ctx.shadowColor = col;
    ctx.shadowBlur  = t.isShotgun ? 10 : 6;
    ctx.beginPath(); ctx.moveTo(t.x1, t.y1); ctx.lineTo(t.x2, t.y2); ctx.stroke();
    ctx.restore();
  });
  ctx.globalAlpha = 1;
}

function drawParticles() {
  particles.forEach(p => {
    ctx.globalAlpha = p.life / 18;
    ctx.fillStyle   = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI*2); ctx.fill();
  });
  ctx.globalAlpha = 1;
}

// ============================================================
// HELPERS
// ============================================================
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function shadeColor(hex, pct) {
  let r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
  return `rgb(${clamp(r+pct,0,255)},${clamp(g+pct,0,255)},${clamp(b+pct,0,255)})`;
}