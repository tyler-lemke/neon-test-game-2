import { BUILD_ITEMS, BUILD_ORDER, CANVAS_H, CANVAS_W } from "./constants.js";
import { loadAllAssets } from "./sprites.js";
import { audio } from "./audio.js";
import { InputManager, detectTouchCapability } from "./input.js";
import { SnowbrawlEngine } from "./engine.js";
import { SnowbrawlRenderer } from "./renderer.js";

const canvas = document.getElementById("game-canvas");
canvas.width = CANVAS_W;
canvas.height = CANVAS_H;

const dom = {
  // Screens
  titleOverlay: document.getElementById("title-overlay"),
  pauseOverlay: document.getElementById("pause-overlay"),
  gameoverOverlay: document.getElementById("gameover-overlay"),
  victoryOverlay: document.getElementById("victory-overlay"),
  // Mode buttons
  modeArcadeBtn: document.getElementById("mode-arcade"),
  modeClassicBtn: document.getElementById("mode-classic"),
  playBtn: document.getElementById("btn-play"),
  resumeBtn: document.getElementById("btn-resume"),
  pauseTitleBtn: document.getElementById("btn-pause-title"),
  retryBtn: document.getElementById("btn-retry"),
  gameoverTitleBtn: document.getElementById("btn-gameover-title"),
  endlessBtn: document.getElementById("btn-endless"),
  victoryTitleBtn: document.getElementById("btn-victory-title"),
  // Top HUD
  heartsWrap: document.getElementById("hud-hearts"),
  waveVal: document.getElementById("hud-wave"),
  phaseBadge: document.getElementById("hud-phase"),
  timerVal: document.getElementById("hud-timer"),
  snowVal: document.getElementById("hud-snow"),
  scoreVal: document.getElementById("hud-score"),
  bestVal: document.getElementById("hud-best"),
  touchBtn: document.getElementById("btn-touch"),
  muteBtn: document.getElementById("btn-mute"),
  pauseBtn: document.getElementById("btn-pause"),
  // On-screen touch controls
  touchControls: document.getElementById("touch-controls"),
  touchJoystick: document.getElementById("touch-joystick"),
  touchStickKnob: document.getElementById("touch-stick-knob"),
  touchThrowBtn: document.getElementById("btn-touch-throw"),
  touchThrowTitle: document.getElementById("touch-throw-title"),
  touchThrowSub: document.getElementById("touch-throw-sub"),
  // Bottom Fort Toolbar
  buildToolbar: document.getElementById("build-toolbar"),
  buildCards: BUILD_ORDER.map((id) => document.getElementById(`build-${id}`)),
  refundBtn: document.getElementById("build-refund"),
  startWaveBtn: document.getElementById("btn-start-wave"),
  combatTip: document.getElementById("combat-tip"),
  // End-screen stats
  goWave: document.getElementById("go-wave"),
  goKOs: document.getElementById("go-kos"),
  goScore: document.getElementById("go-score"),
  goBest: document.getElementById("go-best"),
  vicKOs: document.getElementById("vic-kos"),
  vicScore: document.getElementById("vic-score"),
  vicBest: document.getElementById("vic-best"),
  titleBest: document.getElementById("title-best"),
};

const engine = new SnowbrawlEngine();
const input = new InputManager(canvas);

let renderer = null;
let spritesLoaded = false;
let loadedSpriteKeys = [];
let loadedSheetKeys = [];
let totalSheetFrames = 0;

// Auto-enable Touch Mode on iPad/tablets/phones; user can also toggle manually anytime!
let touchMode = detectTouchCapability();
let touchModeManuallyDisabled = false;

function setTouchMode(enabled, manual = false) {
  touchMode = Boolean(enabled);
  if (manual) {
    touchModeManuallyDisabled = !touchMode;
  }
  document.body.classList.toggle("touch-mode", touchMode);
  syncHud();
}

