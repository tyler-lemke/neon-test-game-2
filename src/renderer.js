import { BUILD_ITEMS, CANVAS_H, CANVAS_W, ENEMY_TYPES, GRID } from "./constants.js";
import { isValidTile, tileToWorld } from "./engine.js";

export class SnowbrawlRenderer {
  constructor(canvas, sprites) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.sprites = sprites;
    this.flashCanvas = document.createElement("canvas");
    this.flashCanvas.width = 128;
    this.flashCanvas.height = 128;
    this.flashCtx = this.flashCanvas.getContext("2d");
  }

  render(engine, input) {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    ctx.save();
    // Screen shake on impacts / boss charge
    if (engine.shakeTimer > 0) {
      const mag = engine.shakeIntensity * (engine.shakeTimer / 0.25);
      const sx = Math.round((Math.random() - 0.5) * 2 * Math.min(engine.shakeIntensity, mag));
      const sy = Math.round((Math.random() - 0.5) * 2 * Math.min(engine.shakeIntensity, mag));
      ctx.translate(sx, sy);
    }

    // 1. Crisp 2x integer backyard arena background
    const bg = this.sprites.bg_yard;
    if (bg) {
      ctx.drawImage(bg, 0, 0, CANVAS_W, CANVAS_H);
    } else {
      ctx.fillStyle = "#e5f2ff";
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    // 2. Ground decals (snow footprints & KO snow angels)
    this._drawGroundDecals(ctx, engine);

    // 3. Prep phase tactical build grid & placement ghost
    if (engine.screen === "playing" && engine.phase === "prep") {
      this._drawBuildGrid(ctx, engine, input);
    }

    // 4. Y-sorted entities (structures, pickups, player, enemies)
    const drawList = [];

    for (const s of engine.structures) {
      drawList.push({
        y: s.type === "trap" ? s.y - 100 : s.y, // ground traps render below standing feet
        draw: () => this._drawStructure(ctx, s),
      });
    }

    for (const pk of engine.pickups) {
      drawList.push({
        y: pk.y,
        draw: () => this._drawPickup(ctx, pk),
      });
    }

    if (engine.screen !== "title") {
      drawList.push({
        y: engine.player.y,
        draw: () => this._drawPlayer(ctx, engine),
      });
    }

    for (const e of engine.enemies) {
      drawList.push({
        y: e.y,
        draw: () => this._drawEnemy(ctx, e, engine.time),
      });
    }

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) {
      item.draw();
    }

    // 5. Projectiles (snowballs, rock-balls, catapult boulders)
    this._drawProjectiles(ctx, engine);

    // 6. Snow burst particles & floating combat callouts
    this._drawParticles(ctx, engine);
    this._drawFloatingTexts(ctx, engine);

    // 7. Ambient falling pixel snow
    this._drawSnowfall(ctx, engine);

    // 8. Combat aim reticle & charge indicator
    if (engine.screen === "playing" && engine.phase === "combat" && !engine.paused) {
      this._drawAimReticle(ctx, engine, input);
    }

    // 9. Boss health bar
    const boss = engine.enemies.find((e) => e.isBoss);
    if (boss && engine.screen === "playing") {
      this._drawBossBar(ctx, boss);
    }

    // 10. Dramatic pixel wave banner
    if (engine.screen === "playing" && engine.bannerTimer > 0) {
      this._drawBanner(ctx, engine);
    }

    ctx.restore();
  }

  _drawGroundDecals(ctx, engine) {
    // Footprints
    for (const fp of engine.footprints) {
      const alpha = Math.min(0.45, (fp.life / fp.maxLife) * 0.45);
      ctx.fillStyle = `rgba(128, 162, 206, ${alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(fp.x - 4), Math.round(fp.y), 3, 2);
      ctx.fillRect(Math.round(fp.x + 2), Math.round(fp.y + 2), 3, 2);
    }

    // KO'd snow angel imprints
    for (const sa of engine.snowAngels) {
      const alpha = Math.min(0.5, (sa.life / sa.maxLife) * 0.5);
      ctx.fillStyle = `rgba(140, 178, 224, ${alpha.toFixed(2)})`;
      const x = Math.round(sa.x);
      const y = Math.round(sa.y);
      ctx.fillRect(x - 10, y - 4, 20, 6);
      ctx.fillRect(x - 4, y - 10, 8, 20);
      ctx.fillRect(x - 8, y + 6, 5, 5);
      ctx.fillRect(x + 3, y + 6, 5, 5);
    }
  }

  _drawBuildGrid(ctx, engine, input) {
    ctx.save();
    ctx.strokeStyle = "rgba(42, 92, 168, 0.16)";
    ctx.lineWidth = 1;
    for (let c = 0; c <= GRID.cols; c++) {
      const x = GRID.originX + c * GRID.tileSize + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, GRID.originY);
      ctx.lineTo(x, GRID.originY + GRID.rows * GRID.tileSize);
      ctx.stroke();
    }
    for (let r = 0; r <= GRID.rows; r++) {
      const y = GRID.originY + r * GRID.tileSize + 0.5;
      ctx.beginPath();
      ctx.moveTo(GRID.originX, y);
      ctx.lineTo(GRID.originX + GRID.cols * GRID.tileSize, y);
      ctx.stroke();
    }

    const tile = engine.getPlacementTile(input);
    if (isValidTile(tile.col, tile.row)) {
      const pos = tileToWorld(tile.col, tile.row);
      const check = engine.canPlaceAt(tile.col, tile.row);
      const item = BUILD_ITEMS[engine.selectedBuild];
      const tx = GRID.originX + tile.col * GRID.tileSize;
      const ty = GRID.originY + tile.row * GRID.tileSize;

      // Range circle for decoy/catapult
      const range = item.range || item.aggroRange || 0;
      if (range > 0) {
        ctx.beginPath();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = check.ok ? "rgba(40, 160, 255, 0.45)" : "rgba(255, 80, 90, 0.35)";
        ctx.lineWidth = 2;
        ctx.arc(pos.x, pos.y, range, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.fillStyle = check.ok ? "rgba(56, 211, 128, 0.28)" : "rgba(255, 76, 97, 0.30)";
      ctx.fillRect(tx + 1, ty + 1, GRID.tileSize - 2, GRID.tileSize - 2);
      ctx.strokeStyle = check.ok ? "#1bb867" : "#e63946";
      ctx.lineWidth = 2;
      ctx.strokeRect(tx + 1, ty + 1, GRID.tileSize - 2, GRID.tileSize - 2);

      // Ghost preview of generated pixel sprite
      const sp = this.sprites[item.sprite];
      if (sp) {
        ctx.globalAlpha = 0.72;
        const dw = item.id === "wall" ? 42 : sp.width;
        const dh = item.id === "wall" ? 26 : sp.height;
        ctx.drawImage(sp, Math.round(pos.x - dw / 2), Math.round(pos.y - dh + 14), dw, dh);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }

  _drawShadow(ctx, x, y, rx, ry) {
    ctx.fillStyle = "rgba(26, 48, 86, 0.24)";
    ctx.beginPath();
    ctx.ellipse(Math.round(x), Math.round(y), rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawSpriteWithFlash(ctx, sprite, x, y, w, h, flash = false, flipX = false, tilt = 0) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    if (tilt !== 0) ctx.rotate(tilt);
    if (flipX) ctx.scale(-1, 1);

    if (flash) {
      const fw = Math.min(128, sprite.width);
      const fh = Math.min(128, sprite.height);
      const fctx = this.flashCtx;
      fctx.clearRect(0, 0, 128, 128);
      fctx.imageSmoothingEnabled = false;
      fctx.globalCompositeOperation = "source-over";
      fctx.drawImage(sprite, 0, 0, fw, fh);
      fctx.globalCompositeOperation = "source-atop";
      fctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      fctx.fillRect(0, 0, fw, fh);
      ctx.drawImage(this.flashCanvas, 0, 0, fw, fh, Math.round(-w / 2), Math.round(-h), w, h);
    } else {
      ctx.drawImage(sprite, Math.round(-w / 2), Math.round(-h), w, h);
    }
    ctx.restore();
  }

  _drawStructure(ctx, s) {
    const spec = BUILD_ITEMS[s.type];
    let spriteKey = spec.sprite;
    if (s.type === "wall" && s.hp <= Math.ceil(s.maxHp / 2)) {
      spriteKey = spec.damagedSprite;
    }
    const sp = this.sprites[spriteKey];
    if (!sp) return;

    const wobbleAngle = s.wobble > 0 ? Math.sin(s.wobble * 45) * 0.14 : 0;
    const recoilY = s.recoil > 0 ? -Math.sin((s.recoil / 0.35) * Math.PI) * 5 : 0;
    const springY = s.springAnim > 0 ? -Math.sin((s.springAnim / 0.45) * Math.PI) * 14 : 0;

    let dw = sp.width;
    let dh = sp.height;
    if (s.type === "wall") {
      dw = 42;
      dh = 26;
    } else if (s.type === "trap") {
      dw = 34;
      dh = 34;
    } else if (s.type === "catapult") {
      dw = 44;
      dh = 46;
    } else if (s.type === "snowman") {
      dw = 36;
      dh = 48;
    }

    this._drawShadow(ctx, s.x, s.y + 11, Math.round(dw * 0.42), 7);
    this._drawSpriteWithFlash(
      ctx,
      sp,
      s.x,
      s.y + 14 + recoilY + springY,
      dw,
      dh,
      s.hitFlash > 0,
      false,
      wobbleAngle
    );

    // Subtle HP pips when damaged
    if (s.hp < s.maxHp) {
      const barW = 28;
      const bx = Math.round(s.x - barW / 2);
      const by = Math.round(s.y - dh + 6);
      ctx.fillStyle = "#162038";
      ctx.fillRect(bx - 1, by - 1, barW + 2, 6);
      ctx.fillStyle = "#3a4c70";
      ctx.fillRect(bx, by, barW, 4);
      ctx.fillStyle = s.hp === 1 ? "#ff595e" : "#6be585";
      ctx.fillRect(bx, by, Math.round((s.hp / s.maxHp) * barW), 4);
    }
  }

  _drawPickup(ctx, pk) {
    const sp = this.sprites[pk.type === "cocoa" ? "pickup_cocoa" : "pickup_goldrock"];
    if (!sp) return;
    const bob = Math.round(Math.sin(pk.bob) * 4);
    if (pk.life < 2.5 && Math.floor(pk.life * 10) % 2 === 0) return;

    this._drawShadow(ctx, pk.x, pk.y + 8, 10, 4);

    // Subtle golden sparkle halo
    ctx.fillStyle =
      pk.type === "cocoa" ? "rgba(255, 118, 144, 0.25)" : "rgba(255, 214, 70, 0.30)";
    ctx.beginPath();
    ctx.arc(Math.round(pk.x), Math.round(pk.y - 6 + bob), 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(
      sp,
      Math.round(pk.x - sp.width / 2),
      Math.round(pk.y - sp.height + 6 + bob),
      sp.width,
      sp.height
    );
  }

  _drawPlayer(ctx, engine) {
    const p = engine.player;
    const sp = this.sprites.player_brian;
    if (!sp) return;

    // Invulnerability blink
    if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 14) % 2 === 0) {
      return;
    }

    const moving = Math.hypot(p.vx, p.vy) > 5;
    const bobY = moving ? Math.abs(Math.sin(p.walkCycle)) * -4 : Math.sin(engine.time * 3) * -1;
    const tilt = moving ? Math.sin(p.walkCycle) * 0.08 : 0;
    const lunge = p.throwAnim > 0 ? Math.sin((p.throwAnim / 0.22) * Math.PI) * 4 : 0;
    const flipX = p.facingX < -0.15;

    this._drawShadow(ctx, p.x, p.y + 10, 14, 6);

    // Golden rock aura when powerup is active!
    if (p.goldRockTimer > 0) {
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(Math.round(p.x), Math.round(p.y + 9), 18, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const dw = 28;
    const dh = 52;
    this._drawSpriteWithFlash(
      ctx,
      sp,
      p.x + p.facingX * lunge,
      p.y + 13 + bobY + p.facingY * lunge * 0.5,
      dw,
      dh,
      p.hitFlash > 0,
      flipX,
      tilt
    );

    // Charge rock-snowball gauge below Brian
    if (engine.charging && engine.phase === "combat") {
      const pct = Math.min(1, engine.chargeTime / 0.42);
      const barW = 32;
      const bx = Math.round(p.x - barW / 2);
      const by = Math.round(p.y + 17);
      ctx.fillStyle = "#121a30";
      ctx.fillRect(bx - 1, by - 1, barW + 2, 6);
      ctx.fillStyle = pct >= 1 ? "#ffd166" : "#67d5ff";
      ctx.fillRect(bx, by, Math.round(barW * pct), 4);
    }
  }

  _drawEnemy(ctx, e, time) {
    const spec = ENEMY_TYPES[e.type];
    const sp = this.sprites[spec.sprite];
    if (!sp) return;

    const bobY = e.isBoss
      ? Math.sin(e.walkCycle * 1.4) * 1.5
      : Math.abs(Math.sin(e.walkCycle)) * -3.5;
    const tilt = e.isBoss
      ? e.bossState === "windup"
        ? Math.sin(time * 42) * 0.08
        : 0
      : Math.sin(e.walkCycle) * 0.08;
    const flipX = e.isBoss ? e.bossDir < 0 : e.vx < -8;

    const scale = e.isBoss ? 1.08 : 1.02;
    const dw = Math.round(sp.width * scale);
    const dh = Math.round(sp.height * scale);

    this._drawShadow(ctx, e.x, e.y + 10, Math.round(dw * 0.4), e.isBoss ? 11 : 6);

    // Boss warning glow during windup/charge
    if (e.isBoss && (e.bossState === "windup" || e.bossState === "charge")) {
      ctx.fillStyle = "rgba(255, 89, 94, 0.25)";
      ctx.beginPath();
      ctx.ellipse(Math.round(e.x), Math.round(e.y + 8), 42, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    this._drawSpriteWithFlash(
      ctx,
      sp,
      e.x,
      e.y + 13 + bobY,
      dw,
      dh,
      e.hitFlash > 0,
      flipX,
      tilt
    );

    // Dizzy orbiting pixel stars when stunned by Spring Trap!
    if (e.stunTimer > 0) {
      for (let i = 0; i < 3; i++) {
        const ang = time * 8 + (i * Math.PI * 2) / 3;
        const sx = Math.round(e.x + Math.cos(ang) * 14);
        const sy = Math.round(e.y - dh + 10 + Math.sin(ang) * 4);
        ctx.fillStyle = "#1a2342";
        ctx.fillRect(sx - 3, sy - 3, 6, 6);
        ctx.fillStyle = "#ffe066";
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
      }
    }

    // Mini health bar for damaged multi-HP non-boss enemies (e.g. Bully Giant)
    if (!e.isBoss && e.maxHp > 1 && e.hp < e.maxHp) {
      const barW = 28;
      const bx = Math.round(e.x - barW / 2);
      const by = Math.round(e.y - dh + 4);
      ctx.fillStyle = "#121a30";
      ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
      ctx.fillStyle = "#ff595e";
      ctx.fillRect(bx, by, Math.round((e.hp / e.maxHp) * barW), 3);
    }
  }

  _drawProjectiles(ctx, engine) {
    const rockSprite = this.sprites.proj_rockball;
    const goldSprite = this.sprites.pickup_goldrock;

    for (const pr of engine.projectiles) {
      const x = Math.round(pr.x);
      const y = Math.round(pr.y);
      const shadowOffset = pr.kind === "boulder" ? 16 : 9;

      this._drawShadow(ctx, x, y + shadowOffset, pr.radius - 1, 3);

      if (pr.kind === "goldrock" && goldSprite) {
        ctx.drawImage(goldSprite, x - 11, y - 11, 22, 22);
      } else if ((pr.kind === "rockball" || pr.kind === "boulder") && rockSprite) {
        const sz = pr.kind === "boulder" ? 24 : 18;
        ctx.drawImage(rockSprite, x - sz / 2, y - sz / 2, sz, sz);
      } else if (pr.team === "player" && rockSprite) {
        ctx.drawImage(rockSprite, x - 7, y - 7, 14, 14);
      } else {
        // Enemy snowball: crisp dark navy outlined pixel circle with ice-blue shading
        ctx.fillStyle = "#16203e";
        ctx.beginPath();
        ctx.arc(x, y, pr.radius + 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f2f9ff";
        ctx.beginPath();
        ctx.arc(x, y, pr.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffccd5";
        ctx.fillRect(x - 2, y - 2, 3, 3);
      }
    }
  }

  _drawParticles(ctx, engine) {
    for (const pt of engine.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#172242";
      ctx.fillRect(Math.round(pt.x) - 1, Math.round(pt.y) - 1, pt.size + 2, pt.size + 2);
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
  }

  _drawFloatingTexts(ctx, engine) {
    ctx.save();
    ctx.font = "bold 12px 'Courier New', monospace";
    ctx.textAlign = "center";
    for (const ft of engine.floatingTexts) {
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.globalAlpha = alpha;
      const x = Math.round(ft.x);
      const y = Math.round(ft.y);
      ctx.fillStyle = "#101830";
      ctx.fillText(ft.text, x + 1, y + 1);
      ctx.fillText(ft.text, x - 1, y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, x, y);
    }
    ctx.restore();
  }

  _drawSnowfall(ctx, engine) {
    for (const f of engine.snowflakes) {
      ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(f.x), Math.round(f.y), f.size, f.size);
    }
  }

  _drawAimReticle(ctx, engine, input) {
    if (!input.mouse.active || !input.mouse.inside) return;
    const x = Math.round(input.mouse.x);
    const y = Math.round(input.mouse.y);
    ctx.save();
    ctx.strokeStyle = "#141d38";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = engine.charging && engine.chargeTime >= 0.42 ? "#ffd166" : "#ff595e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 1, y - 1, 2, 2);
    ctx.restore();
  }

  _drawBossBar(ctx, boss) {
    const barW = 280;
    const barH = 14;
    const bx = Math.round((CANVAS_W - barW) / 2);
    const by = 14;

    ctx.save();
    ctx.fillStyle = "#101830";
    ctx.fillRect(bx - 4, by - 4, barW + 8, barH + 22);
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    ctx.strokeRect(bx - 4, by - 4, barW + 8, barH + 22);

    ctx.font = "bold 11px 'Courier New', monospace";
    ctx.fillStyle = "#ffd166";
    ctx.textAlign = "center";
    ctx.fillText("BOSS: THE SNOWPLOW", CANVAS_W / 2, by + 8);

    ctx.fillStyle = "#2b3552";
    ctx.fillRect(bx, by + 13, barW, 8);
    ctx.fillStyle = "#ff4d5a";
    ctx.fillRect(bx, by + 13, Math.round((boss.hp / boss.maxHp) * barW), 8);
    ctx.restore();
  }

  _drawBanner(ctx, engine) {
    const alpha = Math.min(1, engine.bannerTimer * 1.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    const w = 420;
    const h = 58;
    const x = Math.round((CANVAS_W - w) / 2);
    const y = 74;

    ctx.fillStyle = "rgba(16, 24, 48, 0.92)";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#8ce0ff";
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);

    ctx.textAlign = "center";
    ctx.font = "bold 18px 'Courier New', monospace";
    ctx.fillStyle = "#ffe87a";
    ctx.fillText(engine.bannerText, CANVAS_W / 2, y + 26);

    if (engine.bannerSubtext) {
      ctx.font = "bold 12px 'Courier New', monospace";
      ctx.fillStyle = "#d9f3ff";
      ctx.fillText(engine.bannerSubtext, CANVAS_W / 2, y + 46);
    }
    ctx.restore();
  }
}
