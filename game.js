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

// Player on the central walkway
const player = {
  x: 265,
  y: FLOOR_Y,
  speed: 170,
  facing: 1,
  walkCycle: 0,
  isMoving: false,
};

const keys = {
  left: false,
  right: false,
};

window.addEventListener("keydown", (e) => {
  if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = true;
  if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = true;
});

window.addEventListener("keyup", (e) => {
  if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = false;
  if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = false;
});

let lastTime = 0;
let elapsedTime = 0;
let animationFrameId = null;

function update(dt) {
  elapsedTime += dt;

  // Player movement along central walkway
  let dir = 0;
  if (keys.left) dir -= 1;
  if (keys.right) dir += 1;

  if (dir !== 0) {
    player.x += dir * player.speed * dt;
    player.facing = dir;
    player.isMoving = true;
    player.walkCycle += dt * 10;
  } else {
    player.isMoving = false;
  }

  // Clamp inside observatory walls
  player.x = Math.max(76, Math.min(WIDTH - 76, player.x));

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

  // Animated hypsometer capsule drifting slowly inside the shaft
  const capsuleY = 265 + Math.sin(elapsedTime * 0.55) * 48;
  ctx.fillStyle = "#273752";
  ctx.strokeStyle = "#b88948";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(SHAFT_X - 24, capsuleY - 16, 48, 32, 6);
  ctx.fill();
  ctx.stroke();

  // Glowing sight glass on capsule
  ctx.fillStyle = "rgba(130, 210, 255, 0.7)";
  ctx.beginPath();
  ctx.arc(SHAFT_X, capsuleY, 6, 0, Math.PI * 2);
  ctx.fill();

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

  // Instrument pedestals on the main walkway
  drawConsolePedestal(360, FLOOR_Y);
  drawConsolePedestal(WIDTH - 360, FLOOR_Y);

  // Support pillars beneath walkway
  ctx.fillStyle = "#141d2e";
  const pillarXs = [130, 280, WIDTH - 296, WIDTH - 146];
  for (const px of pillarXs) {
    ctx.fillRect(px, FLOOR_Y + 24, 16, HEIGHT - FLOOR_Y);
  }
}

function drawConsolePedestal(x, floorY) {
  ctx.fillStyle = "#1f2d42";
  ctx.fillRect(x - 16, floorY - 30, 32, 30);
  ctx.fillStyle = "#a67c44";
  ctx.fillRect(x - 18, floorY - 32, 36, 4);

  // Small illuminated dial
  ctx.fillStyle = "#67c7ff";
  ctx.beginPath();
  ctx.arc(x, floorY - 18, 5, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayer() {
  const bob = player.isMoving ? Math.abs(Math.sin(player.walkCycle)) * 3 : Math.sin(elapsedTime * 2.5) * 0.8;
  const x = player.x;
  const y = player.y - bob;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(player.facing, 1);

  // Ground shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.beginPath();
  ctx.ellipse(0, bob, 11, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  const stride = player.isMoving ? Math.sin(player.walkCycle) * 5 : 0;
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-3, -12);
  ctx.lineTo(-3 - stride, -1);
  ctx.moveTo(3, -12);
  ctx.lineTo(3 + stride, -1);
  ctx.stroke();

  // Coat / torso
  ctx.fillStyle = "#3a6ea5";
  ctx.beginPath();
  ctx.roundRect(-8, -32, 16, 22, 4);
  ctx.fill();

  // Brass scarf accent
  ctx.fillStyle = "#d9a452";
  ctx.fillRect(-7, -32, 14, 4);

  // Head
  ctx.fillStyle = "#f1d2b6";
  ctx.beginPath();
  ctx.arc(0, -40, 7, 0, Math.PI * 2);
  ctx.fill();

  // Eye
  ctx.fillStyle = "#111827";
  ctx.beginPath();
  ctx.arc(3, -41, 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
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
  ctx.fillStyle = "rgba(230, 236, 245, 0.72)";
  ctx.font = "500 13px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("ECLIPSE HYPSOMETER  •  OBSERVATORY DECK", 22, 28);

  ctx.fillStyle = "rgba(170, 190, 215, 0.6)";
  ctx.textAlign = "right";
  ctx.fillText("Move: A / D or ← / →", WIDTH - 22, 28);
}

function render() {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);

  drawSkyAndDome();
  drawTelescope();
  drawBackgroundDetails();
  drawVerticalShaft();
  drawBalconies();
  drawCentralWalkway();
  drawPlayer();
  drawDustMotes();
  drawHUD();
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