function syncHud() {
  const s = engine;

  // Overlays
  dom.titleOverlay.classList.toggle("hidden", s.screen !== "title");
  dom.pauseOverlay.classList.toggle("hidden", !(s.screen === "playing" && s.paused));
  dom.gameoverOverlay.classList.toggle("hidden", s.screen !== "gameover");
  dom.victoryOverlay.classList.toggle("hidden", s.screen !== "victory");

  // Touch Mode HUD & On-screen controls visibility
  document.body.classList.toggle("touch-mode", touchMode);
  dom.touchBtn.textContent = touchMode ? "TOUCH: ON" : "TOUCH: OFF";
  dom.touchBtn.setAttribute("aria-pressed", String(touchMode));
  dom.touchBtn.classList.toggle("active-toggle", touchMode);

  const showTouchPad = touchMode && s.screen === "playing" && !s.paused;
  dom.touchControls.classList.toggle("hidden", !showTouchPad);

  if (showTouchPad) {
    const isPrep = s.phase === "prep";
    dom.touchThrowBtn.classList.toggle("prep-mode", isPrep);
    dom.touchThrowBtn.classList.toggle("charging", !isPrep && s.charging);
    if (isPrep) {
      dom.touchThrowTitle.textContent = s.refundMode ? "REFUND" : "PLACE";
      dom.touchThrowSub.textContent = s.refundMode ? "OR TAP TILE" : "OR TAP GRID";
    } else if (s.charging && s.chargeTime >= 0.42) {
      dom.touchThrowTitle.textContent = "MEGA!";
      dom.touchThrowSub.textContent = "RELEASE!";
    } else {
      dom.touchThrowTitle.textContent = "THROW";
      dom.touchThrowSub.textContent = "HOLD = MEGA";
    }
  }

  // Mode toggle highlight
  dom.modeArcadeBtn.classList.toggle("active", s.mode === "arcade");
  dom.modeClassicBtn.classList.toggle("active", s.mode === "classic1999");

  // Title best score
  dom.titleBest.textContent = String(s.highScore);

  // Hearts rendered using our generated pixel heart sprite
  const heartsHtml = [];
  for (let i = 0; i < s.player.maxHp; i++) {
    const filled = i < s.player.hp;
    heartsHtml.push(
      `<img class="hud-heart ${filled ? "full" : "empty"}" src="./assets/sprites/ui_heart.png" alt="${
        filled ? "Heart" : "Lost heart"
      }" />`
    );
  }
  dom.heartsWrap.innerHTML = heartsHtml.join("");

  dom.waveVal.textContent = String(s.wave);
  dom.snowVal.textContent = String(s.snowPoints);
  dom.scoreVal.textContent = String(s.score);
  dom.bestVal.textContent = String(s.highScore);

  if (s.phase === "prep") {
    dom.phaseBadge.textContent = "PREP PHASE";
    dom.phaseBadge.className = "phase-badge prep";
    dom.timerVal.textContent = `${Math.ceil(s.prepTimer)}s`;
    dom.startWaveBtn.classList.remove("hidden");
    dom.combatTip.textContent = touchMode
      ? s.refundMode
        ? "REFUND MODE: Tap any placed structure to get 100% Snow back!"
        : "TAP any grid tile to build • Tap REFUND to remove • Tap FIGHT!"
      : s.refundMode
        ? "REFUND MODE: Click any structure to refund 100% Snow Points!"
        : "CLICK/SPACE: Place • RIGHT-CLICK/X: Refund • ENTER: Fight";
  } else if (s.phase === "combat") {
    dom.phaseBadge.textContent = s.enemies.some((e) => e.isBoss) ? "BOSS FIGHT!" : "SNOWBRAWL!";
    dom.phaseBadge.className = "phase-badge combat";
    const remaining =
      s.enemies.length + s.spawnQueue.filter((item) => !item.spawned).length;
    dom.timerVal.textContent = `${remaining} LEFT`;
    dom.startWaveBtn.classList.add("hidden");
    dom.combatTip.textContent =
      s.player.goldRockTimer > 0
        ? `GOLD ROCKS (${s.player.goldRockTimer.toFixed(1)}s)! HOLD FIRE FOR RAPID MEGA BALLS!`
        : touchMode
          ? "STICK: Move • TAP/HOLD field to aim & throw • THROW btn auto-aims!"
          : "WASD/ARROWS: Move • CLICK/SPACE: Throw (Hold = Mega Rock!)";
  } else {
    dom.phaseBadge.textContent = "WAVE CLEAR!";
    dom.phaseBadge.className = "phase-badge clear";
    dom.timerVal.textContent = "NICE!";
    dom.startWaveBtn.classList.add("hidden");
    dom.combatTip.textContent = "Grab Hot Cocoa or Golden Rocks before the next wave!";
  }

  // Build cards & Refund card state
  const canBuild = s.screen === "playing" && s.phase === "prep";
  BUILD_ORDER.forEach((id, idx) => {
    const btn = dom.buildCards[idx];
    const item = BUILD_ITEMS[id];
    const selected = !s.refundMode && s.selectedBuild === id;
    const affordable = s.snowPoints >= item.cost;
    btn.classList.toggle("selected", selected);
    btn.classList.toggle("unaffordable", !affordable);
    btn.disabled = !canBuild;
  });

  dom.refundBtn.classList.toggle("selected", s.refundMode);
  dom.refundBtn.disabled = !canBuild;

  dom.muteBtn.textContent = audio.muted ? "SFX: OFF" : "SFX: ON";
  dom.pauseBtn.textContent = s.paused ? "RESUME" : "PAUSE";

  // End screens
  if (s.screen === "gameover") {
    dom.goWave.textContent = String(s.wave);
    dom.goKOs.textContent = String(s.kidsDefeated);
    dom.goScore.textContent = String(s.score);
    dom.goBest.textContent = String(s.highScore);
  }
  if (s.screen === "victory") {
    dom.vicKOs.textContent = String(s.kidsDefeated);
    dom.vicScore.textContent = String(s.score);
    dom.vicBest.textContent = String(s.highScore);
  }
}

