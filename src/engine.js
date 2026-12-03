import {
  ARENA,
  BUILD_ITEMS,
  BUILD_ORDER,
  CANVAS_H,
  CANVAS_W,
  ENEMY_TYPES,
  GAME_MODES,
  GRID,
  PREP_DURATION,
  getWaveConfig,
} from "./constants.js";
import { audio } from "./audio.js";

const HIGH_SCORE_KEY = "snowbrawl_pixel_high_score_v1";

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

export function worldToTile(x, y) {
  const col = Math.floor((x - GRID.originX) / GRID.tileSize);
  const row = Math.floor((y - GRID.originY) / GRID.tileSize);
  return { col, row };
}

export function tileToWorld(col, row) {
  return {
    x: GRID.originX + col * GRID.tileSize + GRID.tileSize / 2,
    y: GRID.originY + row * GRID.tileSize + GRID.tileSize / 2,
  };
}

export function isValidTile(col, row) {
  return col >= 0 && col < GRID.cols && row >= 0 && row < GRID.rows;
}

export class SnowbrawlEngine {
  constructor() {
    this.screen = "title"; // "title" | "playing" | "victory" | "gameover"
    this.phase = "prep"; // "prep" | "combat" | "waveclear"
    this.mode = "arcade";
    this.paused = false;
    this.endlessMode = false;

    this.wave = 1;
    this.score = 0;
    this.highScore = this._loadHighScore();
    this.snowPoints = GAME_MODES.arcade.startingSnow;
    this.kidsDefeated = 0;

    this.selectedBuild = "wall";
    this.refundMode = false;
    this.prepTimer = PREP_DURATION;
    this.waveClearTimer = 0;
    this.waveElapsed = 0;
    this.spawnQueue = [];

    this.time = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.bannerText = "";
    this.bannerSubtext = "";
    this.bannerTimer = 0;

    this.nextId = 1;

    this.player = this._createPlayer(GAME_MODES.arcade.maxHp);
    this.structures = [];
    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.particles = [];
    this.impactRings = [];
    this.floatingTexts = [];
    this.footprints = [];
    this.snowAngels = [];
    this.snowflakes = this._createSnowflakes(70);

    // Charge throw state
    this.charging = false;
    this.chargeTime = 0;
    this.chargeSource = "mouse";
    this.fireCooldown = 0;

    this.onStateChange = null;
  }

  _loadHighScore() {
    try {
      return Number(window.localStorage.getItem(HIGH_SCORE_KEY) || 0) || 0;
    } catch {
      return 0;
    }
  }

  _saveHighScore() {
    if (this.score > this.highScore) {
      this.highScore = this.score;
      try {
        window.localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      } catch {
        // ignore storage restrictions
      }
    }
  }

  _createPlayer(maxHp) {
    return {
      x: CANVAS_W / 2,
      y: 340,
      vx: 0,
      vy: 0,
      facingX: 0,
      facingY: -1,
      faceDir: 1, // 1 = right, -1 = left (avoids flicker on vertical movement)
      radius: 15,
      speed: 162,
      hp: maxHp,
      maxHp,
      invulnTimer: 0,
      animTime: 0,
      animState: "idle", // "idle" | "walk" | "charge" | "throw"
      throwAnim: 0,
      hitFlash: 0,
      goldRockTimer: 0,
      footprintTimer: 0,
    };
  }

  _createSnowflakes(count) {
    const flakes = [];
    for (let i = 0; i < count; i++) {
      flakes.push({
        x: Math.random() * CANVAS_W,
        y: Math.random() * CANVAS_H,
        size: Math.random() < 0.35 ? 3 : 2,
        speedY: 22 + Math.random() * 34,
        driftX: -12 - Math.random() * 16,
        alpha: 0.45 + Math.random() * 0.45,
      });
    }
    return flakes;
  }

  startNewGame(modeId = this.mode) {
    const modeCfg = GAME_MODES[modeId] || GAME_MODES.arcade;
    this.mode = modeCfg.id;
    this.screen = "playing";
    this.paused = false;
    this.endlessMode = false;

    this.wave = 1;
    this.score = 0;
    this.snowPoints = modeCfg.startingSnow;
    this.kidsDefeated = 0;
    this.selectedBuild = "wall";

    this.player = this._createPlayer(modeCfg.maxHp);
    this.structures = [];
    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.particles = [];
    this.impactRings = [];
    this.floatingTexts = [];
    this.footprints = [];
    this.snowAngels = [];
    this.charging = false;
    this.chargeTime = 0;
    this.fireCooldown = 0;

    this._enterPrepPhase();
    audio.startBgm();
    this.onStateChange?.();
  }

  continueEndless() {
    if (this.screen !== "victory") return;
    this.endlessMode = true;
    this.screen = "playing";
    this.paused = false;
    this.wave += 1;
    this._enterPrepPhase();
    audio.startBgm();
    this.onStateChange?.();
  }

  returnToTitle() {
    this.screen = "title";
    this.paused = false;
    audio.stopBgm();
    this.onStateChange?.();
  }

  setMode(modeId) {
    if (GAME_MODES[modeId]) {
      this.mode = modeId;
      this.onStateChange?.();
    }
  }

  togglePause() {
    if (this.screen !== "playing") return;
    this.paused = !this.paused;
    this.onStateChange?.();
  }

  selectBuild(buildId) {
    if (BUILD_ITEMS[buildId]) {
      this.selectedBuild = buildId;
      this.refundMode = false;
      this.onStateChange?.();
    }
  }

  toggleRefundMode(force) {
    this.refundMode = typeof force === "boolean" ? force : !this.refundMode;
    this.onStateChange?.();
  }

  selectBuildByIndex(idx) {
    const id = BUILD_ORDER[idx];
    if (id) this.selectBuild(id);
  }

  cycleBuild(dir) {
    const idx = BUILD_ORDER.indexOf(this.selectedBuild);
    const next = (idx + dir + BUILD_ORDER.length) % BUILD_ORDER.length;
    this.selectBuild(BUILD_ORDER[next]);
  }

