const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;

// World geometry constants
const FLOOR_Y = 448;
const SHAFT_X = WIDTH / 2;
const SHAFT_WIDTH = 132;
const SHAFT_LEFT = SHAFT_X - SHAFT_WIDTH / 2;
const SHAFT_RIGHT = SHAFT_X + SHAFT_WIDTH / 2;

const BALCONY_LEVELS = [
  { y: 215, leftEnd: 278, rightStart: 682, railHeight: 26 },
  { y: 332, leftEnd: 335, rightStart: 625, railHeight: 26 },
];

// Generate deterministic stars for the night sky inside the dome slit
const stars = Array.from({ length: 75 }, (_, i) => {
  const seed = Math.sin(i * 12.9898) * 43758.5453;
  const r1 = seed - Math.floor(seed);
  const seed2 = Math.sin(i * 78.233 + 1.5) * 43758.5453;
  const r2 = seed2 - Math.floor(seed2);
  const seed3 = Math.sin(i * 37.719 + 4.2) * 43758.5453;
  const r3 = seed3 - Math.floor(seed3);
  return {
    x: 340 + r1 * 280,
    y: 22 + r2 * 230,
    size: 0.8 + r3 * 1.8,
    phase: r3 * Math.PI * 2,
    speed: 1.2 + r1 * 2.2,
  };
});

// Simple background dust motes floating in the observatory light
const dustMotes = Array.from({ length: 42 }, (_, i) => {
  const seed = Math.sin(i * 45.164) * 19283.471;
  const r1 = seed - Math.floor(seed);
  const seed2 = Math.sin(i * 93.989) * 31827.112;
  const r2 = seed2 - Math.floor(seed2);
  return {
    x: 80 + r1 * (WIDTH - 160),
    y: 60 + r2 * (FLOOR_Y - 80),
    vx: (r1 - 0.5) * 10,
    vy: -4 - r2 * 8,
    radius: 1 + (i % 3) * 0.6,
    alpha: 0.18 + (i % 4) * 0.08,
  };
});

// Player state
const player = {
  x: 265,
  y: FLOOR_Y,
  vx: 0,
  vy: 0,
  speed: 190,
  climbSpeed: 135,
  jumpForce: -360,
  gravity: 980,
  facing: 1,
  walkCycle: 0,
  isMoving: false,
  isGrounded: true,
  isClimbing: false,
  isStealth: false,
  isHidden: false,
  targetX: null,
  lanternGlow: 1,
  interactPulse: 0,
};

const LADDERS = [
  { x: 230, topY: 215, bottomY: 332 },
  { x: WIDTH - 230, topY: 215, bottomY: 332 },
  { x: 298, topY: 332, bottomY: FLOOR_Y },
  { x: WIDTH - 298, topY: 332, bottomY: FLOOR_Y },
];

const PLATFORMS = [
  { startX: 52, endX: WIDTH - 52, y: FLOOR_Y },
  { startX: 52, endX: 278, y: 215 },
  { startX: 682, endX: WIDTH - 52, y: 215 },
  { startX: 52, endX: 335, y: 332 },
  { startX: 625, endX: WIDTH - 52, y: 332 },
];

// Lightweight Web Audio sound effects (unlocked on first user interaction)
let audioCtx = null;
function playTone(freq, duration = 0.09, type = "sine", vol = 0.06) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch {
    // Ignore if audio is blocked
  }
}

const keys = {
  left: false,
  right: false,
  up: false,
  down: false,
  jump: false,
  stealth: false,
  umbraDec: false,
  umbraInc: false,
  penumbraDec: false,
  penumbraInc: false,
  capsuleUp: false,
  capsuleDown: false,
  capsule2Up: false,
  capsule2Down: false,
};

// Vertical shaft elevation step targets (supports single lane in Lvl 1 and split lanes in Lvl 2+)
const shaft = {
  capsuleY: 300,
  targetY: 300,
  capsule2Y: 340,
  target2Y: 340,
  splitLanes: false,
  dualTargetY1: 245,
  dualTargetY2: 365,
  dualDone1: false,
  dualDone2: false,
  minY: 205,
  maxY: 410,
  moveSpeed: 115,
  steps: [
    { id: 1, label: "1,460 m", y: 228, completed: false },
    { id: 2, label: "1,425 m", y: 300, completed: false },
    { id: 3, label: "1,390 m", y: 372, completed: false },
  ],
  activeIndex: 0,
  holdTime: 0,
  holdRequired: 0.9,
  allComplete: false,
  inZone: false,
};

// Interactive Umbra-Penumbra Hypsometer device state
const hypsometer = {
  umbra: 38,        // 0..100 (left device)
  penumbra: 62,     // 0..100 (right device)
  targetUmbra: 50,
  targetPenumbra: 50,
  lockQuality: 0,   // 0..1
  calibrated: false,
  dragging: null,   // "umbra" | "penumbra" | null
  sliders: {
    umbra: { x: 64, y: HEIGHT - 42, w: 170, h: 12 },
    penumbra: { x: WIDTH - 234, y: HEIGHT - 42, w: 170, h: 12 },
  },
  switches: {
    umbraAuto: { x: 312, y: FLOOR_Y - 18, on: false, label: "U-AUTO" },
    penumbraAuto: { x: WIDTH - 312, y: FLOOR_Y - 18, on: false, label: "P-AUTO" },
  },
};

function updateSliderFromMouse(name, mx) {
  const s = hypsometer.sliders[name];
  const val = Math.max(0, Math.min(100, ((mx - s.x) / s.w) * 100));
  hypsometer[name] = val;
}

function hitTestSlider(mx, my) {
  for (const name of ["umbra", "penumbra"]) {
    const s = hypsometer.sliders[name];
    if (mx >= s.x - 10 && mx <= s.x + s.w + 10 && my >= s.y - 16 && my <= s.y + s.h + 16) {
      return name;
    }
  }
  return null;
}

const mouse = {
  x: WIDTH / 2,
  y: FLOOR_Y - 80,
  inside: false,
  clickRipples: [],
};

let statusMessage = "";
let statusTimer = 0;
let alertLevel = 0;    // 0..100
let currentLevel = 1;  // Observatory calibration level
let levelTimeLeft = 90; // Tighter countdown per level (seconds)
let score = 0;         // Player score
let gameState = "playing"; // "playing" | "win" | "lose"
let endReason = "";

function restartGame() {
  gameState = "playing";
  endReason = "";
  currentLevel = 1;
  score = 0;
  alertLevel = 0;
  levelTimeLeft = 90;
  playerNoise = 0;
  sentinelDetection = 0;
  sentinel.x = 680;
  sentinel.state = "patrol";
  sentinel.speed = 62;
  sentinel.alertSpeed = 108;
  sentinel.hearingRange = 185;
  penumbraFront.coverage = 0.08;
  shaft.splitLanes = false;
  shaft.holdRequired = 0.9;
  resetTutorial();
  showStatus("Game restarted — good luck!");
}

// Sound-sensitive sentinel patrolling the central walkway
const sentinel = {
  x: 680,
  y: FLOOR_Y,
  facing: -1,
  speed: 62,
  alertSpeed: 108,
  state: "patrol", // "patrol" | "investigate" | "alert"
  pattern: "sweep", // "sweep" | "guard-center" | "dash-pause"
  patternTimer: 0,
  noiseX: 680,
  stateTimer: 0,
  hearingRange: 185,
  bobPhase: 0,
};

const soundRings = [];

// Hiding alcoves matching the arched wall panels on the main walkway
const HIDING_SPOTS = [132, 222, WIDTH - 218, WIDTH - 128];

function nearHidingSpot() {
  if (Math.abs(player.y - FLOOR_Y) > 10) return null;
  for (const hx of HIDING_SPOTS) {
    if (Math.abs(player.x - hx) < 34) return hx;
  }
  return null;
}

function toggleHide() {
  if (player.isHidden) {
    player.isHidden = false;
    showStatus("Stepped out of shadow alcove");
    return;
  }
  const hx = nearHidingSpot();
  if (hx !== null) {
    player.x = hx;
    player.vx = 0;
    player.targetX = null;
    player.isHidden = true;
    player.isMoving = false;
    showStatus("Hidden in shadow alcove (H or move to exit)");
  } else {
    showStatus("Move near an arched wall alcove to hide (H)");
  }
}

// Player noise level (0..100) & sentinel detection meter (0..100)
let playerNoise = 0;
let sentinelDetection = 0;

function emitSound(x, y, radius, loudness = 1) {
  soundRings.push({ x, y, r: 6, maxR: radius, alpha: 0.7 });
  playerNoise = Math.min(100, playerNoise + 26 * loudness);
  const dist = Math.hypot(x - sentinel.x, y - sentinel.y);
  const effectiveRange = sentinel.hearingRange * (0.75 + (playerNoise / 100) * 0.75) * loudness;
  if (dist <= effectiveRange) {
    sentinel.noiseX = Math.max(90, Math.min(WIDTH - 90, x));
    sentinelDetection = Math.min(100, sentinelDetection + (dist < 110 ? 38 : 20) * loudness);
    if (sentinelDetection >= 85) {
      sentinel.state = "alert";
      sentinel.stateTimer = 3.0;
      alertLevel = Math.min(100, alertLevel + 28);
      if (statusTimer <= 0) showStatus("Sentinel DETECTED you! Stop moving or climb a ladder.");
    } else if (sentinel.state !== "alert") {
      sentinel.state = "investigate";
      sentinel.stateTimer = 3.2;
    }
  }
}

// Creeping solar penumbra shadow front (gradually covers observatory from edges)
const penumbraFront = {
  coverage: 0.08,   // 0..0.72 fraction of each side
  creepRate: 0.018, // creeps inward per second
  pushBackRate: 0.045,
};

// Controlled tutorial room state
const tutorial = {
  active: true,
  beamAlignedOnce: false,
  zoneVisited: false,
  completed: false,
};

function resetTutorial() {
  tutorial.active = true;
  tutorial.beamAlignedOnce = false;
  tutorial.zoneVisited = false;
  tutorial.completed = false;
  shaft.capsuleY = 300;
  shaft.targetY = 300;
  shaft.activeIndex = 0;
  shaft.holdTime = 0;
  shaft.allComplete = false;
  shaft.inZone = false;
  for (const s of shaft.steps) s.completed = false;
  hypsometer.umbra = 35;
  hypsometer.penumbra = 65;
  player.x = 265;
  player.y = FLOOR_Y;
  player.vx = 0;
  player.vy = 0;
  player.targetX = null;
  alertLevel = 0;
  showStatus("Tutorial room reset — follow the objective card!");
}

