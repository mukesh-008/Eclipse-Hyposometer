const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

let lastTime = 0;
let elapsedTime = 0;
let animationFrameId = null;

function update(deltaTime) {
  elapsedTime += deltaTime;
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Background
  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Placeholder title text
  ctx.fillStyle = "#e6ecf5";
  ctx.font = "600 28px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Eclipse Hypsometer", canvas.width / 2, canvas.height / 2 - 16);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText(
    `Game loop running • ${elapsedTime.toFixed(1)}s`,
    canvas.width / 2,
    canvas.height / 2 + 20
  );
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