  _enterPrepPhase() {
    this.phase = "prep";
    this.refundMode = false;
    this.prepTimer = PREP_DURATION;
    this.projectiles = [];
    this.charging = false;
    this.chargeTime = 0;
    const cfg = getWaveConfig(this.wave);
    this._showBanner(`WAVE ${this.wave}: BUILD YOUR FORT!`, cfg.subtitle, 2.6);
    this.onStateChange?.();
  }

  startWaveNow() {
    if (this.screen !== "playing" || this.paused || this.phase !== "prep") return;
    this.phase = "combat";
    this.refundMode = false;
    this.waveElapsed = 0;
    const cfg = getWaveConfig(this.wave);
    this.spawnQueue = cfg.spawns.map((s) => ({ ...s, spawned: false }));
    this._showBanner(
      cfg.isBossWave ? cfg.title : `WAVE ${this.wave}: ${cfg.title}`,
      cfg.isBossWave ? "Watch out for the steel plow blade!" : "Throw rock-snowballs! Hold to charge!",
      2.3
    );
    audio.playWaveStart(Boolean(cfg.isBossWave));
    this.onStateChange?.();
  }

  skipToWave(waveNum) {
    if (this.screen !== "playing") return;
    this.wave = Math.max(1, Math.floor(waveNum));
    this.enemies = [];
    this.projectiles = [];
    this.spawnQueue = [];
    this.snowPoints = Math.max(this.snowPoints, 120);
    this._enterPrepPhase();
  }

  _showBanner(text, subtext = "", duration = 2.2) {
    this.bannerText = text;
    this.bannerSubtext = subtext;
    this.bannerTimer = duration;
  }

  getPlacementTile(input) {
    if (input.mouse.active && input.mouse.inside) {
      return worldToTile(input.mouse.x, input.mouse.y);
    }
    const fx = this.player.facingX;
    const fy = this.player.facingY;
    const tx = this.player.x + fx * GRID.tileSize;
    const ty = this.player.y + fy * GRID.tileSize;
    return worldToTile(tx, ty);
  }

  canPlaceAt(col, row, buildId = this.selectedBuild) {
    const item = BUILD_ITEMS[buildId];
    if (!item) return { ok: false, reason: "invalid" };
    if (!isValidTile(col, row)) return { ok: false, reason: "bounds" };
    if (this.snowPoints < item.cost) return { ok: false, reason: "cost" };
    const occupied = this.structures.some((s) => s.col === col && s.row === row);
    if (occupied) return { ok: false, reason: "occupied" };
    const pos = tileToWorld(col, row);
    if (item.blocksEnemies && dist(pos.x, pos.y, this.player.x, this.player.y) < 30) {
      return { ok: false, reason: "player" };
    }
    return { ok: true, reason: "" };
  }

  tryPlaceStructure(col, row, buildId = this.selectedBuild) {
    if (this.screen !== "playing" || this.paused || this.phase !== "prep") return false;
    const check = this.canPlaceAt(col, row, buildId);
    if (!check.ok) {
      if (check.reason === "cost") {
        this._spawnFloatingText(this.player.x, this.player.y - 30, "NEED MORE SNOW!", "#ff8b8b");
      }
      return false;
    }
    const item = BUILD_ITEMS[buildId];
    const pos = tileToWorld(col, row);
    this.snowPoints -= item.cost;
    this.structures.push({
      id: this.nextId++,
      type: item.id,
      col,
      row,
      x: pos.x,
      y: pos.y,
      hp: item.maxHp,
      maxHp: item.maxHp,
      cost: item.cost,
      cooldown: item.id === "catapult" ? 0.65 : 0,
      recoil: 0,
      hitFlash: 0,
      wobble: 0,
      springAnim: 0,
      buildPop: 0.28,
      animState: item.id === "catapult" ? "loaded" : item.id === "trap" ? "armed" : "idle",
      animTimer: 0,
    });
    audio.playBuild();
    this._spawnSnowBurst(pos.x, pos.y, 12, "#e6f5ff");
    this._spawnImpactRing(pos.x, pos.y + 4, 26, "#9be2ff", 0.28);
    this._spawnFloatingText(pos.x, pos.y - 24, `-${item.cost}❄`, "#9be2ff");
    this.onStateChange?.();
    return true;
  }

  tryRefundStructure(col, row) {
    if (this.screen !== "playing" || this.paused || this.phase !== "prep") return false;
    const idx = this.structures.findIndex((s) => s.col === col && s.row === row);
    if (idx === -1) return false;
    const removed = this.structures.splice(idx, 1)[0];
    this.snowPoints += removed.cost;
    audio.playRefund();
    this._spawnSnowBurst(removed.x, removed.y, 8, "#ffffff");
    this._spawnFloatingText(removed.x, removed.y - 24, `+${removed.cost}❄`, "#ffe87a");
    this.onStateChange?.();
    return true;
  }

  handlePrimaryDown(source, input) {
    if (this.screen !== "playing" || this.paused) return;
    if (this.phase === "prep") {
      // Right-thumb touch button places/refunds directly in front of Brian; direct canvas tap uses tapped tile
      const tile =
        source === "touch-btn"
          ? worldToTile(
              this.player.x + this.player.facingX * GRID.tileSize,
              this.player.y + this.player.facingY * GRID.tileSize
            )
          : this.getPlacementTile(input);
      if (this.refundMode) {
        this.tryRefundStructure(tile.col, tile.row);
      } else {
        this.tryPlaceStructure(tile.col, tile.row);
      }
      return;
    }
    if (this.phase === "combat") {
      this.charging = true;
      this.chargeTime = 0;
      this.chargeSource = source;
    }
  }

  handlePrimaryUp(source, input) {
    if (this.screen !== "playing" || this.paused) return;
    if (this.phase === "combat" && this.charging) {
      const isCharged = this.chargeTime >= 0.42 || this.player.goldRockTimer > 0;
      this.charging = false;
      this.chargeTime = 0;
      this._firePlayerSnowball(isCharged, source, input);
    }
  }