function loadNextPuzzle() {
  currentLevel += 1;
  // Scale enemy difficulty, penumbra cycle speed, patrol pattern & tighten timing per level
  sentinel.speed = Math.min(140, 62 + (currentLevel - 1) * 20);
  sentinel.alertSpeed = Math.min(195, 108 + (currentLevel - 1) * 24);
  sentinel.hearingRange = Math.min(290, 185 + (currentLevel - 1) * 26);
  const patterns = ["sweep", "guard-center", "dash-pause"];
  sentinel.pattern = patterns[(currentLevel - 1) % patterns.length];
  penumbraFront.creepRate = Math.min(0.065, 0.018 + (currentLevel - 1) * 0.012);
  shaft.holdRequired = Math.max(0.4, 0.9 - (currentLevel - 1) * 0.12);
  levelTimeLeft = Math.max(35, 90 - (currentLevel - 1) * 15);
  shaft.splitLanes = currentLevel >= 2;
  shaft.dualDone1 = false;
  shaft.dualDone2 = false;
  shaft.dualTargetY1 = 235 + ((currentLevel * 23) % 70);
  shaft.dualTargetY2 = 345 - ((currentLevel * 17) % 60);

  // Generate 3 distinct target elevation steps in a new puzzle order
  const baseSteps = [
    { label: "1,465 m", y: 222 },
    { label: "1,430 m", y: 288 },
    { label: "1,395 m", y: 356 },
    { label: "1,375 m", y: 392 },
  ];
  // Rotate & pick 3 steps based on level number for deterministic variety
  const offset = (currentLevel - 1) % baseSteps.length;
  const picked = [
    baseSteps[offset],
    baseSteps[(offset + 2) % baseSteps.length],
    baseSteps[(offset + 1) % baseSteps.length],
  ];
  shaft.steps = picked.map((p, idx) => ({
    id: idx + 1,
    label: p.label,
    y: p.y,
    completed: false,
  }));
  shaft.activeIndex = 0;
  shaft.holdTime = 0;
  shaft.allComplete = false;
  shaft.inZone = false;
  shaft.targetY = 300;
  shaft.target2Y = 320;
  hypsometer.switches.umbraAuto.on = false;
  hypsometer.switches.penumbraAuto.on = false;
  if (shaft.splitLanes) {
    showStatus(`LVL ${currentLevel}: Split Lanes! Align L (R/F) & R (T/G) dual targets`);
  } else {
    showStatus(`Puzzle ${currentLevel} loaded! Measure: ${picked.map((p) => p.label).join(" → ")}`);
  }
}

function getTutorialObjective() {
  if (tutorial.completed) {
    return "LEVEL 1 COMPLETE! Press Enter to restart or keep exploring";
  }
  if (!tutorial.beamAlignedOnce) {
    return "LVL 1 • ALIGN: Match Umbra (Q/E) & Penumbra (Z/C) to ≥ 85%";
  }
  if (!shaft.allComplete) {
    const active = shaft.steps[shaft.activeIndex];
    return `LVL 1 • MEASURE: Move shaft capsule (R/F or click) to ${active.label}`;
  }
  return "LVL 1 • SAFE INTERACT: Climb (W/S) & enter green ACCESS OPEN zone";
}

function showStatus(text) {
  statusMessage = text;
  statusTimer = 2.4;
}

function getCanvasCoords(e) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = WIDTH / rect.width;
  const scaleY = HEIGHT / rect.height;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY,
  };
}

window.addEventListener("keydown", (e) => {
  if (e.code === "ArrowLeft" || e.code === "KeyA") {
    keys.left = true;
    player.targetX = null;
  }
  if (e.code === "ArrowRight" || e.code === "KeyD") {
    keys.right = true;
    player.targetX = null;
  }
  if (e.code === "ArrowUp" || e.code === "KeyW") keys.up = true;
  if (e.code === "ArrowDown" || e.code === "KeyS") keys.down = true;
  if (e.code === "Space") {
    keys.jump = true;
    e.preventDefault();
  }
  if (e.code === "KeyQ") keys.umbraDec = true;
  if (e.code === "KeyE") keys.umbraInc = true;
  if (e.code === "KeyZ") keys.penumbraDec = true;
  if (e.code === "KeyC") keys.penumbraInc = true;
  if (e.code === "KeyR") keys.capsuleUp = true;
  if (e.code === "KeyF") keys.capsuleDown = true;
  if (e.code === "KeyT") keys.capsule2Up = true;
  if (e.code === "KeyG") keys.capsule2Down = true;
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") keys.stealth = true;
  if (e.code === "KeyH") {
    toggleHide();
  }
  if (e.code === "Digit1") {
    hypsometer.switches.umbraAuto.on = !hypsometer.switches.umbraAuto.on;
    playTone(hypsometer.switches.umbraAuto.on ? 520 : 320, 0.08, "triangle", 0.06);
    showStatus(`Umbra auto-track ${hypsometer.switches.umbraAuto.on ? "ON" : "OFF"}`);
  }
  if (e.code === "Digit2") {
    hypsometer.switches.penumbraAuto.on = !hypsometer.switches.penumbraAuto.on;
    playTone(hypsometer.switches.penumbraAuto.on ? 560 : 340, 0.08, "triangle", 0.06);
    showStatus(`Penumbra auto-track ${hypsometer.switches.penumbraAuto.on ? "ON" : "OFF"}`);
  }
  if (e.code === "Enter" && (tutorial.completed || gameState !== "playing")) restartGame();
  if (e.code === "KeyN" && gameState === "playing") loadNextPuzzle();
});

window.addEventListener("keyup", (e) => {
  if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = false;
  if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = false;
  if (e.code === "ArrowUp" || e.code === "KeyW") keys.up = false;
  if (e.code === "ArrowDown" || e.code === "KeyS") keys.down = false;
  if (e.code === "Space") keys.jump = false;
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") keys.stealth = false;
  if (e.code === "KeyQ") keys.umbraDec = false;
  if (e.code === "KeyE") keys.umbraInc = false;
  if (e.code === "KeyZ") keys.penumbraDec = false;
  if (e.code === "KeyC") keys.penumbraInc = false;
  if (e.code === "KeyR") keys.capsuleUp = false;
  if (e.code === "KeyF") keys.capsuleDown = false;
  if (e.code === "KeyT") keys.capsule2Up = false;
  if (e.code === "KeyG") keys.capsule2Down = false;
});

canvas.addEventListener("mousemove", (e) => {
  const pos = getCanvasCoords(e);
  mouse.x = pos.x;
  mouse.y = pos.y;
  mouse.inside = true;
  if (hypsometer.dragging) {
    updateSliderFromMouse(hypsometer.dragging, pos.x);
  }
});

canvas.addEventListener("mouseup", () => {
  hypsometer.dragging = null;
});

canvas.addEventListener("mouseleave", () => {
  mouse.inside = false;
  hypsometer.dragging = null;
});

canvas.addEventListener("mousedown", (e) => {
  const pos = getCanvasCoords(e);
  mouse.x = pos.x;
  mouse.y = pos.y;

  // Click anywhere on win/lose screen to instant restart
  if (gameState !== "playing") {
    restartGame();
    return;
  }

  // Check if dragging Umbra or Penumbra alignment sliders
  const hitSlider = hitTestSlider(pos.x, pos.y);
  if (hitSlider) {
    hypsometer.dragging = hitSlider;
    updateSliderFromMouse(hitSlider, pos.x);
    player.interactPulse = 0.6;
    return;
  }

  // Add click ripple feedback
  mouse.clickRipples.push({ x: pos.x, y: pos.y, r: 4, alpha: 0.9 });

  // Check if clicking inside the central vertical shaft to set capsule elevation
  if (pos.x >= SHAFT_LEFT - 12 && pos.x <= SHAFT_RIGHT + 12 && pos.y >= 175 && pos.y <= FLOOR_Y) {
    const clickedY = Math.max(shaft.minY, Math.min(shaft.maxY, pos.y));
    if (shaft.splitLanes && pos.x > SHAFT_X) {
      shaft.target2Y = clickedY;
      showStatus("Right lane capsule moving");
    } else {
      shaft.targetY = clickedY;
      const estAlt = Math.round(1475 - ((shaft.targetY - shaft.minY) / (shaft.maxY - shaft.minY)) * 110);
      showStatus(`${shaft.splitLanes ? "Left lane" : "Capsule"} moving to ~${estAlt} m`);
    }
    player.interactPulse = 0.8;
    return;
  }

  // Check if clicking interactive hypsometer toggle switches
  for (const key of ["umbraAuto", "penumbraAuto"]) {
    const sw = hypsometer.switches[key];
    if (Math.hypot(pos.x - sw.x, pos.y - sw.y) < 20) {
      sw.on = !sw.on;
      player.interactPulse = 0.9;
      showStatus(`${key === "umbraAuto" ? "Umbra" : "Penumbra"} switch ${sw.on ? "ON (auto-track)" : "OFF (manual)"}`);
      return;
    }
  }

  // Check if clicking left (Umbra) or right (Penumbra) console pedestal
  if (Math.hypot(pos.x - 360, pos.y - (FLOOR_Y - 18)) < 28) {
    hypsometer.umbra = hypsometer.targetUmbra;
    player.interactPulse = 1;
    showStatus("Umbra aperture auto-aligned to eclipse core");
    return;
  }
  if (Math.hypot(pos.x - (WIDTH - 360), pos.y - (FLOOR_Y - 18)) < 28) {
    hypsometer.penumbra = hypsometer.targetPenumbra;
    player.interactPulse = 1;
    showStatus("Penumbra focus auto-aligned to shadow rim");
    return;
  }

  // Otherwise, walk toward clicked X position
  player.targetX = Math.max(76, Math.min(WIDTH - 76, pos.x));
});

let lastTime = 0;
let elapsedTime = 0;
let animationFrameId = null;

function findNearbyLadder() {
  for (const ladder of LADDERS) {
    if (
      Math.abs(player.x - ladder.x) < 18 &&
      player.y >= ladder.topY - 6 &&
      player.y <= ladder.bottomY + 6
    ) {
      return ladder;
    }
  }
  return null;
}

