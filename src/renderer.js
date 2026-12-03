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

  render(engine, input, viewport = null) {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    const vp = viewport?.state || {
      vw: CANVAS_W,
      vh: CANVAS_H,
      dpr: 1,
      scale: 1,
      ox: 0,
      oy: 0,
      worldVisible: { minX: 0, maxX: CANVAS_W, minY: 0, maxY: CANVAS_H },
    };

    // Reset transform & fill entire full-bleed viewport with exact snow base color from bg_yard
    ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);
    ctx.fillStyle = "#e6f9fd";
    ctx.fillRect(0, 0, vp.vw, vp.vh);

    let shakeX = 0;
    let shakeY = 0;
    if (engine.shakeTimer > 0) {
      const mag = engine.shakeIntensity * (engine.shakeTimer / 0.25);
      shakeX = Math.round((Math.random() - 0.5) * 2 * Math.min(engine.shakeIntensity, mag));
      shakeY = Math.round((Math.random() - 0.5) * 2 * Math.min(engine.shakeIntensity, mag));
    }

    ctx.save();
    ctx.setTransform(
      vp.scale * vp.dpr,
      0,
      0,
      vp.scale * vp.dpr,
      (vp.ox + shakeX * vp.scale) * vp.dpr,
      (vp.oy + shakeY * vp.scale) * vp.dpr
    );
    ctx.imageSmoothingEnabled = false;

    // 0. Seamless extended winter scenery beyond 640x480 (snowdrifts, north lane, pine woods, snowy apron)
    if (viewport) {
      this._drawExtendedWorldBg(ctx, vp.worldVisible);
    }

    // 1. Crisp 2x integer backyard arena background
    const bg = this.sprites.bg_yard;
    if (bg) {
      ctx.drawImage(bg, 0, 0, CANVAS_W, CANVAS_H);
    } else {
      ctx.fillStyle = "#e6f9fd";
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    // Seamless edge snowbanks & corner pines so bg_yard melts cleanly into the extended world
    if (viewport) {
      this._drawExtendedWorldEdgeBlend(ctx, vp.worldVisible);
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
    this._drawFloatingTexts(ctx, engine, vp.scale);

    // 7. Ambient falling pixel snow across the entire visible screen
    this._drawSnowfall(ctx, engine, vp.worldVisible);

    // 8. Combat aim reticle
    if (engine.screen === "playing" && engine.phase === "combat" && !engine.paused) {
      this._drawAimReticle(ctx, engine, input);
    }

    // 9-10. Fallback canvas boss bar & wave banner only if no DOM viewport overlay
    if (!viewport) {
      const boss = engine.enemies.find((e) => e.isBoss);
      if (boss && engine.screen === "playing") {
        this._drawBossBar(ctx, boss);
      }
      if (engine.screen === "playing" && engine.bannerTimer > 0) {
        this._drawBanner(ctx, engine);
      }
    }

    ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  _drawExtendedWorldBg(ctx, vis) {
    const minX = Math.floor(vis.minX) - 60;
    const maxX = Math.ceil(vis.maxX) + 60;
    const minY = Math.floor(vis.minY) - 60;
    const maxY = Math.ceil(vis.maxY) + 60;

    // Subtle winter horizon tint at very top (behind HUD)
    if (minY < 0) {
      const topGrad = ctx.createLinearGradient(0, minY, 0, 18);
      topGrad.addColorStop(0, "#cde5fb");
      topGrad.addColorStop(1, "#e6f9fd");
      ctx.fillStyle = topGrad;
      ctx.fillRect(minX, minY, maxX - minX, 18 - minY);

      // Continue snowy north lane & snowbank borders cleanly up behind the top HUD
      ctx.fillStyle = "#d3e6fc";
      ctx.fillRect(236, minY, 168, Math.max(0, 10 - minY));
      ctx.fillStyle = "#e8faff";
      ctx.fillRect(244, minY, 152, Math.max(0, 10 - minY));
    }

    // Soft layered winter apron below the backyard fence (y > 480) matching 16-bit pixel-art style
    if (maxY > CANVAS_H) {
      const botGrad = ctx.createLinearGradient(0, CANVAS_H - 6, 0, maxY);
      botGrad.addColorStop(0, "#e6f9fd");
      botGrad.addColorStop(0.36, "#dcf1fc");
      botGrad.addColorStop(1, "#cbe2f8");
      ctx.fillStyle = botGrad;
      ctx.fillRect(minX, CANVAS_H - 6, maxX - minX, maxY - (CANVAS_H - 6));

      // Short organic pixel-stepped snow stoop outside south gate (fades softly by y=532, no hard stripes)
      const stoopGrad = ctx.createLinearGradient(0, CANVAS_H - 4, 0, CANVAS_H + 56);
      stoopGrad.addColorStop(0, "rgba(255, 255, 255, 0.34)");
      stoopGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = stoopGrad;
      ctx.fillRect(264, CANVAS_H - 4, 112, 42);
      ctx.fillRect(280, CANVAS_H + 38, 80, 18);

      // Handcrafted 16-bit pixel-stepped snowbanks (matching bg_yard's #cfdeff drift aesthetic)
      const drawPixelDrift = (x, y, w, h, shadowCol, highlightCol) => {
        const px = 4; // 4-world-px chunky 16-bit grid steps
        const rx = Math.round(x / px) * px;
        const ry = Math.round(y / px) * px;
        ctx.fillStyle = shadowCol;
        ctx.fillRect(rx + px * 3, ry, w - px * 6, px);
        ctx.fillRect(rx + px, ry + px, w - px * 2, h - px * 2);
        ctx.fillRect(rx, ry + px * 2, w, Math.max(px, h - px * 3));
        ctx.fillStyle = highlightCol;
        ctx.fillRect(rx + px * 4, ry + px, Math.max(px * 4, w - px * 8), px);
        ctx.fillRect(rx + px * 2, ry + px * 2, Math.max(px * 4, w - px * 6), px);
      };

      drawPixelDrift(56, 520, 152, 20, "rgba(186, 214, 245, 0.58)", "rgba(246, 253, 255, 0.7)");
      drawPixelDrift(428, 528, 156, 20, "rgba(186, 214, 245, 0.58)", "rgba(246, 253, 255, 0.7)");
      drawPixelDrift(212, 592, 212, 22, "rgba(178, 208, 242, 0.52)", "rgba(244, 252, 255, 0.62)");
      drawPixelDrift(72, 676, 176, 20, "rgba(172, 202, 238, 0.5)", "rgba(240, 250, 255, 0.52)");
      drawPixelDrift(392, 688, 176, 20, "rgba(172, 202, 238, 0.5)", "rgba(240, 250, 255, 0.52)");
      drawPixelDrift(236, 774, 168, 18, "rgba(168, 198, 235, 0.45)", "rgba(238, 249, 255, 0.45)");

      // Subtle 16-bit snow pebble/sparkle flecks matching the yard texture
      const flecks = [
        [108, 560], [182, 548], [298, 552], [356, 568], [486, 562], [540, 588],
        [144, 628], [268, 640], [380, 624], [510, 646], [220, 720], [424, 732],
        [312, 704], [120, 760], [512, 766], [284, 824], [362, 840],
      ];
      ctx.fillStyle = "rgba(175, 206, 240, 0.55)";
      for (const [fx, fy] of flecks) {
        if (fy < maxY) {
          ctx.fillRect(fx, fy, 4, 4);
        }
      }
    }

    // Soft winter sky/snow vignette in left and right landscape gutters
    if (minX < 0) {
      const leftGrad = ctx.createLinearGradient(minX, 0, 8, 0);
      leftGrad.addColorStop(0, "#cfe6fb");
      leftGrad.addColorStop(1, "#e6f9fd");
      ctx.fillStyle = leftGrad;
      ctx.fillRect(minX, minY, 8 - minX, maxY - minY);
    }
    if (maxX > CANVAS_W) {
      const rightGrad = ctx.createLinearGradient(CANVAS_W - 8, 0, maxX, 0);
      rightGrad.addColorStop(0, "#e6f9fd");
      rightGrad.addColorStop(1, "#cfe6fb");
      ctx.fillStyle = rightGrad;
      ctx.fillRect(CANVAS_W - 8, minY, maxX - (CANVAS_W - 8), maxY - minY);
    }
  }

  _drawExtendedWorldEdgeBlend(ctx, vis) {
    const pine = this.sprites.prop_pine;
    const minX = vis.minX;
    const maxX = vis.maxX;
    const minY = vis.minY;
    const maxY = vis.maxY;

    // 1. Feathered snow seam-blends strictly outside the wooden fence (fence is x: 32..608, y: 40..452)
    //    so any clipped pixels on the outer 12px perimeter of bg_yard.png melt invisibly into #e6f9fd.
    if (minX < 2) {
      const lg = ctx.createLinearGradient(-4, 0, 18, 0);
      lg.addColorStop(0, "#e6f9fd");
      lg.addColorStop(0.45, "#e6f9fd");
      lg.addColorStop(1, "rgba(230, 249, 253, 0)");
      ctx.fillStyle = lg;
      ctx.fillRect(-6, -4, 24, CANVAS_H + 8);
    }
    if (maxX > CANVAS_W - 2) {
      const rg = ctx.createLinearGradient(CANVAS_W - 18, 0, CANVAS_W + 4, 0);
      rg.addColorStop(0, "rgba(230, 249, 253, 0)");
      rg.addColorStop(0.55, "#e6f9fd");
      rg.addColorStop(1, "#e6f9fd");
      ctx.fillStyle = rg;
      ctx.fillRect(CANVAS_W - 18, -4, 24, CANVAS_H + 8);
    }
    if (minY < 2) {
      const tg = ctx.createLinearGradient(0, -4, 0, 14);
      tg.addColorStop(0, "#e6f9fd");
      tg.addColorStop(0.4, "#e6f9fd");
      tg.addColorStop(1, "rgba(230, 249, 253, 0)");
      ctx.fillStyle = tg;
      ctx.fillRect(-4, -6, CANVAS_W + 8, 20);
    }
    if (maxY > CANVAS_H - 2) {
      const bg = ctx.createLinearGradient(0, CANVAS_H - 18, 0, CANVAS_H + 6);
      bg.addColorStop(0, "rgba(230, 249, 253, 0)");
      bg.addColorStop(0.65, "#e6f9fd");
      bg.addColorStop(1, "#e6f9fd");
      ctx.fillStyle = bg;
      ctx.fillRect(-4, CANVAS_H - 18, CANVAS_W + 8, 24);
    }

    if (!pine) return;
    const pw = pine.width * 1.45;
    const ph = pine.height * 1.45;

    const drawPine = (x, y, scaleMul = 1) => {
      const w = Math.round(pw * scaleMul);
      const h = Math.round(ph * scaleMul);
      if (x + w < minX - 24 || x > maxX + 24 || y + h < minY - 24 || y > maxY + 24) return;
      this._drawShadow(ctx, x + w * 0.5, y + h - 4, w * 0.36, 6);
      ctx.drawImage(pine, Math.round(x), Math.round(y), w, h);
    };

    // North woodland corners extending above y = 0 behind top HUD
    if (minY < -4) {
      drawPine(-24, -76, 1.08);
      drawPine(44, -90, 0.96);
      drawPine(122, -82, 0.92);
      drawPine(462, -84, 0.92);
      drawPine(532, -92, 0.98);
      drawPine(600, -76, 1.08);
    }

    // West pine woods: inner seam-bridging trees sit right across x = 0 (outside the fence)
    if (minX < -6) {
      drawPine(-184, 24, 1.14);
      drawPine(-110, -24, 1.06);
      drawPine(-34, -14, 1.0);
      drawPine(-78, 74, 0.98);
      drawPine(-38, 120, 0.94);
      drawPine(-172, 162, 1.08);
      drawPine(-96, 224, 0.96);
      drawPine(-36, 256, 0.95);
      drawPine(-190, 310, 1.12);
      drawPine(-88, 368, 1.04);
      drawPine(-34, 386, 1.02);
      drawPine(-154, 434, 1.0);
    }

    // East pine woods: inner seam-bridging trees sit right across x = 640 (outside the fence)
    if (maxX > CANVAS_W + 6) {
      drawPine(718, 28, 1.14);
      drawPine(648, -22, 1.06);
      drawPine(608, -12, 1.0);
      drawPine(646, 78, 0.96);
      drawPine(612, 124, 0.94);
      drawPine(712, 168, 1.08);
      drawPine(656, 232, 0.95);
      drawPine(610, 260, 0.95);
      drawPine(722, 314, 1.12);
      drawPine(650, 372, 1.04);
      drawPine(608, 388, 1.02);
      drawPine(704, 436, 1.0);
    }

    // South perimeter framing pines tucked neatly at outer edges, clear of thumb controls
    if (maxY > CANVAS_H + 10) {
      drawPine(-18, 444, 1.02);
      drawPine(594, 444, 1.02);
      drawPine(-6, 536, 0.92);
      drawPine(584, 540, 0.92);
      drawPine(-16, 650, 0.96);
      drawPine(592, 654, 0.96);
      drawPine(284, 836, 0.88);
    }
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

  _drawFloatingTexts(ctx, engine, scale = 1) {
    ctx.save();
    const effectiveScale = Math.max(0.45, Math.min(1, scale || 1));
    const worldFontPx = Math.max(12, Math.round(12 / effectiveScale));
    ctx.font = `900 ${worldFontPx}px 'Courier New', monospace`;
    ctx.textAlign = "center";
    for (const ft of engine.floatingTexts) {
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.globalAlpha = alpha;
      const x = Math.round(ft.x);
      const y = Math.round(ft.y);
      ctx.fillStyle = "#0e1730";
      ctx.fillText(ft.text, x + 1, y + 1);
      ctx.fillText(ft.text, x - 1, y + 1);
      ctx.fillText(ft.text, x + 1, y - 1);
      ctx.fillText(ft.text, x - 1, y - 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, x, y);
    }
    ctx.restore();
  }

  _drawSnowfall(ctx, engine, vis = null) {
    if (!vis) {
      for (const f of engine.snowflakes) {
        ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha.toFixed(2)})`;
        ctx.fillRect(Math.round(f.x), Math.round(f.y), f.size, f.size);
      }
      return;
    }
    const spanX = Math.max(CANVAS_W, vis.maxX - vis.minX);
    const spanY = Math.max(CANVAS_H, vis.maxY - vis.minY);
    for (const f of engine.snowflakes) {
      const nx = vis.minX + (f.x / CANVAS_W) * spanX;
      const ny = vis.minY + (f.y / CANVAS_H) * spanY;
      ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(nx), Math.round(ny), f.size, f.size);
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