  handleSecondaryAction(input) {
    if (this.screen !== "playing" || this.paused || this.phase !== "prep") return;
    const tile = this.getPlacementTile(input);
    this.tryRefundStructure(tile.col, tile.row);
  }

  _findNearestEnemyInYard() {
    let best = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      if (e.y < 42) continue;
      const d = dist(this.player.x, this.player.y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  _firePlayerSnowball(charged, source, input) {
    if (this.fireCooldown > 0) return;

    let aimX = this.player.facingX;
    let aimY = this.player.facingY;

    if ((source === "mouse" || source === "touch") && input.mouse.active) {
      const dx = input.mouse.x - this.player.x;
      const dy = input.mouse.y - (this.player.y - 10);
      const len = Math.hypot(dx, dy);
      if (len > 4) {
        aimX = dx / len;
        aimY = dy / len;
      }
    } else if (source === "touch-btn") {
      // Twin-stick arcade convenience: right-thumb THROW auto-aims at nearest active enemy in yard!
      const nearest = this._findNearestEnemyInYard();
      if (nearest) {
        const dx = nearest.x - this.player.x;
        const dy = nearest.y - 8 - (this.player.y - 10);
        const len = Math.hypot(dx, dy) || 1;
        aimX = dx / len;
        aimY = dy / len;
      } else {
        const len = Math.hypot(aimX, aimY) || 1;
        aimX /= len;
        aimY /= len;
      }
    } else {
      const len = Math.hypot(aimX, aimY) || 1;
      aimX /= len;
      aimY /= len;
    }

    this.player.facingX = aimX;
    this.player.facingY = aimY;
    if (Math.abs(aimX) > 0.12) {
      this.player.faceDir = aimX >= 0 ? 1 : -1;
    }
    this.player.throwAnim = 0.26;
    this.player.animState = "throw";

    const gold = this.player.goldRockTimer > 0;
    const isHeavy = charged || gold;
    const speed = isHeavy ? 385 : 335;
    const damage = isHeavy ? 2 : 1;
    const radius = isHeavy ? 10 : 7;
    const life = 1.8;

    this.projectiles.push({
      id: this.nextId++,
      team: "player",
      kind: gold ? "goldrock" : isHeavy ? "rockball" : "snowball",
      x: this.player.x + aimX * 16,
      y: this.player.y - 10 + aimY * 14,
      vx: aimX * speed,
      vy: aimY * speed,
      radius,
      damage,
      knockback: isHeavy ? 145 : 75,
      splashRadius: 0,
      life,
      maxLife: life,
      arcPeak: isHeavy ? 10 : 5,
      trailTimer: 0,
      spin: 0,
    });

    if (isHeavy) {
      this._spawnSnowBurst(this.player.x + aimX * 14, this.player.y - 10, 6, gold ? "#ffd166" : "#d9f3ff");
    }

    this.fireCooldown = gold ? 0.14 : 0.22;
    audio.playThrow(isHeavy);
  }

  damagePlayer(amount = 1) {
    if (this.screen !== "playing" || this.player.invulnTimer > 0) return false;
    this.player.hp = Math.max(0, this.player.hp - amount);
    this.player.invulnTimer = 1.15;
    this.player.hitFlash = 0.25;
    this._triggerShake(0.26, 7);
    audio.playPlayerHit();
    this._spawnSnowBurst(this.player.x, this.player.y - 10, 14, "#ffffff");
    this._spawnImpactRing(this.player.x, this.player.y - 6, 30, "#ff595e", 0.3);
    this._spawnFloatingText(this.player.x, this.player.y - 34, "OUCH!", "#ff595e");

    if (this.player.hp <= 0) {
      this._saveHighScore();
      this.screen = "gameover";
      this.charging = false;
      audio.stopBgm();
      audio.playGameOver();
    }
    this.onStateChange?.();
    return true;
  }

  _triggerShake(duration, intensity) {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  _spawnSnowBurst(x, y, count = 10, color = "#ffffff") {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * 125;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 26,
        gravity: 230,
        size: Math.random() < 0.45 ? 4 : 3,
        color,
        life: 0.34 + Math.random() * 0.28,
        maxLife: 0.62,
      });
    }
  }

  _spawnImpactRing(x, y, maxRadius = 32, color = "#ffffff", duration = 0.32) {
    this.impactRings.push({
      x,
      y,
      maxRadius,
      color,
      life: duration,
      maxLife: duration,
    });
  }