function update(dt) {
  elapsedTime += dt;

  if (statusTimer > 0) statusTimer = Math.max(0, statusTimer - dt);
  if (player.interactPulse > 0) player.interactPulse = Math.max(0, player.interactPulse - dt * 2);

  if (gameState !== "playing") return;

  // Update mouse click ripples
  for (let i = mouse.clickRipples.length - 1; i >= 0; i--) {
    const ripple = mouse.clickRipples[i];
    ripple.r += dt * 78;
    ripple.alpha -= dt * 1.9;
    if (ripple.alpha <= 0) mouse.clickRipples.splice(i, 1);
  }

  // Horizontal input (keyboard overrides click-to-move)
  let dir = 0;
  if (keys.left) dir -= 1;
  if (keys.right) dir += 1;

  if (dir === 0 && player.targetX !== null && !player.isClimbing) {
    const dx = player.targetX - player.x;
    if (Math.abs(dx) > 6) {
      dir = Math.sign(dx);
    } else {
      player.targetX = null;
    }
  }

  // Ladder climbing check
  const ladder = findNearbyLadder();
  if (ladder && (keys.up || keys.down)) {
    player.isClimbing = true;
    player.isGrounded = false;
    player.targetX = null;
    player.x += (ladder.x - player.x) * Math.min(1, dt * 12);
    player.vy = (keys.up ? -1 : 1) * player.climbSpeed;
  } else if (player.isClimbing) {
    if (!ladder) {
      player.isClimbing = false;
    } else {
      player.vy = 0;
      if (dir !== 0) {
        player.isClimbing = false;
      }
    }
  }

  if (player.isClimbing) {
    player.y += player.vy * dt;
    if (ladder) {
      if (player.y <= ladder.topY) {
        player.y = ladder.topY;
        player.isClimbing = false;
        player.isGrounded = true;
        player.vy = 0;
      } else if (player.y >= ladder.bottomY) {
        player.y = ladder.bottomY;
        player.isClimbing = false;
        player.isGrounded = true;
        player.vy = 0;
      }
    }
    player.isMoving = Math.abs(player.vy) > 5;
    if (player.isMoving) player.walkCycle += dt * 9;
  } else {
    // Exit hiding if player starts moving
    if (player.isHidden && (dir !== 0 || keys.jump)) {
      player.isHidden = false;
    }

    // Stealth crouch movement (Shift)
    player.isStealth = keys.stealth && player.isGrounded && !player.isHidden;
    const moveSpeed = player.isStealth ? player.speed * 0.52 : player.speed;

    // Horizontal movement
    const prevX = player.x;
    player.vx = dir * moveSpeed;
    player.x += player.vx * dt;

    if (dir !== 0) {
      player.facing = dir;
      player.isMoving = true;
      player.walkCycle += dt * 11;
    } else {
      player.isMoving = false;
      if (mouse.inside) {
        player.facing = mouse.x >= player.x ? 1 : -1;
      }
    }

    // Jumping
    if (keys.jump && player.isGrounded) {
      player.vy = player.jumpForce;
      player.isGrounded = false;
      keys.jump = false;
      emitSound(player.x, player.y, 130, 1.15);
    }

    // Gravity & platform landing
    const prevY = player.y;
    player.vy += player.gravity * dt;
    player.y += player.vy * dt;
    player.isGrounded = false;

    for (const p of PLATFORMS) {
      if (
        player.x >= p.startX &&
        player.x <= p.endX &&
        player.vy >= 0 &&
        prevY <= p.y + 4 &&
        player.y >= p.y
      ) {
        player.y = p.y;
        player.vy = 0;
        player.isGrounded = true;
        break;
      }
    }

    resolveCollisions(prevX, prevY);
  }

  // Update hypsometer device alignment via keyboard
  const adjSpeed = 42;
  if (keys.umbraDec) hypsometer.umbra = Math.max(0, hypsometer.umbra - adjSpeed * dt);
  if (keys.umbraInc) hypsometer.umbra = Math.min(100, hypsometer.umbra + adjSpeed * dt);
  if (keys.penumbraDec) hypsometer.penumbra = Math.max(0, hypsometer.penumbra - adjSpeed * dt);
  if (keys.penumbraInc) hypsometer.penumbra = Math.min(100, hypsometer.penumbra + adjSpeed * dt);

  // Gently drift the eclipse target over time
  hypsometer.targetUmbra = 50 + Math.sin(elapsedTime * 0.22) * 18;
  hypsometer.targetPenumbra = 50 + Math.cos(elapsedTime * 0.17) * 20;

  // Interactive auto-track switches gently guide devices toward eclipse target
  if (hypsometer.switches.umbraAuto.on) {
    hypsometer.umbra += (hypsometer.targetUmbra - hypsometer.umbra) * Math.min(1, dt * 3.5);
  }
  if (hypsometer.switches.penumbraAuto.on) {
    hypsometer.penumbra += (hypsometer.targetPenumbra - hypsometer.penumbra) * Math.min(1, dt * 3.5);
  }

  const uErr = Math.abs(hypsometer.umbra - hypsometer.targetUmbra) / 100;
  const pErr = Math.abs(hypsometer.penumbra - hypsometer.targetPenumbra) / 100;
  const rawLock = 1 - Math.min(1, (uErr + pErr) * 1.6);
  hypsometer.lockQuality = Math.max(0, rawLock);
  hypsometer.calibrated = hypsometer.lockQuality >= 0.88;

  // Track controlled tutorial room milestones
  if (tutorial.active && !tutorial.completed) {
    if (hypsometer.lockQuality >= 0.85 && !tutorial.beamAlignedOnce) {
      tutorial.beamAlignedOnce = true;
      showStatus("Step 1 complete! Now detect the vertical shaft elevation targets.");
    }
    if (tutorial.beamAlignedOnce && shaft.allComplete && isRestrictedUnlocked()) {
      for (const zone of RESTRICTED_ZONES) {
        if (Math.abs(player.y - zone.y) < 18 && player.x >= zone.x && player.x <= zone.endX) {
          tutorial.zoneVisited = true;
          tutorial.completed = true;
          gameState = "win";
          endReason = `Level ${currentLevel} Complete!`;
          showStatus("Tutorial room complete! All basic hypsometer systems verified.");
          break;
        }
      }
    }
  }

  if (!shaft.allComplete) {
    levelTimeLeft = Math.max(0, levelTimeLeft - dt);
    if (levelTimeLeft === 0) {
      gameState = "lose";
      endReason = "Time expired before calibration completed.";
    }
  }
  if (alertLevel >= 100 && gameState === "playing") {
    gameState = "lose";
    endReason = "Observatory alert reached 100%!";
  }

  // Update vertical shaft capsule elevation (R/F left lane, T/G right lane in Level 2+)
  if (keys.capsuleUp) {
    shaft.targetY = Math.max(shaft.minY, shaft.targetY - shaft.moveSpeed * dt);
  }
  if (keys.capsuleDown) {
    shaft.targetY = Math.min(shaft.maxY, shaft.targetY + shaft.moveSpeed * dt);
  }
  if (shaft.splitLanes) {
    if (keys.capsule2Up) shaft.target2Y = Math.max(shaft.minY, shaft.target2Y - shaft.moveSpeed * dt);
    if (keys.capsule2Down) shaft.target2Y = Math.min(shaft.maxY, shaft.target2Y + shaft.moveSpeed * dt);
  }
  shaft.capsuleY += (shaft.targetY - shaft.capsuleY) * Math.min(1, dt * 6);
  shaft.capsule2Y += (shaft.target2Y - shaft.capsule2Y) * Math.min(1, dt * 6);

  // Check dual targets completion in split-lane mode (Level 2+)
  if (shaft.splitLanes && !shaft.allComplete) {
    shaft.dualDone1 = Math.abs(shaft.capsuleY - shaft.dualTargetY1) <= 13;
    shaft.dualDone2 = Math.abs(shaft.capsule2Y - shaft.dualTargetY2) <= 13;
    if (shaft.dualDone1 && shaft.dualDone2) {
      shaft.allComplete = true;
      for (const s of shaft.steps) s.completed = true;
      player.interactPulse = 1;
      showStatus(`LVL ${currentLevel} dual targets locked! Press N for next level.`);
    }
  }

  // Detect active elevation step target
  if (!shaft.allComplete) {
    const activeStep = shaft.steps[shaft.activeIndex];
    const dist = Math.abs(shaft.capsuleY - activeStep.y);
    shaft.inZone = dist <= 13;

    if (shaft.inZone) {
      // Deep creeping penumbra slows measurement rate slightly
      const shadowPenalty = 1 - penumbraFront.coverage * 0.45;
      shaft.holdTime += dt * Math.max(0.55, shadowPenalty);
      if (shaft.holdTime >= shaft.holdRequired) {
        activeStep.completed = true;
        shaft.holdTime = 0;
        shaft.inZone = false;
        score += 150;
        player.interactPulse = 1;
        playTone(660, 0.14, "sine", 0.07);
        if (shaft.activeIndex < shaft.steps.length - 1) {
          shaft.activeIndex += 1;
          const next = shaft.steps[shaft.activeIndex];
          showStatus(`Step ${activeStep.id} detected! +150 pts • Next: ${next.label}`);
        } else {
          shaft.allComplete = true;
          const bonus = Math.round(levelTimeLeft * 5);
          score += bonus;
          currentLevel += 1;
          playTone(880, 0.22, "triangle", 0.08);
          showStatus(`Level complete! +${bonus} time bonus • Advancing to LVL ${currentLevel}`);
        }
      }
    } else {
      shaft.holdTime = Math.max(0, shaft.holdTime - dt * 1.4);
    }
  } else {
    shaft.inZone = false;
  }

  // Creeping solar penumbra: advances when uncalibrated, recedes slowly when beam is locked
  if (hypsometer.calibrated) {
    penumbraFront.coverage = Math.max(0.05, penumbraFront.coverage - penumbraFront.pushBackRate * dt);
  } else {
    penumbraFront.coverage = Math.min(0.68, penumbraFront.coverage + penumbraFront.creepRate * dt);
  }

  // Subtle footsteps noise when walking on the central walkway (quiet in stealth)
  if (player.isMoving && player.isGrounded && !player.isHidden && !player.isStealth && Math.abs(player.y - FLOOR_Y) < 4) {
    if (Math.random() < dt * 2.4) {
      emitSound(player.x, player.y - 4, 82, 0.75);
    }
  }

  // Update sound rings
  for (let i = soundRings.length - 1; i >= 0; i--) {
    const sr = soundRings[i];
    sr.r += dt * 115;
    sr.alpha = Math.max(0, 0.65 * (1 - sr.r / sr.maxR));
    if (sr.r >= sr.maxR) soundRings.splice(i, 1);
  }

  // Decay player noise over time
  playerNoise = Math.max(0, playerNoise - dt * (player.isMoving && !player.isStealth ? 14 : 42));

  // Movement & line-of-sight detection inside sentinel's scan cone (blocked when hidden)
  const sameLevel = Math.abs(player.y - sentinel.y) < 34;
  const dxPlayer = player.x - sentinel.x;
  const inFront = Math.sign(dxPlayer) === sentinel.facing || Math.abs(dxPlayer) < 26;
  const distPlayer = Math.abs(dxPlayer);
  const sightRange = player.isStealth ? 60 : player.isMoving ? 135 : 85;
  const inCone = !player.isHidden && sameLevel && inFront && distPlayer < sightRange;

  if (inCone) {
    const rate = player.isMoving ? 68 : 26;
    sentinelDetection = Math.min(100, sentinelDetection + rate * dt);
    sentinel.noiseX = Math.max(90, Math.min(WIDTH - 90, player.x));
    if (sentinelDetection >= 85) {
      sentinel.state = "alert";
      sentinel.stateTimer = 2.8;
      alertLevel = Math.min(100, alertLevel + dt * 22);
      if (statusTimer <= 0) showStatus("Sentinel spotted movement! Hide on a balcony.");
    } else if (sentinel.state === "patrol") {
      sentinel.state = "investigate";
      sentinel.stateTimer = 2.4;
    }
  } else {
    sentinelDetection = Math.max(0, sentinelDetection - dt * 24);
  }

  // Update sound-sensitive patrolling sentinel on the central walkway
  sentinel.bobPhase += dt * (sentinel.state === "alert" ? 8 : 4);
  if (sentinel.stateTimer > 0) {
    sentinel.stateTimer = Math.max(0, sentinel.stateTimer - dt);
    if (sentinel.stateTimer === 0) sentinel.state = "patrol";
  }

  if (sentinel.state === "patrol") {
    sentinel.patternTimer += dt;
    if (sentinel.pattern === "guard-center") {
      sentinel.x += sentinel.facing * sentinel.speed * 1.1 * dt;
      if (sentinel.x <= SHAFT_LEFT - 110) sentinel.facing = 1;
      if (sentinel.x >= SHAFT_RIGHT + 110) sentinel.facing = -1;
    } else if (sentinel.pattern === "dash-pause") {
      const cycle = sentinel.patternTimer % 2.4;
      const moveMult = cycle < 1.5 ? 1.55 : 0; // quick dash, then brief listen pause
      sentinel.x += sentinel.facing * sentinel.speed * moveMult * dt;
      if (sentinel.x <= 115) sentinel.facing = 1;
      if (sentinel.x >= WIDTH - 115) sentinel.facing = -1;
    } else {
      sentinel.x += sentinel.facing * sentinel.speed * dt;
      if (sentinel.x <= 115) sentinel.facing = 1;
      if (sentinel.x >= WIDTH - 115) sentinel.facing = -1;
    }
  } else {
    const dx = sentinel.noiseX - sentinel.x;
    if (Math.abs(dx) > 8) {
      sentinel.facing = Math.sign(dx);
      const spd = sentinel.state === "alert" ? sentinel.alertSpeed : sentinel.speed * 1.3;
      sentinel.x += sentinel.facing * spd * dt;
    }
  }

  // Player–Sentinel direct collision detection (when not hidden)
  if (!player.isHidden && Math.abs(player.y - sentinel.y) < 30 && Math.abs(player.x - sentinel.x) < 24) {
    const pushDir = player.x >= sentinel.x ? 1 : -1;
    player.x = Math.max(70, Math.min(WIDTH - 70, sentinel.x + pushDir * 38));
    player.vx = 0;
    player.targetX = null;
    alertLevel = Math.min(100, alertLevel + 35);
    score = Math.max(0, score - 50);
    sentinel.state = "alert";
    sentinel.stateTimer = 3.0;
    playTone(190, 0.18, "sawtooth", 0.05);
    if (statusTimer <= 0) showStatus("Sentinel collision! -50 pts • Use Shift/H to evade");
  }

  // Alert meter rises slowly when beam is far out of alignment or penumbra closes in
  let nearLockedGate = false;
  if (!isRestrictedUnlocked()) {
    for (const zone of RESTRICTED_ZONES) {
      if (Math.abs(player.y - zone.y) < 18 && Math.abs(player.x - zone.gateX) < 30) {
        nearLockedGate = true;
      }
    }
  }
  const targetAlert = nearLockedGate
    ? 85
    : hypsometer.calibrated
      ? 0
      : Math.max(0, (0.65 - hypsometer.lockQuality) * 110);
  alertLevel += (targetAlert - alertLevel) * Math.min(1, dt * (nearLockedGate ? 3.5 : 1.5));
  alertLevel = Math.max(0, Math.min(100, alertLevel));

  // Drift dust motes
  for (const mote of dustMotes) {
    mote.x += mote.vx * dt;
    mote.y += mote.vy * dt;
    if (mote.y < 40) mote.y = FLOOR_Y - 12;
    if (mote.x < 60) mote.x = WIDTH - 60;
    if (mote.x > WIDTH - 60) mote.x = 60;
  }
}

