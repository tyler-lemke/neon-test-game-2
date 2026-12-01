import { BUILD_ITEMS, CANVAS_H, CANVAS_W, GRID } from "./constants.js";
import { isValidTile, tileToWorld } from "./engine.js";
import {
  getEnemyRenderAnim,
  getPlayerRenderAnim,
  getStructureRenderAnim,
} from "./animator.js";

export class SnowbrawlRenderer {
  constructor(canvas, sprites, sheets) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.sprites = sprites;
    this.sheets = sheets;
    this.flashCanvas = document.createElement("canvas");
    this.flashCanvas.width = 128;
    this.flashCanvas.height = 128;
    this.flashCtx = this.flashCanvas.getContext("2d");
  }

  render(engine, input) {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    ctx.save();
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

    // 2. Ground decals (snow footprints, KO snow angels, expanding impact rings)
    this._drawGroundDecals(ctx, engine);
    this._drawImpactRings(ctx, engine);

    // 3. Prep phase tactical build grid & placement ghost
    if (engine.screen === "playing" && engine.phase === "prep") {
      this._drawBuildGrid(ctx, engine, input);
    }

    // 4. Y-sorted entities (structures, pickups, player, enemies)
    const drawList = [];

    for (const s of engine.structures) {
      drawList.push({
        y: s.type === "trap" ? s.y - 100 : s.y,
        draw: () => this._drawStructure(ctx, s, engine.time),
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

    // 5. Projectiles with parabolic arc height, shadows, and spin!
    this._drawProjectiles(ctx, engine);

    // 6. Snow burst particles & floating combat callouts
    this._drawParticles(ctx, engine);
    this._drawFloatingTexts(ctx, engine);

    // 7. Ambient falling pixel snow
    this._drawSnowfall(ctx, engine);

    // 8. Combat aim reticle
    if (engine.screen === "playing" && engine.phase === "combat" && !engine.paused) {
      this._drawAimReticle(ctx, engine, input);
    }

    // 9. Boss health bar
    const boss = engine.enemies.find((e) => e.isBoss);
    if (boss && engine.screen === "playing") {
      this._drawBossBar(ctx, boss);
    }

    // 10. Wave announcement banner
    if (engine.screen === "playing" && engine.bannerTimer > 0) {
      this._drawBanner(ctx, engine);
    }

    ctx.restore();
  }

  _drawGroundDecals(ctx, engine) {
    for (const fp of engine.footprints) {
      const alpha = Math.min(0.45, (fp.life / fp.maxLife) * 0.45);
      ctx.fillStyle = `rgba(128, 162, 206, ${alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(fp.x - 4), Math.round(fp.y), 3, 2);
      ctx.fillRect(Math.round(fp.x + 2), Math.round(fp.y + 2), 3, 2);
    }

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

  _drawImpactRings(ctx, engine) {
    for (const r of engine.impactRings) {
      const progress = 1 - r.life / r.maxLife;
      const radius = 6 + progress * r.maxRadius;
      const alpha = (1 - progress) * 0.85;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1.5, 3.5 * (1 - progress));
      ctx.beginPath();
      ctx.ellipse(Math.round(r.x), Math.round(r.y), radius, radius * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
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
      const tx = GRID.originX + tile.col * GRID.tileSize;
      const ty = GRID.originY + tile.row * GRID.tileSize;

      if (engine.refundMode) {
        const hasStruct = engine.structures.some((s) => s.col === tile.col && s.row === tile.row);
        ctx.fillStyle = hasStruct ? "rgba(255, 209, 102, 0.34)" : "rgba(180, 200, 225, 0.16)";
        ctx.fillRect(tx + 1, ty + 1, GRID.tileSize - 2, GRID.tileSize - 2);
        ctx.strokeStyle = hasStruct ? "#ffd166" : "#8ba7c7";
        ctx.lineWidth = 2;
        ctx.strokeRect(tx + 1, ty + 1, GRID.tileSize - 2, GRID.tileSize - 2);
        ctx.restore();
        return;
      }

      const check = engine.canPlaceAt(tile.col, tile.row);
      const item = BUILD_ITEMS[engine.selectedBuild];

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
    ctx.ellipse(Math.round(x), Math.round(y), Math.max(2, rx), Math.max(1.5, ry), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draws a single cell from a horizontal sprite sheet with squash/stretch, flip, tilt, and hit flash!
  _drawSheetFrame(ctx, sheet, frameIndex, x, y, drawW, drawH, opts = {}) {
    const {
      flash = false,
      flipX = false,
      tilt = 0,
      scaleX = 1,
      scaleY = 1,
    } = opts;

    const fw = sheet.frameWidth;
    const fh = sheet.frameHeight;
    const sx = (frameIndex % sheet.frames) * fw;

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    if (tilt !== 0) ctx.rotate(tilt);
    ctx.scale((flipX ? -1 : 1) * scaleX, scaleY);

    if (flash) {
      const fctx = this.flashCtx;
      fctx.clearRect(0, 0, 128, 128);
      fctx.imageSmoothingEnabled = false;
      fctx.globalCompositeOperation = "source-over";
      fctx.drawImage(sheet.image, sx, 0, fw, fh, 0, 0, fw, fh);
      fctx.globalCompositeOperation = "source-atop";
      fctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      fctx.fillRect(0, 0, fw, fh);
      ctx.drawImage(this.flashCanvas, 0, 0, fw, fh, Math.round(-drawW / 2), Math.round(-drawH), drawW, drawH);
    } else {
      ctx.drawImage(sheet.image, sx, 0, fw, fh, Math.round(-drawW / 2), Math.round(-drawH), drawW, drawH);
    }

    ctx.restore();
  }

  _drawSpriteWithFlash(ctx, sprite, x, y, w, h, opts = {}) {
    const {
      flash = false,
      flipX = false,
      tilt = 0,
      scaleX = 1,
      scaleY = 1,
    } = opts;

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    if (tilt !== 0) ctx.rotate(tilt);
    ctx.scale((flipX ? -1 : 1) * scaleX, scaleY);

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

  _drawStructure(ctx, s, time) {
    const spec = BUILD_ITEMS[s.type];
    const anim = getStructureRenderAnim(s, time);
    const sheet = anim.sheetKey ? this.sheets[anim.sheetKey] : null;

    let drawH = 44;
    if (sheet) {
      const scale = s.type === "trap" ? 0.92 : s.type === "catapult" ? 0.95 : 0.98;
      const dw = Math.round(sheet.frameWidth * scale);
      const dh = Math.round(sheet.frameHeight * scale);
      drawH = dh;

      const recoilY = s.recoil > 0 ? -Math.sin((s.recoil / 0.32) * Math.PI) * 3 : 0;
      this._drawShadow(ctx, s.x, s.y + 11, Math.round(dw * 0.38), 7);
      this._drawSheetFrame(ctx, sheet, anim.frameIndex, s.x, s.y + 14 + recoilY, dw, dh, {
        flash: s.hitFlash > 0,
        tilt: anim.tilt,
        scaleX: anim.scaleX,
        scaleY: anim.scaleY,
      });
    } else {
      let spriteKey = spec.sprite;
      if (s.type === "wall" && s.hp <= Math.ceil(s.maxHp / 2)) {
        spriteKey = spec.damagedSprite;
      }
      const sp = this.sprites[spriteKey];
      if (!sp) return;
      const dw = s.type === "wall" ? 42 : sp.width;
      const dh = s.type === "wall" ? 26 : sp.height;
      drawH = dh;
      this._drawShadow(ctx, s.x, s.y + 11, Math.round(dw * 0.42), 7);
      this._drawSpriteWithFlash(ctx, sp, s.x, s.y + 14, dw, dh, {
        flash: s.hitFlash > 0,
        tilt: anim.tilt,
        scaleX: anim.scaleX,
        scaleY: anim.scaleY,
      });
    }

    if (s.hp < s.maxHp) {
      const barW = 28;
      const bx = Math.round(s.x - barW / 2);
      const by = Math.round(s.y - drawH + 8);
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

    this._drawShadow(ctx, pk.x, pk.y + 8, 10 - bob * 0.4, 4);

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
    if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 14) % 2 === 0) {
      return;
    }

    const anim = getPlayerRenderAnim(engine);
    const sheet = this.sheets[anim.sheetKey];
    const flipX = p.faceDir < 0;
    const lunge = p.throwAnim > 0 ? Math.sin((p.throwAnim / 0.26) * Math.PI) * 5 : 0;

    this._drawShadow(ctx, p.x, p.y + 10, 14, 6);

    if (p.goldRockTimer > 0) {
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(Math.round(p.x), Math.round(p.y + 9), 19, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (sheet) {
      const dw = sheet.frameWidth;
      const dh = sheet.frameHeight;
      this._drawSheetFrame(
        ctx,
        sheet,
        anim.frameIndex,
        p.x + p.facingX * lunge,
        p.y + 13 + anim.offsetY + p.facingY * lunge * 0.4,
        dw,
        dh,
        {
          flash: p.hitFlash > 0,
          flipX,
          tilt: anim.tilt * p.faceDir,
          scaleX: anim.scaleX,
          scaleY: anim.scaleY,
        }
      );
    }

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
    const anim = getEnemyRenderAnim(e, time);
    const sheet = this.sheets[anim.sheetKey];
    if (!sheet) return;

    const flipX = e.isBoss ? e.bossDir < 0 : e.faceDir < 0;
    const scale = e.isBoss ? 1.06 : 1.0;
    const dw = Math.round(sheet.frameWidth * scale);
    const dh = Math.round(sheet.frameHeight * scale);

    this._drawShadow(ctx, e.x, e.y + 10, e.isBoss ? 34 : 14, e.isBoss ? 11 : 6);

    if (e.isBoss && (e.bossState === "windup" || e.bossState === "charge")) {
      ctx.fillStyle =
        e.bossState === "charge" ? "rgba(255, 89, 94, 0.30)" : "rgba(255, 209, 102, 0.28)";
      ctx.beginPath();
      ctx.ellipse(Math.round(e.x), Math.round(e.y + 8), 46, 17, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    this._drawSheetFrame(ctx, sheet, anim.frameIndex, e.x, e.y + 13 + anim.offsetY, dw, dh, {
      flash: e.hitFlash > 0,
      flipX,
      tilt: anim.tilt,
      scaleX: anim.scaleX,
      scaleY: anim.scaleY,
    });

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
      const groundY = Math.round(pr.y);
      const t = Math.max(0, Math.min(1, 1 - pr.life / (pr.maxLife || 1)));
      const arcZ = Math.round(Math.sin(t * Math.PI) * (pr.arcPeak || 0));
      const y = groundY - arcZ;
      const shadowOffset = pr.kind === "boulder" ? 12 : 9;
      const shadowScale = Math.max(0.55, 1 - arcZ / 95);

      this._drawShadow(
        ctx,
        x,
        groundY + shadowOffset,
        Math.round((pr.radius - 1) * shadowScale),
        Math.max(2, Math.round(3.5 * shadowScale))
      );

      ctx.save();
      ctx.translate(x, y);
      if (pr.team === "player") {
        ctx.rotate(pr.spin);
      }

      if (pr.kind === "goldrock" && goldSprite) {
        ctx.drawImage(goldSprite, -11, -11, 22, 22);
      } else if ((pr.kind === "rockball" || pr.kind === "boulder") && rockSprite) {
        const sz = pr.kind === "boulder" ? 24 : 18;
        ctx.drawImage(rockSprite, -sz / 2, -sz / 2, sz, sz);
      } else if (pr.team === "player" && rockSprite) {
        ctx.drawImage(rockSprite, -7, -7, 14, 14);
      } else {
        ctx.fillStyle = "#16203e";
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius + 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f2f9ff";
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffccd5";
        ctx.fillRect(-2, -2, 3, 3);
      }
      ctx.restore();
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
    if (input.mouse.lastPointerType === "touch" && !input.mouse.leftDown) return;
    const x = Math.round(input.mouse.x);
    const y = Math.round(input.mouse.y);
    const charged = engine.charging && engine.chargeTime >= 0.42;
    const r = charged ? 10 + Math.sin(engine.time * 24) * 1.5 : 8;
    ctx.save();
    ctx.strokeStyle = "#141d38";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = charged ? "#ffd166" : "#ff595e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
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