  _spawnFloatingText(x, y, text, color = "#ffffff") {
    let adjY = y;
    for (let pass = 0; pass < 4; pass++) {
      const collides = this.floatingTexts.some(
        (ft) => Math.abs(ft.x - x) < 58 && Math.abs(ft.y - adjY) < 17
      );
      if (!collides) break;
      adjY -= 17;
    }
    this.floatingTexts.push({
      x,
      y: adjY,
      text,
      color,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  _spawnEnemy(typeId) {
    const spec = ENEMY_TYPES[typeId] || ENEMY_TYPES.kid;
    const spawnX =
      ARENA.gateMinX + 16 + Math.random() * (ARENA.gateMaxX - ARENA.gateMinX - 32);
    const spawnY = 44;

    const waveSpeedBoost = 1 + Math.max(0, this.wave - 1) * 0.045;

    this.enemies.push({
      id: this.nextId++,
      type: spec.id,
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      faceDir: 1,
      hp: spec.hp,
      maxHp: spec.hp,
      speed: spec.speed * waveSpeedBoost,
      radius: spec.radius,
      fireTimer: 0.9 + Math.random() * 0.9,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.2 + Math.random() * 1.4,
      stunTimer: 0,
      hitFlash: 0,
      animTime: Math.random() * 2,
      animState: spec.isBoss ? "drive" : "walk",
      windupTelegraph: false,
      throwAnim: 0,
      knockVx: 0,
      knockVy: 0,
      // Boss state machine
      bossState: "enter", // "enter" | "patrol" | "windup" | "charge" | "retreat"
      bossTimer: 2.0,
      bossDir: 1,
      isBoss: Boolean(spec.isBoss),
    });
  }

  update(dt, input) {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.time += safeDt;

    const blizzardMult =
      this.screen === "playing" && getWaveConfig(this.wave).isBossWave ? 1.85 : 1;
    for (const f of this.snowflakes) {
      f.y += f.speedY * blizzardMult * safeDt;
      f.x += f.driftX * blizzardMult * safeDt;
      if (f.y > CANVAS_H + 4) {
        f.y = -4;
        f.x = Math.random() * (CANVAS_W + 60);
      }
      if (f.x < -8) {
        f.x = CANVAS_W + 6;
      }
    }

    if (this.screen !== "playing" || this.paused) return;

    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - safeDt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - safeDt);

    this._updatePlayer(safeDt, input);
    this._updateStructures(safeDt);

    if (this.phase === "prep") {
      this.prepTimer -= safeDt;
      if (this.prepTimer <= 0) {
        this.prepTimer = 0;
        this.startWaveNow();
      }
    } else if (this.phase === "combat") {
      this._updateSpawns(safeDt);
      this._updateEnemies(safeDt);
      this._updateProjectiles(safeDt);
      this._updatePickups(safeDt);
      this._checkWaveCompletion();
    } else if (this.phase === "waveclear") {
      this._updatePickups(safeDt);
      this.waveClearTimer -= safeDt;
      if (this.waveClearTimer <= 0) {
        if (this.wave === 5 && !this.endlessMode) {
          this._saveHighScore();
          this.screen = "victory";
          audio.stopBgm();
          audio.playWaveClear();
          this.onStateChange?.();
        } else {
          this.wave += 1;
          this._enterPrepPhase();
        }
      }
    }

    this._updateEffects(safeDt);
  }

  _updatePlayer(dt, input) {
    const p = this.player;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.throwAnim > 0) p.throwAnim = Math.max(0, p.throwAnim - dt);
    if (p.goldRockTimer > 0) p.goldRockTimer = Math.max(0, p.goldRockTimer - dt);
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    const { dx, dy } = input.getMoveVector();
    const moveSpeed = this.charging ? p.speed * 0.78 : p.speed;
    p.vx = dx * moveSpeed;
    p.vy = dy * moveSpeed;

    const moving = dx !== 0 || dy !== 0;
    if (moving) {
      p.facingX = dx;
      p.facingY = dy;
      if (Math.abs(dx) > 0.05 && !this.charging && p.throwAnim <= 0) {
        p.faceDir = dx >= 0 ? 1 : -1;
      }
      p.animTime += dt;
      p.footprintTimer -= dt;
      if (p.footprintTimer <= 0) {
        p.footprintTimer = 0.16;
        this.footprints.push({ x: p.x, y: p.y + 8, life: 3.5, maxLife: 3.5 });
      }
    } else {
      p.animTime = 0;
    }

    // Face aim target during combat charging for crisp throwing direction!
    if (this.phase === "combat" && this.charging) {
      if ((this.chargeSource === "mouse" || this.chargeSource === "touch") && input.mouse.active) {
        const aimDx = input.mouse.x - p.x;
        if (Math.abs(aimDx) > 4) p.faceDir = aimDx >= 0 ? 1 : -1;
      } else if (this.chargeSource === "touch-btn") {
        const nearest = this._findNearestEnemyInYard();
        if (nearest && Math.abs(nearest.x - p.x) > 4) {
          p.faceDir = nearest.x >= p.x ? 1 : -1;
        }
      }
    }

    const nextX = clamp(p.x + p.vx * dt, ARENA.minX, ARENA.maxX);
    if (!this._collidesSolidStructure(nextX, p.y, p.radius - 2)) {
      p.x = nextX;
    }
    const nextY = clamp(p.y + p.vy * dt, ARENA.minY, ARENA.maxY);
    if (!this._collidesSolidStructure(p.x, nextY, p.radius - 2)) {
      p.y = nextY;
    }

    // Charge throw timer during combat
    if (this.phase === "combat" && this.charging) {
      this.chargeTime = Math.min(1.2, this.chargeTime + dt);
      // Emit subtle golden sparks once fully charged!
      if (this.chargeTime >= 0.42 && Math.random() < 0.25) {
        this.particles.push({
          x: p.x - p.faceDir * 12 + (Math.random() - 0.5) * 8,
          y: p.y - 18 + (Math.random() - 0.5) * 8,
          vx: (Math.random() - 0.5) * 35,
          vy: -25 - Math.random() * 25,
          gravity: 40,
          size: 3,
          color: "#ffd166",
          life: 0.22,
          maxLife: 0.22,
        });
      }
      if (p.goldRockTimer > 0 && this.fireCooldown <= 0) {
        this._firePlayerSnowball(true, this.chargeSource, input);
      }
    }

    // Resolve player animation state cleanly
    if (p.throwAnim > 0) {
      p.animState = "throw";
    } else if (this.phase === "combat" && this.charging && this.chargeTime > 0.08) {
      p.animState = "charge";
    } else if (moving) {
      p.animState = "walk";
    } else {
      p.animState = "idle";
    }
  }

  _collidesSolidStructure(x, y, radius) {
    for (const s of this.structures) {
      const spec = BUILD_ITEMS[s.type];
      if (!spec.blocksEnemies) continue;
      if (dist(x, y, s.x, s.y) < radius + spec.radius - 4) {
        return true;
      }
    }
    return false;
  }

  _updateStructures(dt) {
    for (const s of this.structures) {
      if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt);
      if (s.wobble > 0) s.wobble = Math.max(0, s.wobble - dt);
      if (s.recoil > 0) s.recoil = Math.max(0, s.recoil - dt);
      if (s.springAnim > 0) s.springAnim = Math.max(0, s.springAnim - dt);
      if (s.buildPop > 0) s.buildPop = Math.max(0, s.buildPop - dt);
      if (s.cooldown > 0) s.cooldown = Math.max(0, s.cooldown - dt);
      if (s.animTimer > 0) s.animTimer = Math.max(0, s.animTimer - dt);

      // Update structure animation states
      if (s.type === "trap") {
        s.animState = s.springAnim > 0 ? "sprung" : "armed";
      } else if (s.type === "snowman" || s.type === "wall") {
        s.animState = s.wobble > 0 ? "hit" : "idle";
      } else if (s.type === "catapult") {
        if (s.animState === "launch" && s.animTimer <= 0) {
          s.animState = "empty";
          s.animTimer = 0.42;
        } else if (s.animState === "empty" && s.animTimer <= 0) {
          s.animState = "reload";
        } else if (s.animState === "reload" && s.cooldown <= 0.35) {
          s.animState = "loaded";
        }
      }

      if (this.phase !== "combat") continue;

      const spec = BUILD_ITEMS[s.type];

      // Snow Catapult auto-targeting with 4-frame mechanical cycle + parabolic boulder arc!
      if (s.type === "catapult" && s.cooldown <= 0 && this.enemies.length > 0) {
        let best = null;
        let bestD = spec.range;
        for (const e of this.enemies) {
          const d = dist(s.x, s.y, e.x, e.y);
          if (d < bestD && e.y > 46) {
            bestD = d;
            best = e;
          }
        }
        if (best) {
          const dx = best.x - s.x;
          const dy = best.y - s.y;
          const len = Math.hypot(dx, dy) || 1;
          const speed = 250;
          const flightTime = clamp(len / speed, 0.35, 1.55);
          this.projectiles.push({
            id: this.nextId++,
            team: "player",
            kind: "boulder",
            x: s.x + 8,
            y: s.y - 18,
            vx: (dx / len) * speed,
            vy: (dy / len) * speed,
            radius: 11,
            damage: spec.damage,
            knockback: 185,
            splashRadius: spec.splashRadius,
            life: flightTime + 0.35,
            maxLife: flightTime + 0.35,
            arcPeak: Math.min(54, 24 + len * 0.12),
            trailTimer: 0,
            spin: 0,
          });
          s.cooldown = spec.fireRate;
          s.recoil = 0.32;
          s.animState = "launch";
          s.animTimer = 0.16;
          this._spawnSnowBurst(s.x + 8, s.y - 24, 6, "#e8f6ff");
          audio.playCatapult();
        }
      }

      // Spring Log Trap detection
      if (s.type === "trap" && s.cooldown <= 0) {
        for (const e of this.enemies) {
          if (dist(s.x, s.y, e.x, e.y) < spec.triggerRadius + e.radius * 0.5) {
            s.cooldown = spec.cooldown;
            s.springAnim = 0.52;
            s.animState = "sprung";
            s.hp -= 1;
            const ang = Math.atan2(e.y - s.y, e.x - s.x);
            e.knockVx = Math.cos(ang) * spec.knockback;
            e.knockVy = Math.min(-165, Math.sin(ang) * spec.knockback - 105);
            e.stunTimer = Math.max(e.stunTimer, e.isBoss ? 0.55 : spec.stunDuration);
            this._spawnImpactRing(s.x, s.y - 4, 34, "#ffe066", 0.3);
            this._damageEnemy(e, spec.damage, "BOING!", "#ffe066");
            audio.playSpringTrap();
            this._triggerShake(0.16, 4.5);
            break;
          }
        }
      }
    }

    const before = this.structures.length;
    this.structures = this.structures.filter((s) => {
      if (s.hp <= 0) {
        this._spawnSnowBurst(s.x, s.y, 16, "#dff4ff");
        this._spawnImpactRing(s.x, s.y, 28, "#bfe8ff", 0.28);
        this._spawnFloatingText(s.x, s.y - 16, "CRUMBLE!", "#b7dfff");
        return false;
      }
      return true;
    });
    if (this.structures.length !== before) {
      this.onStateChange?.();
    }
  }