function drawSkyAndDome() {
  // Deep interior backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bgGrad.addColorStop(0, "#0b1020");
  bgGrad.addColorStop(0.55, "#111a2e");
  bgGrad.addColorStop(1, "#0a0f1c");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Open dome slit showing the night sky
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(355, 290);
  ctx.quadraticCurveTo(360, 48, SHAFT_X, 16);
  ctx.quadraticCurveTo(600, 48, 605, 290);
  ctx.closePath();
  ctx.clip();

  const skyGrad = ctx.createLinearGradient(0, 16, 0, 290);
  skyGrad.addColorStop(0, "#040714");
  skyGrad.addColorStop(0.65, "#0d1b38");
  skyGrad.addColorStop(1, "#182d52");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(340, 0, 280, 300);

  // Twinkling stars
  for (const star of stars) {
    const twinkle = 0.45 + 0.55 * Math.sin(elapsedTime * star.speed + star.phase);
    ctx.fillStyle = `rgba(235, 244, 255, ${twinkle.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle eclipsed moon peeking in the slit
  const moonX = 528;
  const moonY = 92;
  const glow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 64);
  glow.addColorStop(0, "rgba(255, 214, 150, 0.35)");
  glow.addColorStop(0.45, "rgba(255, 178, 102, 0.14)");
  glow.addColorStop(1, "rgba(255, 178, 102, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 64, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffe2ad";
  ctx.beginPath();
  ctx.arc(moonX, moonY, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#081226";
  ctx.beginPath();
  ctx.arc(moonX + 4, moonY - 1, 14.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Slit frame border
  ctx.strokeStyle = "#2b3b55";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(355, 290);
  ctx.quadraticCurveTo(360, 48, SHAFT_X, 16);
  ctx.quadraticCurveTo(600, 48, 605, 290);
  ctx.stroke();

  // Curved observatory dome ribs / arches
  ctx.strokeStyle = "#1c283e";
  ctx.lineWidth = 10;
  for (let i = 1; i <= 3; i++) {
    const spread = i * 115;
    ctx.beginPath();
    ctx.moveTo(SHAFT_X - spread - 90, FLOOR_Y);
    ctx.quadraticCurveTo(SHAFT_X - spread * 0.85, 65, SHAFT_X, 18);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(SHAFT_X + spread + 90, FLOOR_Y);
    ctx.quadraticCurveTo(SHAFT_X + spread * 0.85, 65, SHAFT_X, 18);
    ctx.stroke();
  }

  // Horizontal dome ring beams
  ctx.strokeStyle = "#233149";
  ctx.lineWidth = 6;
  const ringYs = [125, 240, 355];
  for (const ry of ringYs) {
    ctx.beginPath();
    ctx.moveTo(45, ry);
    ctx.lineTo(WIDTH - 45, ry);
    ctx.stroke();
  }
}

function drawTelescope() {
  ctx.save();
  ctx.translate(458, 222);
  ctx.rotate(-0.62);

  // Main brass-trimmed tube silhouette
  ctx.fillStyle = "#1a2538";
  ctx.fillRect(-130, -24, 240, 48);

  // Subtle top highlight
  ctx.fillStyle = "#2a3b56";
  ctx.fillRect(-130, -24, 240, 10);

  // Brass rings
  ctx.fillStyle = "#a67c44";
  ctx.fillRect(-118, -26, 12, 52);
  ctx.fillRect(-35, -26, 10, 52);
  ctx.fillRect(62, -26, 12, 52);
  ctx.fillRect(102, -28, 16, 56);

  // Eyepiece end
  ctx.fillStyle = "#111827";
  ctx.fillRect(-158, -11, 30, 22);
  ctx.fillStyle = "#c99b56";
  ctx.fillRect(-162, -13, 6, 26);

  ctx.restore();
}

function drawBackgroundDetails() {
  // Left & right side masonry walls
  ctx.fillStyle = "#0e1525";
  ctx.fillRect(0, 0, 52, HEIGHT);
  ctx.fillRect(WIDTH - 52, 0, 52, HEIGHT);

  ctx.strokeStyle = "#24324a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(52, 0);
  ctx.lineTo(52, HEIGHT);
  ctx.moveTo(WIDTH - 52, 0);
  ctx.lineTo(WIDTH - 52, HEIGHT);
  ctx.stroke();

  // Tall arched background windows/panels on lower sides
  const panelXs = [105, 195, WIDTH - 245, WIDTH - 155];
  for (const px of panelXs) {
    ctx.fillStyle = "#0a1222";
    ctx.strokeStyle = "#24324a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(px, 245, 54, 190, [27, 27, 0, 0]);
    ctx.fill();
    ctx.stroke();

    // Subtle interior mullions
    ctx.strokeStyle = "#1a263b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + 27, 245);
    ctx.lineTo(px + 27, 435);
    ctx.moveTo(px, 315);
    ctx.lineTo(px + 54, 315);
    ctx.moveTo(px, 375);
    ctx.lineTo(px + 54, 375);
    ctx.stroke();
  }

  // Warm brass wall sconces with ambient glow
  const sconces = [
    { x: 132, y: 185 },
    { x: 245, y: 295 },
    { x: WIDTH - 132, y: 185 },
    { x: WIDTH - 245, y: 295 },
    { x: 180, y: 405 },
    { x: WIDTH - 180, y: 405 },
  ];

  for (const s of sconces) {
    const flicker = 0.92 + Math.sin(elapsedTime * 5.2 + s.x) * 0.08;
    const rad = 58 * flicker;
    const lampGlow = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, rad);
    lampGlow.addColorStop(0, "rgba(255, 200, 110, 0.45)");
    lampGlow.addColorStop(0.5, "rgba(235, 145, 65, 0.14)");
    lampGlow.addColorStop(1, "rgba(235, 145, 65, 0)");
    ctx.fillStyle = lampGlow;
    ctx.beginPath();
    ctx.arc(s.x, s.y, rad, 0, Math.PI * 2);
    ctx.fill();

    // Fixture bracket
    ctx.fillStyle = "#b88948";
    ctx.fillRect(s.x - 5, s.y + 4, 10, 5);
    ctx.fillStyle = "#ffe5b0";
    ctx.beginPath();
    ctx.arc(s.x, s.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawVerticalShaft() {
  // Shaft interior cavity extending from upper dome down below the walkway
  const shaftGrad = ctx.createLinearGradient(SHAFT_LEFT, 0, SHAFT_RIGHT, 0);
  shaftGrad.addColorStop(0, "#080d18");
  shaftGrad.addColorStop(0.5, "#111c30");
  shaftGrad.addColorStop(1, "#080d18");
  ctx.fillStyle = shaftGrad;
  ctx.fillRect(SHAFT_LEFT, 165, SHAFT_WIDTH, HEIGHT - 165);

  // Soft vertical beam / hypsometer light column
  const pulse = 0.12 + 0.05 * Math.sin(elapsedTime * 1.8);
  const beamGrad = ctx.createLinearGradient(SHAFT_LEFT, 0, SHAFT_RIGHT, 0);
  beamGrad.addColorStop(0, "rgba(120, 190, 255, 0)");
  beamGrad.addColorStop(0.5, `rgba(145, 210, 255, ${pulse.toFixed(3)})`);
  beamGrad.addColorStop(1, "rgba(120, 190, 255, 0)");
  ctx.fillStyle = beamGrad;
  ctx.fillRect(SHAFT_LEFT, 165, SHAFT_WIDTH, HEIGHT - 165);

  // Heavy side guide rails
  ctx.fillStyle = "#2b3b55";
  ctx.fillRect(SHAFT_LEFT - 10, 165, 10, HEIGHT - 165);
  ctx.fillRect(SHAFT_RIGHT, 165, 10, HEIGHT - 165);

  // Inner metallic rail tracks
  ctx.fillStyle = "#4c6285";
  ctx.fillRect(SHAFT_LEFT + 6, 165, 4, HEIGHT - 165);
  ctx.fillRect(SHAFT_RIGHT - 10, 165, 4, HEIGHT - 165);

  // Depth / altitude graduation ticks along the shaft
  ctx.strokeStyle = "rgba(170, 200, 240, 0.25)";
  ctx.lineWidth = 1.5;
  for (let y = 185; y < HEIGHT; y += 22) {
    const isMajor = (y - 185) % 66 === 0;
    const tickLen = isMajor ? 14 : 7;
    ctx.beginPath();
    ctx.moveTo(SHAFT_LEFT + 12, y);
    ctx.lineTo(SHAFT_LEFT + 12 + tickLen, y);
    ctx.moveTo(SHAFT_RIGHT - 12, y);
    ctx.lineTo(SHAFT_RIGHT - 12 - tickLen, y);
    ctx.stroke();
  }

  // Central counterweight cable
  ctx.strokeStyle = "rgba(190, 210, 235, 0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(SHAFT_X, 165);
  ctx.lineTo(SHAFT_X, HEIGHT);
  ctx.stroke();

  // Elevation step target brackets & indicator lamps along the shaft
  for (let i = 0; i < shaft.steps.length; i++) {
    const step = shaft.steps[i];
    const isActive = !shaft.allComplete && i === shaft.activeIndex;
    const isDone = step.completed;

    // Subtle target band across shaft
    if (isActive) {
      const pulse = 0.12 + 0.08 * Math.sin(elapsedTime * 5);
      ctx.fillStyle = shaft.inZone
        ? "rgba(74, 222, 128, 0.24)"
        : `rgba(250, 204, 21, ${pulse.toFixed(3)})`;
      ctx.fillRect(SHAFT_LEFT + 10, step.y - 12, SHAFT_WIDTH - 20, 24);
    }

    // Target bracket markers on left & right rails
    ctx.strokeStyle = isDone
      ? "#4ade80"
      : isActive
        ? shaft.inZone
          ? "#4ade80"
          : "#facc15"
        : "rgba(148, 163, 184, 0.38)";
    ctx.lineWidth = isActive ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(SHAFT_LEFT + 10, step.y - 10);
    ctx.lineTo(SHAFT_LEFT + 22, step.y - 10);
    ctx.moveTo(SHAFT_LEFT + 10, step.y + 10);
    ctx.lineTo(SHAFT_LEFT + 22, step.y + 10);
    ctx.moveTo(SHAFT_RIGHT - 10, step.y - 10);
    ctx.lineTo(SHAFT_RIGHT - 22, step.y - 10);
    ctx.moveTo(SHAFT_RIGHT - 10, step.y + 10);
    ctx.lineTo(SHAFT_RIGHT - 22, step.y + 10);
    ctx.stroke();

    // Indicator lamp dot on outer right rail
    ctx.fillStyle = isDone
      ? "#4ade80"
      : isActive
        ? shaft.inZone
          ? "#86efac"
          : "#facc15"
        : "#334155";
    ctx.beginPath();
    ctx.arc(SHAFT_RIGHT + 18, step.y, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Step altitude label
    ctx.fillStyle = isDone
      ? "rgba(134, 239, 172, 0.9)"
      : isActive
        ? "rgba(253, 224, 71, 0.95)"
        : "rgba(148, 163, 184, 0.55)";
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(step.label, SHAFT_RIGHT + 28, step.y + 3.5);
  }

  // Split-lane divider & dual target mode (Level 2+)
  if (shaft.splitLanes) {
    // Vertical center divider rail
    ctx.fillStyle = "#334155";
    ctx.fillRect(SHAFT_X - 2, 165, 4, HEIGHT - 165);

    // Left lane target band (R/F)
    ctx.fillStyle = shaft.dualDone1 ? "rgba(74, 222, 128, 0.25)" : "rgba(250, 204, 21, 0.16)";
    ctx.fillRect(SHAFT_LEFT + 10, shaft.dualTargetY1 - 12, SHAFT_WIDTH / 2 - 12, 24);
    ctx.fillStyle = shaft.dualDone1 ? "#86efac" : "#fde047";
    ctx.font = "600 9px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("L [R/F]", SHAFT_LEFT - 14, shaft.dualTargetY1 + 3);

    // Right lane target band (T/G)
    ctx.fillStyle = shaft.dualDone2 ? "rgba(74, 222, 128, 0.25)" : "rgba(56, 189, 248, 0.18)";
    ctx.fillRect(SHAFT_X + 2, shaft.dualTargetY2 - 12, SHAFT_WIDTH / 2 - 12, 24);
    ctx.fillStyle = shaft.dualDone2 ? "#86efac" : "#7dd3fc";
    ctx.textAlign = "left";
    ctx.fillText("R [T/G]", SHAFT_RIGHT + 14, shaft.dualTargetY2 + 3);

    // Left lane capsule
    const c1X = SHAFT_LEFT + SHAFT_WIDTH * 0.25;
    ctx.fillStyle = "#273752";
    ctx.strokeStyle = shaft.dualDone1 ? "#4ade80" : "#b88948";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(c1X - 18, shaft.capsuleY - 14, 36, 28, 5);
    ctx.fill();
    ctx.stroke();

    // Right lane capsule
    const c2X = SHAFT_X + SHAFT_WIDTH * 0.25;
    ctx.fillStyle = "#273752";
    ctx.strokeStyle = shaft.dualDone2 ? "#4ade80" : "#38bdf8";
    ctx.beginPath();
    ctx.roundRect(c2X - 18, shaft.capsule2Y - 14, 36, 28, 5);
    ctx.fill();
    ctx.stroke();
  } else {
  // Controllable hypsometer capsule inside the shaft
  const capsuleY = shaft.capsuleY;
  ctx.fillStyle = "#273752";
  ctx.strokeStyle = shaft.inZone ? "#4ade80" : "#b88948";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(SHAFT_X - 24, capsuleY - 16, 48, 32, 6);
  ctx.fill();
  ctx.stroke();

  // Hold-to-detect progress ring when aligned in target zone
  if (shaft.inZone && !shaft.allComplete) {
    const progress = Math.min(1, shaft.holdTime / shaft.holdRequired);
    ctx.strokeStyle = "#4ade80";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(SHAFT_X, capsuleY, 12, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    ctx.stroke();
  }

  // Glowing sight glass on capsule
  ctx.fillStyle = shaft.inZone
    ? "rgba(74, 222, 128, 0.85)"
    : shaft.allComplete
      ? "rgba(250, 204, 21, 0.85)"
      : "rgba(130, 210, 255, 0.78)";
  ctx.beginPath();
  ctx.arc(SHAFT_X, capsuleY, 6, 0, Math.PI * 2);
  ctx.fill();
  }

  // Shaft arch header cap
  ctx.fillStyle = "#1d293f";
  ctx.fillRect(SHAFT_LEFT - 18, 152, SHAFT_WIDTH + 36, 18);
  ctx.fillStyle = "#a67c44";
  ctx.fillRect(SHAFT_LEFT - 18, 166, SHAFT_WIDTH + 36, 4);
}

function drawBalcony(startX, endX, y, railHeight) {
  const width = endX - startX;

  // Support brackets underneath
  ctx.strokeStyle = "#283750";
  ctx.lineWidth = 4;
  const bracketStep = 72;
  for (let x = startX + 24; x < endX - 16; x += bracketStep) {
    ctx.beginPath();
    ctx.moveTo(x, y + 12);
    ctx.lineTo(x, y + 36);
    ctx.stroke();
  }

  // Balcony deck platform
  ctx.fillStyle = "#24324a";
  ctx.fillRect(startX, y, width, 12);
  ctx.fillStyle = "#b88948";
  ctx.fillRect(startX, y, width, 3);

  // Railing top bar
  ctx.strokeStyle = "#52688a";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(startX, y - railHeight);
  ctx.lineTo(endX, y - railHeight);
  ctx.stroke();

  // Vertical balusters
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#3a4d6c";
  for (let x = startX + 8; x < endX; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, y - railHeight);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
}

function drawLadder(x, topY, bottomY) {
  ctx.strokeStyle = "#4b6080";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 10, topY);
  ctx.lineTo(x - 10, bottomY);
  ctx.moveTo(x + 10, topY);
  ctx.lineTo(x + 10, bottomY);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.strokeStyle = "#6c82a3";
  for (let y = topY + 12; y < bottomY; y += 16) {
    ctx.beginPath();
    ctx.moveTo(x - 10, y);
    ctx.lineTo(x + 10, y);
    ctx.stroke();
  }
}

function drawBalconies() {
  for (const level of BALCONY_LEVELS) {
    drawBalcony(52, level.leftEnd, level.y, level.railHeight);
    drawBalcony(level.rightStart, WIDTH - 52, level.y, level.railHeight);
  }

  // Ladders connecting levels
  drawLadder(230, 215, 332);
  drawLadder(WIDTH - 230, 215, 332);
  drawLadder(298, 332, FLOOR_Y);
  drawLadder(WIDTH - 298, 332, FLOOR_Y);
}

function drawCentralWalkway() {
  // Lower sub-floor chamber darkness
  ctx.fillStyle = "#080c15";
  ctx.fillRect(0, FLOOR_Y + 24, WIDTH, HEIGHT - (FLOOR_Y + 24));

  // Main walkway beam
  ctx.fillStyle = "#223047";
  ctx.fillRect(42, FLOOR_Y, WIDTH - 84, 24);

  // Brass top trim
  ctx.fillStyle = "#b88948";
  ctx.fillRect(42, FLOOR_Y, WIDTH - 84, 4);

  // Walkway deck grate pattern
  ctx.fillStyle = "#162033";
  for (let x = 60; x < WIDTH - 60; x += 28) {
    ctx.fillRect(x, FLOOR_Y + 9, 18, 8);
  }

  // Central bridge collar crossing the vertical shaft
  ctx.fillStyle = "#2b3d59";
  ctx.fillRect(SHAFT_LEFT - 14, FLOOR_Y - 2, SHAFT_WIDTH + 28, 28);
  ctx.fillStyle = "#d1a158";
  ctx.fillRect(SHAFT_LEFT - 14, FLOOR_Y - 2, SHAFT_WIDTH + 28, 4);

  // Instrument pedestals on the main walkway with rotatable emitter heads
  const umbraAngle = -0.95 + (hypsometer.umbra / 100) * 0.9;
  const penumbraAngle = -2.2 - (hypsometer.penumbra / 100) * 0.9;
  drawConsolePedestal(360, FLOOR_Y, umbraAngle, "UMBRA");
  drawConsolePedestal(WIDTH - 360, FLOOR_Y, penumbraAngle, "PENUMBRA");
  drawSwitch(hypsometer.switches.umbraAuto, "1");
  drawSwitch(hypsometer.switches.penumbraAuto, "2");

  // Support pillars beneath walkway
  ctx.fillStyle = "#141d2e";
  const pillarXs = [130, 280, WIDTH - 296, WIDTH - 146];
  for (const px of pillarXs) {
    ctx.fillRect(px, FLOOR_Y + 24, 16, HEIGHT - FLOOR_Y);
  }
}

// Restricted upper balcony maintenance zones (unlock when calibrated or all shaft steps complete)
const RESTRICTED_ZONES = [
  { id: "west-dome", label: "RESTRICTED", x: 52, endX: 158, y: 215, gateX: 158 },
  { id: "east-dome", label: "RESTRICTED", x: WIDTH - 158, endX: WIDTH - 52, y: 215, gateX: WIDTH - 158 },
];

function isRestrictedUnlocked() {
  return hypsometer.calibrated || shaft.allComplete;
}

// Player sprite hitbox dimensions (centered horizontally on player.x, bottom at player.y)
const PLAYER_HALF_W = 11;
const PLAYER_HEIGHT = 48;

function resolveCollisions(prevX, prevY) {
  // 1. Outer masonry walls
  const minX = 52 + PLAYER_HALF_W;
  const maxX = WIDTH - 52 - PLAYER_HALF_W;
  if (player.x < minX) {
    player.x = minX;
    player.vx = 0;
  } else if (player.x > maxX) {
    player.x = maxX;
    player.vx = 0;
  }

  // 2. Solid hypsometer console pedestals (UMBRA & PENUMBRA on main walkway)
  const devices = [
    { x: 360 - 18, y: FLOOR_Y - 36, w: 36, h: 36, name: "UMBRA device" },
    { x: WIDTH - 360 - 18, y: FLOOR_Y - 36, w: 36, h: 36, name: "PENUMBRA device" },
  ];
  for (const d of devices) {
    const pLeft = player.x - PLAYER_HALF_W;
    const pRight = player.x + PLAYER_HALF_W;
    const pTop = player.y - PLAYER_HEIGHT;
    const pBottom = player.y;

    const overlapX = pRight > d.x && pLeft < d.x + d.w;
    const overlapY = pBottom > d.y && pTop < d.y + d.h;
    if (overlapX && overlapY) {
      // Landing on top of a device when falling
      if (player.vy >= 0 && prevY <= d.y + 6) {
        player.y = d.y;
        player.vy = 0;
        player.isGrounded = true;
      } else if (prevX < d.x + d.w / 2) {
        player.x = d.x - PLAYER_HALF_W;
        player.vx = 0;
        player.targetX = null;
      } else {
        player.x = d.x + d.w + PLAYER_HALF_W;
        player.vx = 0;
        player.targetX = null;
      }
    }
  }

  // 3. Central vertical shaft rails above the main bridge deck
  if (player.y < FLOOR_Y - 8 && !player.isClimbing) {
    const railLeft = SHAFT_LEFT - 10;
    const railRight = SHAFT_RIGHT + 10;
    if (player.x + PLAYER_HALF_W > railLeft && player.x - PLAYER_HALF_W < railRight) {
      if (prevX <= SHAFT_X) {
        player.x = railLeft - PLAYER_HALF_W;
      } else {
        player.x = railRight + PLAYER_HALF_W;
      }
      player.vx = 0;
      player.targetX = null;
    }
  }

  // 4. Restricted upper balcony gates (when locked)
  clampToRestrictedZones();
}

function clampToRestrictedZones() {
  if (isRestrictedUnlocked()) return;
  for (const zone of RESTRICTED_ZONES) {
    if (Math.abs(player.y - zone.y) < 18) {
      if (zone.id === "west-dome" && player.x < zone.gateX + 10) {
        player.x = zone.gateX + 10;
        if (statusTimer <= 0) showStatus("Restricted zone locked — align beam or complete shaft steps");
      }
      if (zone.id === "east-dome" && player.x > zone.gateX - 10) {
        player.x = zone.gateX - 10;
        if (statusTimer <= 0) showStatus("Restricted zone locked — align beam or complete shaft steps");
      }
    }
  }
}

function drawRestrictedZones() {
  const unlocked = isRestrictedUnlocked();
  for (const zone of RESTRICTED_ZONES) {
    const w = zone.endX - zone.x;
    ctx.save();

    // Subtle shaded deck tint
    ctx.fillStyle = unlocked ? "rgba(74, 222, 128, 0.08)" : "rgba(239, 68, 68, 0.09)";
    ctx.fillRect(zone.x, zone.y - 44, w, 44);

    // Gate post & caution bar
    ctx.strokeStyle = unlocked ? "#4ade80" : "#f59e0b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(zone.gateX, zone.y);
    ctx.lineTo(zone.gateX, zone.y - (unlocked ? 12 : 42));
    ctx.stroke();

    // Status beacon at top of gate
    ctx.fillStyle = unlocked ? "#4ade80" : "#ef4444";
    ctx.beginPath();
    ctx.arc(zone.gateX, zone.y - (unlocked ? 14 : 44), 4, 0, Math.PI * 2);
    ctx.fill();

    // Small label
    ctx.fillStyle = unlocked ? "rgba(134, 239, 172, 0.85)" : "rgba(252, 165, 165, 0.82)";
    ctx.font = "600 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(unlocked ? "ACCESS OPEN" : "RESTRICTED", zone.x + w / 2, zone.y - 30);

    ctx.restore();
  }
}

function drawSwitch(sw, hotkey) {
  ctx.save();
  // Switch plate
  ctx.fillStyle = "#1e293b";
  ctx.strokeStyle = sw.on ? "#4ade80" : "#b88948";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(sw.x - 10, sw.y - 14, 20, 28, 4);
  ctx.fill();
  ctx.stroke();

  // Lever arm
  ctx.strokeStyle = sw.on ? "#86efac" : "#f59e0b";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sw.x, sw.y);
  ctx.lineTo(sw.x + (sw.on ? 4 : -4), sw.y + (sw.on ? -9 : 9));
  ctx.stroke();

  // Status LED dot
  ctx.fillStyle = sw.on ? "#4ade80" : "#64748b";
  ctx.beginPath();
  ctx.arc(sw.x, sw.y - 10, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Label below
  ctx.fillStyle = sw.on ? "rgba(134, 239, 172, 0.85)" : "rgba(180, 200, 225, 0.6)";
  ctx.font = "600 8px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${sw.label} [${hotkey}]`, sw.x, FLOOR_Y + 14);
  ctx.restore();
}