// Wire input callbacks
input.onPrimaryDown = (src) => engine.handlePrimaryDown(src, input);
input.onPrimaryUp = (src) => engine.handlePrimaryUp(src, input);
input.onSecondaryClick = () => engine.handleSecondaryAction(input);
input.onRefundKey = () => engine.handleSecondaryAction(input);
input.onSelectBuildIndex = (idx) => engine.selectBuildByIndex(idx);
input.onCycleBuild = (dir) => engine.cycleBuild(dir);
input.onStartWave = () => {
  if (engine.screen === "title") {
    engine.startNewGame(engine.mode);
  } else if (engine.screen === "playing" && engine.phase === "prep") {
    engine.startWaveNow();
  }
};
input.onTogglePause = () => engine.togglePause();
input.onToggleMute = () => {
  audio.toggleMute();
  syncHud();
};
input.onAutoTouchDetected = () => {
  if (!touchMode && !touchModeManuallyDisabled) {
    setTouchMode(true, false);
  }
};

// Bind virtual joystick & throw button
input.bindTouchControls({
  joystickEl: dom.touchJoystick,
  knobEl: dom.touchStickKnob,
  throwBtnEl: dom.touchThrowBtn,
});

function bindButton(el, fn) {
  el.addEventListener("click", (e) => {
    e.currentTarget.blur();
    fn();
  });
}

// Wire DOM buttons
bindButton(dom.modeArcadeBtn, () => engine.setMode("arcade"));
bindButton(dom.modeClassicBtn, () => engine.setMode("classic1999"));
bindButton(dom.playBtn, () => engine.startNewGame(engine.mode));
bindButton(dom.resumeBtn, () => engine.togglePause());
bindButton(dom.pauseTitleBtn, () => engine.returnToTitle());
bindButton(dom.retryBtn, () => engine.startNewGame(engine.mode));
bindButton(dom.gameoverTitleBtn, () => engine.returnToTitle());
bindButton(dom.endlessBtn, () => engine.continueEndless());
bindButton(dom.victoryTitleBtn, () => engine.returnToTitle());
bindButton(dom.startWaveBtn, () => engine.startWaveNow());
bindButton(dom.refundBtn, () => engine.toggleRefundMode());
bindButton(dom.touchBtn, () => setTouchMode(!touchMode, true));

bindButton(dom.muteBtn, () => {
  audio.toggleMute();
  syncHud();
});
bindButton(dom.pauseBtn, () => engine.togglePause());

BUILD_ORDER.forEach((id, idx) => {
  bindButton(dom.buildCards[idx], () => engine.selectBuild(id));
});

engine.onStateChange = syncHud;

// Expose clean state/test API for E2E automation
window.__SNOWBRAWL__ = {
  getState: () => ({
    ...engine.getSnapshot(),
    spritesLoaded,
    loadedSpriteCount: loadedSpriteKeys.length,
    loadedSheetCount: loadedSheetKeys.length,
    totalSheetFrames,
    touchMode,
    muted: audio.muted,
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
  }),
  setTouchMode: (enabled) => setTouchMode(enabled, true),
  placeStructure: (col, row, type) => engine.tryPlaceStructure(col, row, type || engine.selectedBuild),
  refundStructure: (col, row) => engine.tryRefundStructure(col, row),
  startWaveNow: () => engine.startWaveNow(),
  skipToWave: (waveNum) => engine.skipToWave(waveNum),
  damagePlayer: (amt = 1) => engine.damagePlayer(amt),
  spawnEnemyNow: (type = "kid") => engine._spawnEnemy(type),
};

async function boot() {
  const { sprites, sheets } = await loadAllAssets();
  spritesLoaded = true;
  loadedSpriteKeys = Object.keys(sprites);
  loadedSheetKeys = Object.keys(sheets);
  totalSheetFrames = Object.values(sheets).reduce((sum, s) => sum + s.frames, 0);
  renderer = new SnowbrawlRenderer(canvas, sprites, sheets);
  syncHud();

  let lastTime = performance.now();
  let hudTick = 0;

  function frame(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    engine.update(dt, input);
    renderer.render(engine, input);

    hudTick += dt;
    if (hudTick >= 0.1) {
      hudTick = 0;
      syncHud();
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error("SNOWBRAWL boot error:", err);
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Non-fatal if SW is blocked in private/local contexts
    });
  });
}