  _updateSpawns(dt) {
    this.waveElapsed += dt;
    for (const item of this.spawnQueue) {
      if (!item.spawned && this.waveElapsed >= item.delay) {
        item.spawned = true;
        this._spawnEnemy(item.type);
      }
    }
  }

  _findEnemyTarget(enemy) {
    let bestDecoy = null;
    let bestDist = Infinity;
    for (const s of this.structures) {
      const spec = BUILD_ITEMS[s.type];
      if (!spec.attractsEnemies) continue;
      const d = dist(enemy.x, enemy.y, s.x, s.y);
      if (d <= spec.aggroRange && d < bestDist) {
        bestDist = d;
        bestDecoy = s;
      }
    }
    if (bestDecoy) {
      return { x: bestDecoy.x, y: bestDecoy.y, isDecoy: true, entity: bestDecoy };
    }
    return { x: this.player.x, y: this.player.y, isDecoy: false, entity: this.player };
  }

  _updateEnemies(dt) {
    for (const e of this.enemies) {
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.throwAnim > 0) e.throwAnim = Math.max(0, e.throwAnim - dt);
      e.windupTelegraph = false;

      if (Math.hypot(e.knockVx, e.knockVy) > 5) {
        e.x = clamp(e.x + e.knockVx * dt, ARENA.minX, ARENA.maxX);
        e.y = clamp(e.y + e.knockVy * dt, 40, ARENA.maxY);
        e.knockVx *= Math.pow(0.05, dt);
        e.knockVy *= Math.pow(0.05, dt);
      }

      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        e.animState = "stun";
        continue;
      }

      if (e.isBoss) {
        this._updateSnowplowBoss(e, dt);
        continue;
      }

      const spec = ENEMY_TYPES[e.type];
      const target = this._findEnemyTarget(e);
      const dx = target.x - e.x;
      const dy = target.y - e.y;
      const d = Math.hypot(dx, dy) || 1;