function drawConsolePedestal(x, floorY, angleRad, label) {
  ctx.fillStyle = "#1f2d42";
  ctx.fillRect(x - 16, floorY - 30, 32, 30);
  ctx.fillStyle = "#a67c44";
  ctx.fillRect(x - 18, floorY - 32, 36, 4);

  // Rotatable brass emitter head / lens
  ctx.save();
  ctx.translate(x, floorY - 36);
  ctx.rotate(angleRad);
  ctx.fillStyle = "#2b3d59";
  ctx.strokeStyle = "#d1a158";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-8, -7, 22, 14, 3);
  ctx.fill();
  ctx.stroke();

  // Glowing emitter lens tip
  ctx.fillStyle = hypsometer.calibrated ? "#facc15" : "#67c7ff";
  ctx.beginPath();
  ctx.arc(14, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Small illuminated base dial
  ctx.fillStyle = hypsometer.calibrated ? "#facc15" : "#67c7ff";
  ctx.beginPath();
  ctx.arc(x, floorY - 16, 4.5, 0, Math.PI * 2);
  ctx.fill();

  if (label) {
    ctx.fillStyle = "rgba(180, 200, 225, 0.65)";
    ctx.font = "600 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, x, floorY + 14);
  }
}

function drawPlayer() {
  const bob = player.isClimbing
    ? 0
    : player.isMoving && player.isGrounded
      ? Math.abs(Math.sin(player.walkCycle)) * 3.5
      : player.isGrounded
        ? Math.sin(elapsedTime * 2.5) * 0.9
        : 0;
  const x = player.x;
  const y = player.y - bob;

  ctx.save();
  ctx.translate(x, y);
  if (player.isHidden) {
    ctx.globalAlpha = 0.35;
  } else if (player.isStealth) {
    ctx.scale(1, 0.84);
  }

  // Soft lantern light aura around the player
  const auraRadius = 56 + player.interactPulse * 34;
  const aura = ctx.createRadialGradient(
    player.facing * 12,
    -24,
    2,
    player.facing * 12,
    -24,
    auraRadius
  );
  aura.addColorStop(0, "rgba(255, 215, 130, 0.34)");
  aura.addColorStop(0.55, "rgba(255, 175, 85, 0.1)");
  aura.addColorStop(1, "rgba(255, 175, 85, 0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(player.facing * 12, -24, auraRadius, 0, Math.PI * 2);
  ctx.fill();

  // Ground shadow when near floor/balcony
  if (player.isGrounded) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
    ctx.beginPath();
    ctx.ellipse(0, bob, 13, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.scale(player.facing, 1);

  // Legs
  const stride = player.isMoving && player.isGrounded
    ? Math.sin(player.walkCycle) * 6
    : player.isClimbing
      ? Math.sin(player.walkCycle) * 4
      : !player.isGrounded
        ? 3
        : 0;
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-3.5, -13);
  ctx.lineTo(-3.5 - stride, -1.5);
  ctx.moveTo(3.5, -13);
  ctx.lineTo(3.5 + stride, -1.5);
  ctx.stroke();

  // Boots
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(-6.5 - stride, -3, 7, 3.5);
  ctx.fillRect(0.5 + stride, -3, 7, 3.5);

  // Trailing scarf
  const scarfWave = Math.sin(elapsedTime * 6 + (player.isMoving ? 1.5 : 0)) * (player.isMoving ? 4 : 1.5);
  ctx.strokeStyle = "#d9a452";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-5, -31);
  ctx.quadraticCurveTo(-13, -29 + scarfWave, -18, -24 + scarfWave * 1.2);
  ctx.stroke();

  // Explorer coat / torso
  ctx.fillStyle = "#2f5f94";
  ctx.beginPath();
  ctx.roundRect(-9, -34, 18, 23, 5);
  ctx.fill();

  // Coat lapel / brass buttons
  ctx.fillStyle = "#1d3d63";
  ctx.fillRect(1, -32, 3, 19);
  ctx.fillStyle = "#e0b366";
  ctx.fillRect(1.5, -27, 2, 2);
  ctx.fillRect(1.5, -21, 2, 2);

  // Scarf collar
  ctx.fillStyle = "#d9a452";
  ctx.fillRect(-8, -34, 16, 4.5);

  // Arm holding brass lantern aiming slightly toward mouse
  const aimAngle = mouse.inside
    ? Math.atan2(mouse.y - (y - 24), (mouse.x - x) * player.facing)
    : 0;
  const clampedAim = Math.max(-0.55, Math.min(0.55, aimAngle));

  ctx.save();
  ctx.translate(4, -27);
  ctx.rotate(clampedAim);
  ctx.strokeStyle = "#3a6ea5";
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(10, 2);
  ctx.stroke();

  // Tiny handheld lantern
  ctx.fillStyle = "#b88948";
  ctx.fillRect(10, -2, 5, 7);
  ctx.fillStyle = "#ffe9b8";
  ctx.fillRect(11, 0, 3, 4);
  ctx.restore();

  // Head
  ctx.fillStyle = "#f1d2b6";
  ctx.beginPath();
  ctx.arc(0, -42, 7.5, 0, Math.PI * 2);
  ctx.fill();

  // Observatory cap / brim
  ctx.fillStyle = "#1e293b";
  ctx.beginPath();
  ctx.arc(0, -44, 7.8, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#b88948";
  ctx.fillRect(-8, -45, 19, 2.5);

  // Eye tracking mouse direction slightly
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.arc(3.2, -41.5, 1.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Target marker if click-to-move is active
  if (player.targetX !== null && !player.isClimbing) {
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 8);
    ctx.strokeStyle = `rgba(217, 164, 82, ${(0.45 + pulse * 0.4).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(player.targetX - 7, FLOOR_Y - 1);
    ctx.lineTo(player.targetX + 7, FLOOR_Y - 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(player.targetX, FLOOR_Y - 8 - pulse * 3, 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawMouseEffects() {
  for (const ripple of mouse.clickRipples) {
    ctx.strokeStyle = `rgba(235, 195, 120, ${ripple.alpha.toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, ripple.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (mouse.inside) {
    ctx.strokeStyle = "rgba(220, 235, 255, 0.32)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 9, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawDustMotes() {
  for (const mote of dustMotes) {
    ctx.fillStyle = `rgba(220, 232, 255, ${mote.alpha})`;
    ctx.beginPath();
    ctx.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHUD() {
  // Compact telemetry bar across top of observatory
  ctx.fillStyle = "rgba(8, 13, 24, 0.72)";
  ctx.fillRect(0, 0, WIDTH, 62);
  ctx.strokeStyle = "rgba(184, 137, 72, 0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 62);
  ctx.lineTo(WIDTH, 62);
  ctx.stroke();

  // Title & Current Level (left)
  ctx.fillStyle = "rgba(230, 236, 245, 0.9)";
  ctx.font = "600 13px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("ECLIPSE HYPSOMETER", 20, 24);

  ctx.fillStyle = "#facc15";
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.fillText(`LVL ${currentLevel}`, 182, 24);

  // Elevation Progress dots & label
  const doneCount = shaft.steps.filter((s) => s.completed).length;
  ctx.fillStyle = "rgba(180, 200, 225, 0.8)";
  ctx.font = "500 11px system-ui, sans-serif";
  ctx.fillText(`ELEVATION ${doneCount}/${shaft.steps.length}`, 20, 47);
  for (let i = 0; i < shaft.steps.length; i++) {
    const step = shaft.steps[i];
    const cx = 114 + i * 16;
    ctx.fillStyle = step.completed
      ? "#4ade80"
      : !shaft.allComplete && i === shaft.activeIndex
        ? "#facc15"
        : "#334155";
    ctx.beginPath();
    ctx.arc(cx, 43, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Alignment Accuracy readout (center-left)
  const accPct = Math.round(hypsometer.lockQuality * 100);
  ctx.fillStyle = "rgba(180, 200, 225, 0.78)";
  ctx.font = "500 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("ALIGNMENT", 360, 22);
  ctx.fillStyle = hypsometer.calibrated ? "#4ade80" : "#7dd3fc";
  ctx.font = "700 16px system-ui, sans-serif";
  ctx.fillText(`${accPct}%`, 360, 46);

  // Mission Countdown Timer (center)
  const mins = Math.floor(levelTimeLeft / 60);
  const secs = Math.floor(levelTimeLeft % 60);
  const timeStr = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  ctx.fillStyle = "rgba(180, 200, 225, 0.78)";
  ctx.font = "500 11px system-ui, sans-serif";
  ctx.fillText("TIME LEFT", WIDTH / 2, 22);
  ctx.fillStyle = levelTimeLeft <= 15 ? "#ef4444" : levelTimeLeft <= 30 ? "#facc15" : "#e6ecf5";
  ctx.font = "700 16px system-ui, sans-serif";
  ctx.fillText(timeStr, WIDTH / 2, 46);

  // Alert Meter bar (center-right)
  const alertX = 555;
  const alertW = 110;
  ctx.fillStyle = "rgba(180, 200, 225, 0.78)";
  ctx.font = "500 11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`ALERT ${Math.round(alertLevel)}%`, alertX, 22);

  ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
  ctx.strokeStyle = "rgba(100, 116, 139, 0.5)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(alertX, 32, alertW, 12, 4);
  ctx.fill();
  ctx.stroke();

  const alertColor = alertLevel >= 70 ? "#ef4444" : alertLevel >= 35 ? "#f59e0b" : "#4ade80";
  const fillW = (alertLevel / 100) * alertW;
  if (fillW > 2) {
    ctx.fillStyle = alertColor;
    ctx.beginPath();
    ctx.roundRect(alertX, 32, fillW, 12, 4);
    ctx.fill();
  }

  // Compact controls hint & Score (right)
  ctx.fillStyle = "#facc15";
  ctx.font = "700 12px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`SCORE: ${score}`, WIDTH - 20, 22);

  ctx.fillStyle = "rgba(170, 190, 215, 0.65)";
  ctx.font = "500 10px system-ui, sans-serif";
  ctx.fillText("A/D: Move • W/S: Climb • R/F: Shaft • N: Next Lvl", WIDTH - 20, 44);

  // Tutorial objective banner (just below the top telemetry HUD)
  if (tutorial.active) {
    const objText = getTutorialObjective();
    const bannerW = 470;
    const bx = WIDTH / 2 - bannerW / 2;
    const by = 68;
    ctx.fillStyle = tutorial.completed
      ? "rgba(20, 83, 45, 0.88)"
      : "rgba(15, 23, 42, 0.84)";
    ctx.strokeStyle = tutorial.completed
      ? "rgba(74, 222, 128, 0.85)"
      : "rgba(250, 204, 21, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, bannerW, 24, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = tutorial.completed ? "#bbf7d0" : "#fef08a";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(objText, WIDTH / 2, by + 16);
  }

  if (statusTimer > 0 && statusMessage) {
    const alpha = Math.min(1, statusTimer * 1.2);
    ctx.fillStyle = `rgba(17, 24, 39, ${(alpha * 0.9).toFixed(2)})`;
    ctx.strokeStyle = `rgba(184, 137, 72, ${(alpha * 0.9).toFixed(2)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(WIDTH / 2 - 190, 98, 380, 28, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = `rgba(255, 232, 185, ${alpha.toFixed(2)})`;
    ctx.font = "500 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(statusMessage, WIDTH / 2, 116);
  }
}

function drawUmbraPenumbraBeam() {
  const topX = 528;
  const topY = 92;
  const umbraOffset = (hypsometer.umbra - 50) * 1.8;
  const penumbraSpread = 28 + hypsometer.penumbra * 0.72;
  const baseCenterX = SHAFT_X + umbraOffset;
  const bottomY = FLOOR_Y;

  ctx.save();

  // Outer Penumbra soft shadow/light cone
  const penGrad = ctx.createLinearGradient(topX, topY, baseCenterX, bottomY);
  if (hypsometer.calibrated) {
    penGrad.addColorStop(0, "rgba(255, 225, 145, 0.22)");
    penGrad.addColorStop(1, "rgba(110, 220, 255, 0.16)");
  } else {
    penGrad.addColorStop(0, "rgba(170, 195, 240, 0.14)");
    penGrad.addColorStop(1, "rgba(90, 130, 200, 0.06)");
  }
  ctx.fillStyle = penGrad;
  ctx.beginPath();
  ctx.moveTo(topX - 18, topY);
  ctx.lineTo(topX + 18, topY);
  ctx.lineTo(baseCenterX + penumbraSpread, bottomY);
  ctx.lineTo(baseCenterX - penumbraSpread, bottomY);
  ctx.closePath();
  ctx.fill();

  // Inner Umbra core cone
  const umbraSpread = Math.max(10, penumbraSpread * 0.36);
  const umbGrad = ctx.createLinearGradient(topX, topY, baseCenterX, bottomY);
  if (hypsometer.calibrated) {
    umbGrad.addColorStop(0, "rgba(255, 210, 115, 0.34)");
    umbGrad.addColorStop(1, "rgba(130, 225, 255, 0.28)");
  } else {
    umbGrad.addColorStop(0, "rgba(12, 20, 38, 0.42)");
    umbGrad.addColorStop(1, "rgba(20, 36, 66, 0.18)");
  }
  ctx.fillStyle = umbGrad;
  ctx.beginPath();
  ctx.moveTo(topX - 7, topY);
  ctx.lineTo(topX + 7, topY);
  ctx.lineTo(baseCenterX + umbraSpread, bottomY);
  ctx.lineTo(baseCenterX - umbraSpread, bottomY);
  ctx.closePath();
  ctx.fill();

  // Guide laser lines connecting left/right console pedestals to the shaft capsule
  const capsuleY = shaft.capsuleY;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = hypsometer.calibrated
    ? "rgba(255, 215, 120, 0.6)"
    : "rgba(103, 199, 255, 0.35)";
  ctx.beginPath();
  ctx.moveTo(360, FLOOR_Y - 18);
  ctx.lineTo(SHAFT_X - 24, capsuleY);
  ctx.moveTo(WIDTH - 360, FLOOR_Y - 18);
  ctx.lineTo(SHAFT_X + 24, capsuleY);
  ctx.stroke();

  ctx.restore();
}

function drawHypsometerSlider(name, label, value, target, accentColor) {
  const s = hypsometer.sliders[name];

  // Track background
  ctx.fillStyle = "rgba(10, 16, 28, 0.85)";
  ctx.strokeStyle = "rgba(110, 140, 185, 0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(s.x, s.y, s.w, s.h, 6);
  ctx.fill();
  ctx.stroke();

  // Target alignment zone marker
  const targetX = s.x + (target / 100) * s.w;
  ctx.fillStyle = "rgba(255, 214, 120, 0.55)";
  ctx.fillRect(targetX - 3, s.y - 3, 6, s.h + 6);

  // Active fill
  const fillW = (value / 100) * s.w;
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.roundRect(s.x, s.y, Math.max(6, fillW), s.h, 6);
  ctx.fill();

  // Knob handle
  const knobX = s.x + fillW;
  ctx.fillStyle = "#f1f5f9";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(knobX, s.y + s.h / 2, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Label above slider
  ctx.fillStyle = "rgba(225, 235, 248, 0.88)";
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(label, s.x, s.y - 8);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(180, 200, 225, 0.78)";
  ctx.fillText(`${Math.round(value)}%`, s.x + s.w, s.y - 8);
}

function drawHypsometerPanel() {
  drawHypsometerSlider(
    "umbra",
    "UMBRA ALIGNMENT (Q / E)",
    hypsometer.umbra,
    hypsometer.targetUmbra,
    "rgba(103, 199, 255, 0.65)"
  );
  drawHypsometerSlider(
    "penumbra",
    "PENUMBRA FOCUS (Z / C)",
    hypsometer.penumbra,
    hypsometer.targetPenumbra,
    "rgba(235, 175, 85, 0.7)"
  );

  // Level 1 Safe Interact & Movement tip line
  ctx.fillStyle = "rgba(180, 200, 225, 0.7)";
  ctx.font = "500 10px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(
    "SAFE INTERACT: Avoid locked amber gates • Wait for green ACCESS OPEN",
    WIDTH / 2,
    HEIGHT - 58
  );

  // Center lock status badge
  const pct = Math.round(hypsometer.lockQuality * 100);
  const badgeColor = hypsometer.calibrated ? "#facc15" : "#7dd3fc";
  ctx.fillStyle = "rgba(10, 16, 28, 0.85)";
  ctx.strokeStyle = hypsometer.calibrated ? "rgba(250, 204, 21, 0.8)" : "rgba(100, 130, 175, 0.5)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(WIDTH / 2 - 86, HEIGHT - 50, 172, 30, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = badgeColor;
  ctx.font = "600 12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(
    hypsometer.calibrated ? `LOCKED  •  ${pct}%` : `ALIGNMENT  •  ${pct}%`,
    WIDTH / 2,
    HEIGHT - 31
  );
}

function drawSentinel() {
  // Draw expanding sound rings first
  for (const sr of soundRings) {
    ctx.strokeStyle = `rgba(125, 211, 252, ${sr.alpha.toFixed(2)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sr.x, sr.y, sr.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const bob = Math.sin(sentinel.bobPhase) * 2.5;
  const sx = sentinel.x;
  const sy = sentinel.y - 26 + bob;

  ctx.save();
  ctx.translate(sx, sy);

  // Subtle acoustic scan cone
  const coneColor =
    sentinel.state === "alert"
      ? "rgba(239, 68, 68, 0.22)"
      : sentinel.state === "investigate"
        ? "rgba(245, 158, 11, 0.16)"
        : "rgba(103, 199, 255, 0.11)";
  ctx.fillStyle = coneColor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(sentinel.facing * 95, -28);
  ctx.lineTo(sentinel.facing * 95, 26);
  ctx.closePath();
  ctx.fill();

  // Drone / automaton chassis
  ctx.fillStyle = "#1e293b";
  ctx.strokeStyle =
    sentinel.state === "alert"
      ? "#ef4444"
      : sentinel.state === "investigate"
        ? "#f59e0b"
        : "#64748b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-14, -12, 28, 22, 6);
  ctx.fill();
  ctx.stroke();

  // Glowing acoustic sensor eye
  ctx.fillStyle =
    sentinel.state === "alert"
      ? "#ef4444"
      : sentinel.state === "investigate"
        ? "#facc15"
        : "#38bdf8";
  ctx.beginPath();
  ctx.arc(sentinel.facing * 6, -1, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Small detection bar above sentinel when actively detecting player
  if (sentinelDetection > 5) {
    const bw = 34;
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(-bw / 2, -22, bw, 4);
    ctx.fillStyle = sentinelDetection >= 85 ? "#ef4444" : "#facc15";
    ctx.fillRect(-bw / 2, -22, (sentinelDetection / 100) * bw, 4);
  }

  // Small state indicator above sentinel
  if (sentinel.state !== "patrol") {
    ctx.fillStyle = sentinel.state === "alert" ? "#fca5a5" : "#fde047";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(sentinel.state === "alert" ? "!" : "?", 0, -28);
  }

  ctx.restore();
}

function drawCreepingPenumbra() {
  const shadowW = WIDTH * 0.5 * penumbraFront.coverage;
  if (shadowW <= 2) return;

  ctx.save();

  // Left creeping shadow veil
  const leftGrad = ctx.createLinearGradient(0, 0, shadowW + 48, 0);
  leftGrad.addColorStop(0, "rgba(4, 7, 16, 0.78)");
  leftGrad.addColorStop(0.75, "rgba(10, 14, 28, 0.48)");
  leftGrad.addColorStop(0.92, "rgba(217, 119, 6, 0.14)");
  leftGrad.addColorStop(1, "rgba(217, 119, 6, 0)");
  ctx.fillStyle = leftGrad;
  ctx.fillRect(0, 62, shadowW + 48, HEIGHT - 62);

  // Right creeping shadow veil
  const rightGrad = ctx.createLinearGradient(WIDTH, 0, WIDTH - shadowW - 48, 0);
  rightGrad.addColorStop(0, "rgba(4, 7, 16, 0.78)");
  rightGrad.addColorStop(0.75, "rgba(10, 14, 28, 0.48)");
  rightGrad.addColorStop(0.92, "rgba(217, 119, 6, 0.14)");
  rightGrad.addColorStop(1, "rgba(217, 119, 6, 0)");
  ctx.fillStyle = rightGrad;
  ctx.fillRect(WIDTH - shadowW - 48, 62, shadowW + 48, HEIGHT - 62);

  ctx.restore();
}

function drawEndScreen() {
  if (gameState === "playing") return;

  ctx.save();
  ctx.fillStyle = "rgba(4, 8, 18, 0.78)";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const isWin = gameState === "win";
  const accent = isWin ? "#4ade80" : "#ef4444";

  ctx.fillStyle = "rgba(15, 23, 42, 0.96)";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(WIDTH / 2 - 200, HEIGHT / 2 - 110, 400, 220, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = "700 28px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(isWin ? "CALIBRATION COMPLETE" : "MISSION FAILED", WIDTH / 2, HEIGHT / 2 - 58);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "500 14px system-ui, sans-serif";
  ctx.fillText(endReason, WIDTH / 2, HEIGHT / 2 - 22);

  ctx.fillStyle = "#facc15";
  ctx.font = "700 20px system-ui, sans-serif";
  ctx.fillText(`FINAL SCORE: ${score}`, WIDTH / 2, HEIGHT / 2 + 18);

  // Restart button visual
  ctx.fillStyle = isWin ? "rgba(34, 197, 94, 0.22)" : "rgba(239, 68, 68, 0.22)";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(WIDTH / 2 - 115, HEIGHT / 2 + 46, 230, 38, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#f8fafc";
  ctx.font = "600 14px system-ui, sans-serif";
  ctx.fillText("Click or Press Enter to Restart", WIDTH / 2, HEIGHT / 2 + 70);
  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);

  drawSkyAndDome();
  drawTelescope();
  drawBackgroundDetails();
  drawVerticalShaft();
  drawUmbraPenumbraBeam();
  drawBalconies();
  drawRestrictedZones();
  drawCentralWalkway();
  drawSentinel();
  drawPlayer();
  drawDustMotes();
  drawCreepingPenumbra();
  drawMouseEffects();
  drawHUD();
  drawHypsometerPanel();
  drawEndScreen();
}

function gameLoop(timestamp) {
  if (!lastTime) {
    lastTime = timestamp;
  }

  const deltaTime = Math.min((timestamp - lastTime) / 1000, 0.1);
  lastTime = timestamp;

  update(deltaTime);
  render();

  animationFrameId = requestAnimationFrame(gameLoop);
}

function start() {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
  }
  lastTime = 0;
  animationFrameId = requestAnimationFrame(gameLoop);
}

start();