      e.strafeTimer -= dt;
      if (e.strafeTimer <= 0) {
        e.strafeDir *= -1;
        e.strafeTimer = 1.1 + Math.random() * 1.5;
      }

      let moveX = 0;
      let moveY = 0;

      if (e.y < ARENA.minY + 18) {
        moveY = 1;
        moveX = (CANVAS_W / 2 - e.x) * 0.004;
      } else if (d > spec.preferredDist) {
        moveX = dx / d + (-dy / d) * 0.35 * e.strafeDir;
        moveY = dy / d + (dx / d) * 0.25 * e.strafeDir;
      } else if (d < spec.preferredDist * 0.62) {
        moveX = (-dy / d) * 0.85 * e.strafeDir - (dx / d) * 0.3;
        moveY = (dx / d) * 0.55 * e.strafeDir - (dy / d) * 0.3;
      } else {
        moveX = (-dy / d) * 0.8 * e.strafeDir;
        moveY = (dx / d) * 0.4 * e.strafeDir;
      }

      const mLen = Math.hypot(moveX, moveY) || 1;
      moveX /= mLen;
      moveY /= mLen;

      e.vx = moveX * e.speed;
      e.vy = moveY * e.speed;

      const tryX = clamp(e.x + e.vx * dt, ARENA.minX, ARENA.maxX);
      const tryY = clamp(e.y + e.vy * dt, 40, ARENA.maxY);

      const blockedX = this._collidesSolidStructure(tryX, e.y, e.radius - 2);
      const blockedY = this._collidesSolidStructure(e.x, tryY, e.radius - 2);

      if (!blockedX) e.x = tryX;
      if (!blockedY) e.y = tryY;
      if (blockedX || blockedY) {
        e.strafeDir *= -1;
      }

      if (Math.abs(e.vx) > 8 && e.throwAnim <= 0) {
        e.faceDir = e.vx >= 0 ? 1 : -1;
      }

      e.animTime += dt;

      if (dist(e.x, e.y, this.player.x, this.player.y) < e.radius + this.player.radius - 4) {
        this.damagePlayer(1);
      }

      // Throw snowballs once inside the yard (with crisp 0.22s pre-throw windup frame!)
      if (e.y >= ARENA.minY - 6) {
        e.fireTimer -= dt;
        if (e.fireTimer > 0 && e.fireTimer <= 0.22) {
          e.windupTelegraph = true;
          if (Math.abs(dx) > 4) e.faceDir = dx >= 0 ? 1 : -1;
        }
        if (e.fireTimer <= 0) {
          e.fireTimer = spec.fireCooldown * (0.85 + Math.random() * 0.3);
          e.throwAnim = 0.28;
          if (Math.abs(dx) > 4) e.faceDir = dx >= 0 ? 1 : -1;
          const baseAng = Math.atan2(target.y - e.y, target.x - e.x);
          const count = spec.spreadCount || 1;
          const spread = spec.spreadAngle || 0;
          for (let i = 0; i < count; i++) {
            const offset = count === 1 ? 0 : (i - (count - 1) / 2) * spread;
            const ang = baseAng + offset;
            this.projectiles.push({
              id: this.nextId++,
              team: "enemy",
              kind: "enemy_snowball",
              x: e.x + Math.cos(ang) * 14,
              y: e.y - 6 + Math.sin(ang) * 14,
              vx: Math.cos(ang) * spec.projectileSpeed,
              vy: Math.sin(ang) * spec.projectileSpeed,
              radius: e.type === "bully" ? 8 : 6,
              damage: 1,
              knockback: 0,
              splashRadius: 0,
              life: 2.6,
              maxLife: 2.6,
              arcPeak: 4,
              trailTimer: 0,
              spin: 0,
            });
          }
          audio.playThrow(false);
        }
      }

      e.animState = e.throwAnim > 0 ? "throw" : e.windupTelegraph ? "windup" : "walk";
    }
  }

  _updateSnowplowBoss(boss, dt) {
    const spec = ENEMY_TYPES.snowplow;
    boss.animTime += dt;

    if (boss.bossState === "enter") {
      boss.y += spec.speed * 1.15 * dt;
      boss.animState = "drive";
      if (boss.y >= 132) {
        boss.y = 132;
        boss.bossState = "patrol";
        boss.bossTimer = 3.2;
      }
    } else if (boss.bossState === "patrol") {
      boss.animState = "drive";
      boss.x += boss.bossDir * spec.speed * 1.25 * dt;
      boss.faceDir = boss.bossDir;
      if (boss.x < ARENA.minX + 46) {
        boss.x = ARENA.minX + 46;
        boss.bossDir = 1;
      } else if (boss.x > ARENA.maxX - 46) {
        boss.x = ARENA.maxX - 46;
        boss.bossDir = -1;
      }

      boss.fireTimer -= dt;
      if (boss.fireTimer <= 0) {
        boss.fireTimer = spec.fireCooldown;
        const target = this._findEnemyTarget(boss);
        const baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
        for (let i = -2; i <= 2; i++) {
          const ang = baseAng + i * 0.22;
          this.projectiles.push({
            id: this.nextId++,
            team: "enemy",
            kind: "enemy_snowball",
            x: boss.x + Math.cos(ang) * 26,
            y: boss.y + 8 + Math.sin(ang) * 20,
            vx: Math.cos(ang) * spec.projectileSpeed,
            vy: Math.sin(ang) * spec.projectileSpeed,
            radius: 7,
            damage: 1,
            knockback: 0,
            splashRadius: 0,
            life: 2.5,
            maxLife: 2.5,
            arcPeak: 5,
            trailTimer: 0,
            spin: 0,
          });
        }
        audio.playCatapult();
      }

      boss.bossTimer -= dt;
      if (boss.bossTimer <= 0) {
        boss.bossState = "windup";
        boss.animState = "windup";
        boss.bossTimer = 0.85;
        this._spawnImpactRing(boss.x, boss.y + 8, 46, "#ffd166", 0.38);
        this._spawnFloatingText(boss.x, boss.y - 46, "PLOW CHARGE!", "#ffd166");
      }
    } else if (boss.bossState === "windup") {
      boss.animState = "windup";
      boss.x = clamp(
        boss.x + Math.sign(this.player.x - boss.x) * 40 * dt,
        ARENA.minX + 46,
        ARENA.maxX - 46
      );
      if (Math.random() < 0.35) {
        this._spawnSnowBurst(boss.x + boss.bossDir * 16, boss.y + 18, 1, "#ffd166");
      }
      boss.bossTimer -= dt;
      if (boss.bossTimer <= 0) {
        boss.bossState = "charge";
        boss.animState = "charge";
        this._triggerShake(0.22, 5.5);
      }
    } else if (boss.bossState === "charge") {
      boss.animState = "charge";
      boss.y += spec.chargeSpeed * dt;
      if (Math.random() < 0.65) {
        this._spawnSnowBurst(boss.x + (Math.random() - 0.5) * 40, boss.y + 22, 2, "#e8f6ff");
      }
      for (const s of this.structures) {
        if (dist(boss.x, boss.y + 12, s.x, s.y) < boss.radius + 16) {
          s.hp = 0;
          this._triggerShake(0.2, 6.5);
          audio.playSnowHit();
        }
      }
      if (boss.y >= ARENA.maxY - 38) {
        boss.bossState = "retreat";
      }
    } else if (boss.bossState === "retreat") {
      boss.animState = "drive";
      boss.y -= spec.speed * 1.45 * dt;
      if (boss.y <= 132) {
        boss.y = 132;
        boss.bossState = "patrol";
        boss.bossTimer = 3.0;
      }
    }

    if (dist(boss.x, boss.y, this.player.x, this.player.y) < boss.radius + this.player.radius - 6) {
      this.damagePlayer(1);
    }
  }

  _damageEnemy(enemy, amount, popup = "BONK!", popupColor = "#ffffff") {
    enemy.hp -= amount;
    enemy.hitFlash = 0.16;
    this._spawnSnowBurst(enemy.x, enemy.y - 10, 9, "#ffffff");
    this._spawnFloatingText(enemy.x, enemy.y - 26, popup, popupColor);

    if (enemy.hp <= 0) {
      const spec = ENEMY_TYPES[enemy.type];
      const mult = GAME_MODES[this.mode].scoreMult;
      const pts = Math.round(spec.score * mult);
      this.score += pts;
      this.snowPoints += spec.snowReward;
      this.kidsDefeated += 1;
      this._saveHighScore();

      audio.playEnemyKO();
      this._spawnSnowBurst(enemy.x, enemy.y - 8, enemy.isBoss ? 34 : 18, "#ffffff");
      this._spawnImpactRing(enemy.x, enemy.y - 4, enemy.isBoss ? 72 : 34, "#ffe87a", 0.36);
      this._spawnFloatingText(enemy.x, enemy.y - 34, `KO! +${pts}`, "#ffe87a");

      if (enemy.isBoss) {
        this._triggerShake(0.45, 10);
      } else {
        this.snowAngels.push({ x: enemy.x, y: enemy.y, life: 7.0, maxLife: 7.0 });
      }

      const roll = Math.random();
      if (enemy.isBoss || roll < 0.22) {
        const dropType =
          this.player.hp < this.player.maxHp && Math.random() < 0.65 ? "cocoa" : "goldrock";
        this.pickups.push({
          id: this.nextId++,
          type: dropType,
          x: clamp(enemy.x, ARENA.minX + 12, ARENA.maxX - 12),
          y: clamp(enemy.y, ARENA.minY + 12, ARENA.maxY - 12),
          life: 11.0,
          bob: 0,
        });
      }

      this.enemies = this.enemies.filter((x) => x.id !== enemy.id);
      this.onStateChange?.();
    } else {
      audio.playSnowHit();
    }
  }

  _updateProjectiles(dt) {
    const alive = [];
    for (const pr of this.projectiles) {
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;
      pr.spin += dt * (pr.kind === "boulder" ? 8 : 13);

      // Icy / golden motion trails behind heavy projectiles
      if (pr.kind === "boulder" || pr.kind === "rockball" || pr.kind === "goldrock") {
        pr.trailTimer -= dt;
        if (pr.trailTimer <= 0) {
          pr.trailTimer = pr.kind === "boulder" ? 0.04 : 0.055;
          const t = 1 - pr.life / (pr.maxLife || 1);
          const arcZ = Math.sin(clamp(t, 0, 1) * Math.PI) * (pr.arcPeak || 0);
          this.particles.push({
            x: pr.x + (Math.random() - 0.5) * 4,
            y: pr.y - arcZ + (Math.random() - 0.5) * 4,
            vx: -pr.vx * 0.08,
            vy: -pr.vy * 0.08,
            gravity: 30,
            size: pr.kind === "boulder" ? 4 : 3,
            color: pr.kind === "goldrock" ? "#ffd166" : "#d9f3ff",
            life: 0.2,
            maxLife: 0.2,
          });
        }
      }

      if (
        pr.life <= 0 ||
        pr.x < 16 ||
        pr.x > CANVAS_W - 16 ||
        pr.y < 10 ||
        pr.y > CANVAS_H - 12
      ) {
        this._spawnSnowBurst(pr.x, pr.y, 4, "#e6f5ff");
        continue;
      }

      let hit = false;

      if (pr.team === "player") {
        for (const e of [...this.enemies]) {
          if (dist(pr.x, pr.y, e.x, e.y - 8) < pr.radius + e.radius) {
            hit = true;
            const len = Math.hypot(pr.vx, pr.vy) || 1;
            if (!e.isBoss) {
              e.knockVx += (pr.vx / len) * pr.knockback;
              e.knockVy += (pr.vy / len) * pr.knockback;
            }
            const label = pr.kind === "boulder" ? "SMASH!" : pr.damage >= 2 ? "CRUNCH!" : "BONK!";
            const color = pr.kind === "goldrock" ? "#ffd166" : "#ffffff";
            this._damageEnemy(e, pr.damage, label, color);

            if (pr.splashRadius > 0) {
              this._triggerShake(0.18, 4.5);
              this._spawnSnowBurst(pr.x, pr.y, 20, "#d9f2ff");
              this._spawnImpactRing(pr.x, pr.y, pr.splashRadius + 8, "#9be2ff", 0.34);
              for (const other of [...this.enemies]) {
                if (other.id === e.id) continue;
                const d = dist(pr.x, pr.y, other.x, other.y);
                if (d <= pr.splashRadius + other.radius) {
                  this._damageEnemy(other, 1, "SPLASH!", "#9be2ff");
                }
              }
            }
            break;
          }
        }
      } else {
        for (const s of this.structures) {
          const spec = BUILD_ITEMS[s.type];
          if (!spec.blocksEnemyShots) continue;
          if (dist(pr.x, pr.y, s.x, s.y - 4) < pr.radius + spec.radius - 2) {
            hit = true;
            s.hp -= 1;
            s.hitFlash = 0.16;
            s.wobble = s.type === "snowman" ? 0.44 : 0.28;
            s.animState = "hit";
            audio.playSnowHit();
            this._spawnSnowBurst(pr.x, pr.y, 9, "#e6f5ff");
            if (s.type === "snowman") {
              this._spawnFloatingText(s.x, s.y - 30, "BLOCKED!", "#9be2ff");
            }
            break;
          }
        }

        if (!hit && dist(pr.x, pr.y, this.player.x, this.player.y - 8) < pr.radius + this.player.radius - 3) {
          hit = true;
          this.damagePlayer(1);
        }
      }

      if (!hit) {
        alive.push(pr);
      }
    }
    this.projectiles = alive;
  }

  _updatePickups(dt) {
    const keep = [];
    for (const pk of this.pickups) {
      pk.life -= dt;
      pk.bob += dt * 5;
      if (pk.life <= 0) continue;

      if (dist(pk.x, pk.y, this.player.x, this.player.y) < 26) {
        audio.playPickup();
        if (pk.type === "cocoa") {
          if (this.player.hp < this.player.maxHp) {
            this.player.hp += 1;
            this._spawnFloatingText(pk.x, pk.y - 20, "+1 HEART!", "#ff758f");
          } else {
            this.snowPoints += 25;
            this._spawnFloatingText(pk.x, pk.y - 20, "+25 SNOW!", "#9be2ff");
          }
        } else {
          this.player.goldRockTimer = 6.0;
          this._spawnFloatingText(pk.x, pk.y - 20, "GOLD ROCKS!", "#ffd166");
        }
        this._spawnSnowBurst(pk.x, pk.y, 12, "#ffe87a");
        this._spawnImpactRing(pk.x, pk.y, 30, "#ffe87a", 0.3);
        this.onStateChange?.();
        continue;
      }
      keep.push(pk);
    }
    this.pickups = keep;
  }

  _checkWaveCompletion() {
    const allSpawned = this.spawnQueue.every((s) => s.spawned);
    if (allSpawned && this.enemies.length === 0) {
      const cfg = getWaveConfig(this.wave);
      this.snowPoints += cfg.bonusSnow;
      this.score += Math.round(150 * this.wave * GAME_MODES[this.mode].scoreMult);
      this._saveHighScore();

      this.phase = "waveclear";
      this.waveClearTimer = 1.9;
      this.projectiles = [];
      this.charging = false;

      audio.playWaveClear();
      this._showBanner(
        `WAVE ${this.wave} CLEARED!`,
        `+${cfg.bonusSnow} Snow Points for fort upgrades!`,
        1.9
      );
      this.onStateChange?.();
    }
  }

  _updateEffects(dt) {
    this.particles = this.particles.filter((pt) => {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.gravity * dt;
      return pt.life > 0;
    });

    this.impactRings = this.impactRings.filter((r) => {
      r.life -= dt;
      return r.life > 0;
    });

    this.floatingTexts = this.floatingTexts.filter((ft) => {
      ft.life -= dt;
      ft.y -= 28 * dt;
      return ft.life > 0;
    });

    this.footprints = this.footprints.filter((fp) => {
      fp.life -= dt;
      return fp.life > 0;
    });

    this.snowAngels = this.snowAngels.filter((sa) => {
      sa.life -= dt;
      return sa.life > 0;
    });
  }

  getSnapshot() {
    const boss = this.enemies.find((e) => e.isBoss);
    return {
      screen: this.screen,
      phase: this.phase,
      mode: this.mode,
      paused: this.paused,
      endlessMode: this.endlessMode,
      wave: this.wave,
      score: this.score,
      highScore: this.highScore,
      snowPoints: this.snowPoints,
      kidsDefeated: this.kidsDefeated,
      prepTimer: Number(this.prepTimer.toFixed(2)),
      selectedBuild: this.selectedBuild,
      refundMode: this.refundMode,
      player: {
        x: Math.round(this.player.x),
        y: Math.round(this.player.y),
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        faceDir: this.player.faceDir,
        animState: this.player.animState,
        invulnTimer: Number(this.player.invulnTimer.toFixed(2)),
        goldRockTimer: Number(this.player.goldRockTimer.toFixed(2)),
      },
      boss: boss
        ? { hp: boss.hp, maxHp: boss.maxHp, state: boss.bossState, animState: boss.animState }
        : null,
      structures: this.structures.map((s) => ({
        id: s.id,
        type: s.type,
        col: s.col,
        row: s.row,
        x: s.x,
        y: s.y,
        hp: s.hp,
        animState: s.animState,
      })),
      enemies: this.enemies.map((e) => ({
        id: e.id,
        type: e.type,
        x: Math.round(e.x),
        y: Math.round(e.y),
        hp: e.hp,
        animState: e.animState,
        stunTimer: Number(e.stunTimer.toFixed(2)),
        isBoss: e.isBoss,
      })),
      projectilesCount: this.projectiles.length,
      pickupsCount: this.pickups.length,
    };
  }
}
