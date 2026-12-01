import { test, expect } from "@playwright/test";

async function waitForReady(page) {
  await page.goto("/");
  await page.waitForFunction(() => window.__SNOWBRAWL__?.getState().spritesLoaded === true, null, {
    timeout: 10_000,
  });
}

async function clickCanvasLogical(page, lx, ly, options = {}) {
  const box = await page.locator("#game-canvas").boundingBox();
  if (!box) throw new Error("Canvas bounding box unavailable");
  const cx = box.x + (lx / 640) * box.width;
  const cy = box.y + (ly / 480) * box.height;
  await page.mouse.move(cx, cy);
  await page.mouse.click(cx, cy, options);
}

test.describe("SNOWBRAWL pure-browser E2E suite", () => {
  test("loads cleanly with zero errors and all generated pixel art sprites", async ({ page }) => {
    const errors = [];
    const failedResponses = [];

    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
    });

    await waitForReady(page);

    const state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.spritesLoaded).toBe(true);
    expect(state.loadedSpriteCount).toBe(17);
    expect(state.loadedSheetCount).toBe(8);
    expect(state.totalSheetFrames).toBe(29);
    expect(state.screen).toBe("title");
    expect(state.canvasWidth).toBe(640);
    expect(state.canvasHeight).toBe(480);

    // Ensure all DOM pixel-art images loaded properly
    const brokenImages = await page.evaluate(() =>
      Array.from(document.querySelectorAll("img"))
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.src)
    );
    expect(brokenImages).toEqual([]);

    // Ensure canvas actually drew non-empty pixel data
    const hasPixels = await page.evaluate(() => {
      const c = document.getElementById("game-canvas");
      const ctx = c.getContext("2d");
      const data = ctx.getImageData(120, 120, 80, 80).data;
      let nonZero = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] + data[i + 1] + data[i + 2] > 0) nonZero++;
      }
      return nonZero > 1000;
    });
    expect(hasPixels).toBe(true);

    await expect(page.locator("#title-overlay")).toBeVisible();
    await expect(page.locator("h1")).toHaveText("SNOWBRAWL");

    // Verify favicon, Apple Touch Icons, Android/PWA icons, Web App Manifest, and Service Worker
    const pwaStatus = await page.evaluate(async () => {
      const manifestRes = await fetch("/site.webmanifest");
      const manifest = manifestRes.ok ? await manifestRes.json() : null;
      const urls = [
        "/favicon.ico",
        "/apple-touch-icon.png",
        "/sw.js",
        "/assets/icons/favicon-16x16.png",
        "/assets/icons/favicon-32x32.png",
        "/assets/icons/apple-touch-icon.png",
        "/assets/icons/apple-touch-icon-152x152.png",
        "/assets/icons/apple-touch-icon-167x167.png",
        ...(manifest?.icons?.map((i) => i.src) || []),
      ];
      const checks = await Promise.all(
        urls.map(async (u) => ({ url: u, status: (await fetch(u)).status }))
      );
      let swRegistered = false;
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        swRegistered = Boolean(reg && reg.active);
      }
      return {
        manifestOk: manifestRes.ok,
        display: manifest?.display,
        iconCount: manifest?.icons?.length || 0,
        swRegistered,
        checks,
      };
    });
    expect(pwaStatus.manifestOk).toBe(true);
    expect(pwaStatus.display).toBe("standalone");
    expect(pwaStatus.iconCount).toBe(4);
    expect(pwaStatus.swRegistered).toBe(true);
    for (const c of pwaStatus.checks) {
      expect(c.status, `Expected HTTP 200 for ${c.url}`).toBe(200);
    }

    expect(failedResponses).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("supports both 1999 Classic (1-Hit) and Arcade (3 HP) modes", async ({ page }) => {
    await waitForReady(page);

    // Choose 1999 Classic mode
    await page.click("#mode-classic");
    await expect(page.locator("#mode-classic")).toHaveClass(/active/);
    await page.click("#btn-play");

    let state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.screen).toBe("playing");
    expect(state.mode).toBe("classic1999");
    expect(state.player.hp).toBe(1);
    expect(state.player.maxHp).toBe(1);
    await expect(page.locator("#hud-hearts .hud-heart")).toHaveCount(1);

    // Pause -> Title Screen -> Switch to Arcade mode
    await page.click("#btn-pause");
    await expect(page.locator("#pause-overlay")).toBeVisible();
    await page.click("#btn-pause-title");
    await expect(page.locator("#title-overlay")).toBeVisible();

    await page.click("#mode-arcade");
    await page.click("#btn-play");

    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.mode).toBe("arcade");
    expect(state.player.hp).toBe(3);
    expect(state.player.maxHp).toBe(3);
    await expect(page.locator("#hud-hearts .hud-heart")).toHaveCount(3);
  });

  test("allows fort building, structure hotkeys, budget deduction, and right-click refund during prep phase", async ({
    page,
  }) => {
    await waitForReady(page);
    await page.click("#btn-play");

    let state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.phase).toBe("prep");
    expect(state.snowPoints).toBe(70);

    // Place a Snow Wall (cost 15) at tile col=4, row=3 -> logical (240, 260)
    await page.keyboard.press("Digit1");
    await clickCanvasLogical(page, 240, 260);

    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.structures).toHaveLength(1);
    expect(state.structures[0].type).toBe("wall");
    expect(state.snowPoints).toBe(55);
    await expect(page.locator("#hud-snow")).toHaveText("55");

    // Select Snowman Decoy with key "2" (cost 25) and place at col=8, row=3 -> logical (400, 260)
    await page.keyboard.press("Digit2");
    await expect(page.locator("#build-snowman")).toHaveClass(/selected/);
    await clickCanvasLogical(page, 400, 260);

    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.structures).toHaveLength(2);
    expect(state.structures[1].type).toBe("snowman");
    expect(state.snowPoints).toBe(30);

    // Select Spring Log Trap with key "3" (cost 30) and place at col=6, row=2 -> logical (320, 220)
    await page.keyboard.press("Digit3");
    await clickCanvasLogical(page, 320, 220);

    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.structures).toHaveLength(3);
    expect(state.structures[2].type).toBe("trap");
    expect(state.snowPoints).toBe(0);

    // Right-click the Snow Wall tile to refund +15 Snow Points
    await clickCanvasLogical(page, 240, 260, { button: "right" });

    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.structures).toHaveLength(2);
    expect(state.snowPoints).toBe(15);
    await expect(page.locator("#hud-snow")).toHaveText("15");
  });

  test("handles player movement, wave combat, charged rock-snowballs, and defeating enemies", async ({
    page,
  }) => {
    await waitForReady(page);
    await page.click("#btn-play");

    // Verify WASD movement moves Brian cleanly
    const startPos = await page.evaluate(() => window.__SNOWBRAWL__.getState().player);
    await page.keyboard.down("KeyA");
    await page.waitForTimeout(260);
    await page.keyboard.up("KeyA");
    const movedPos = await page.evaluate(() => window.__SNOWBRAWL__.getState().player);
    expect(movedPos.x).toBeLessThan(startPos.x - 15);

    // Launch Wave 1 immediately via UI button
    await page.click("#btn-start-wave");
    await expect(page.locator("#hud-phase")).toHaveText("SNOWBRAWL!");

    // Wait for first Rival Kid to enter the arena
    await page.waitForFunction(
      () => window.__SNOWBRAWL__.getState().enemies.some((e) => e.y >= 88),
      null,
      { timeout: 6000 }
    );

    // Repeatedly aim at the first enemy and throw charged Mega Rock-Snowballs until at least 1 KO!
    const box = await page.locator("#game-canvas").boundingBox();
    for (let attempt = 0; attempt < 6; attempt++) {
      const state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
      if (state.kidsDefeated >= 1) break;
      const target = state.enemies[0];
      if (!target) {
        await page.waitForTimeout(250);
        continue;
      }
      const cx = box.x + (target.x / 640) * box.width;
      const cy = box.y + (target.y / 480) * box.height;
      await page.mouse.move(cx, cy);
      await page.mouse.down({ button: "left" });
      await page.waitForTimeout(460); // Full Mega Rock-Snowball charge (2 dmg = 1-shot KO on Rival Kid!)
      await page.mouse.up({ button: "left" });
      await page.waitForTimeout(260);
    }

    const afterCombat = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(afterCombat.kidsDefeated).toBeGreaterThanOrEqual(1);
    expect(afterCombat.score).toBeGreaterThan(0);
  });

  test("catapult automatically targets and fires boulders at incoming enemies", async ({ page }) => {
    await waitForReady(page);
    await page.click("#btn-play");

    // Place a Snow Catapult (cost 45) near center yard
    const placed = await page.evaluate(() => window.__SNOWBRAWL__.placeStructure(6, 4, "catapult"));
    expect(placed).toBe(true);

    // Launch Wave 1
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () => window.__SNOWBRAWL__.getState().phase === "combat",
      null,
      { timeout: 4000 }
    );

    // Wait until catapult fires a boulder projectile or scores a hit/KO
    await page.waitForFunction(
      () => {
        const s = window.__SNOWBRAWL__.getState();
        return s.projectilesCount > 0 || s.kidsDefeated > 0 || s.enemies.some((e) => e.hp < 2);
      },
      null,
      { timeout: 7000 }
    );
  });

  test("pause, mute toggle, game over screen, and full restart work end-to-end", async ({ page }) => {
    await waitForReady(page);
    await page.click("#btn-play");

    // Mute toggle via keyboard "M"
    await expect(page.locator("#btn-mute")).toHaveText("SFX: ON");
    await page.keyboard.press("KeyM");
    await expect(page.locator("#btn-mute")).toHaveText("SFX: OFF");
    let state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.muted).toBe(true);
    await page.keyboard.press("KeyM");
    await expect(page.locator("#btn-mute")).toHaveText("SFX: ON");

    // Pause freezes player movement
    await page.keyboard.press("KeyP");
    await expect(page.locator("#pause-overlay")).toBeVisible();
    const frozenPos = await page.evaluate(() => window.__SNOWBRAWL__.getState().player);
    await page.keyboard.down("KeyD");
    await page.waitForTimeout(200);
    await page.keyboard.up("KeyD");
    const stillPos = await page.evaluate(() => window.__SNOWBRAWL__.getState().player);
    expect(stillPos.x).toBe(frozenPos.x);

    // Resume
    await page.click("#btn-resume");
    await expect(page.locator("#pause-overlay")).toBeHidden();

    // Trigger fatal damage -> Game Over screen
    await page.evaluate(() => window.__SNOWBRAWL__.damagePlayer(3));
    await expect(page.locator("#gameover-overlay")).toBeVisible();
    await expect(page.locator("#gameover-overlay h2")).toHaveText("SNOWED OUT!");

    // Click Play Again -> Clean reset
    await page.click("#btn-retry");
    await expect(page.locator("#gameover-overlay")).toBeHidden();
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.screen).toBe("playing");
    expect(state.phase).toBe("prep");
    expect(state.wave).toBe(1);
    expect(state.player.hp).toBe(3);
    expect(state.score).toBe(0);
  });

  test("wave 5 spawns The Snowplow boss with boss bar and boss HUD state", async ({ page }) => {
    await waitForReady(page);
    await page.click("#btn-play");

    await page.evaluate(() => {
      window.__SNOWBRAWL__.skipToWave(5);
      window.__SNOWBRAWL__.placeStructure(5, 4, "wall");
      window.__SNOWBRAWL__.placeStructure(7, 4, "snowman");
      window.__SNOWBRAWL__.startWaveNow();
    });

    await page.waitForFunction(
      () => window.__SNOWBRAWL__.getState().boss !== null,
      null,
      { timeout: 6000 }
    );

    const state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.wave).toBe(5);
    expect(state.boss.maxHp).toBe(28);
    await expect(page.locator("#hud-phase")).toHaveText("BOSS FIGHT!");
  });

  test("sprite-sheet animation states transition cleanly for player and fort structures", async ({
    page,
  }) => {
    await waitForReady(page);
    await page.click("#btn-play");

    // Idle initially
    let state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.player.animState).toBe("idle");

    // Moving left triggers walk state & left facing
    await page.keyboard.down("KeyA");
    await page.waitForTimeout(140);
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.player.animState).toBe("walk");
    expect(state.player.faceDir).toBe(-1);
    await page.keyboard.up("KeyA");

    // Place a catapult and enter combat
    await page.evaluate(() => window.__SNOWBRAWL__.placeStructure(6, 4, "catapult"));
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.structures[0].animState).toBe("loaded");

    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__SNOWBRAWL__.getState().phase === "combat");

    // Hold Space to charge -> "charge", release -> "throw"
    await page.keyboard.down("Space");
    await page.waitForTimeout(180);
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.player.animState).toBe("charge");
    await page.keyboard.up("Space");
    await page.waitForTimeout(50);
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.player.animState).toBe("throw");

    // Catapult cycles out of "loaded" once it fires at incoming Wave 1 kids
    await page.waitForFunction(
      () => {
        const s = window.__SNOWBRAWL__.getState();
        const cat = s.structures.find((st) => st.type === "catapult");
        return cat && cat.animState !== "loaded";
      },
      null,
      { timeout: 6000 }
    );
  });
});

test.describe("SNOWBRAWL iPad touch mode (landscape 1024x768)", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 1024, height: 768 },
  });

  async function dispatchTouchPointer(page, selector, type, x, y, pointerId = 10) {
    await page.evaluate(
      ({ selector, type, x, y, pointerId }) => {
        const el = document.querySelector(selector);
        if (!el) throw new Error(`Missing element ${selector}`);
        const ev = new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          isPrimary: true,
          pointerId,
          pointerType: "touch",
          button: type === "pointermove" ? -1 : 0,
          buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
          clientX: x,
          clientY: y,
        });
        el.dispatchEvent(ev);
      },
      { selector, type, x, y, pointerId }
    );
  }

  test("auto-enables touch HUD, fits iPad viewport cleanly, and toggles via TOUCH button", async ({
    page,
  }) => {
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await waitForReady(page);

    // Touch mode auto-detected on touch-capable viewport
    await expect(page.locator("#btn-touch")).toHaveText("TOUCH: ON");
    const initState = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(initState.touchMode).toBe(true);

    // Touch controls stay hidden on Title Screen so they don't obstruct start buttons
    await expect(page.locator("#touch-controls")).toBeHidden();

    // Tap Play -> touch controls appear
    await page.locator("#btn-play").tap();
    await expect(page.locator("#touch-controls")).toBeVisible();
    await expect(page.locator("#touch-joystick")).toBeVisible();
    await expect(page.locator("#btn-touch-throw")).toBeVisible();
    await expect(page.locator("#build-refund")).toBeVisible();

    // Verify zero viewport overflow in iPad landscape
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
    }));
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.innerW);
    expect(overflow.scrollH).toBeLessThanOrEqual(overflow.innerH);

    // Manual toggle off & back on
    await page.locator("#btn-touch").tap();
    await expect(page.locator("#btn-touch")).toHaveText("TOUCH: OFF");
    await expect(page.locator("#touch-controls")).toBeHidden();

    await page.locator("#btn-touch").tap();
    await expect(page.locator("#btn-touch")).toHaveText("TOUCH: ON");
    await expect(page.locator("#touch-controls")).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("supports tap-to-build, REFUND tool button, virtual joystick movement, and touch throwing", async ({
    page,
  }) => {
    await waitForReady(page);
    await page.locator("#btn-play").tap();

    // Tap tile col=5, row=3 -> logical (280, 260) to place a Snow Wall (cost 15)
    const canvasBox = await page.locator("#game-canvas").boundingBox();
    const tileX = canvasBox.x + (280 / 640) * canvasBox.width;
    const tileY = canvasBox.y + (260 / 480) * canvasBox.height;

    await dispatchTouchPointer(page, "#game-canvas", "pointerdown", tileX, tileY, 21);
    await dispatchTouchPointer(page, "#game-canvas", "pointerup", tileX, tileY, 21);

    let state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.structures).toHaveLength(1);
    expect(state.structures[0].type).toBe("wall");
    expect(state.snowPoints).toBe(55);

    // Toggle REFUND tool and tap the same tile to refund +15 Snow Points
    await page.locator("#build-refund").tap();
    await expect(page.locator("#build-refund")).toHaveClass(/selected/);
    await expect(page.locator("#touch-throw-title")).toHaveText("REFUND");

    await dispatchTouchPointer(page, "#game-canvas", "pointerdown", tileX, tileY, 22);
    await dispatchTouchPointer(page, "#game-canvas", "pointerup", tileX, tileY, 22);

    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.structures).toHaveLength(0);
    expect(state.snowPoints).toBe(70);

    // Drag virtual joystick to the right and verify Brian walks right
    const stickBox = await page.locator("#touch-joystick").boundingBox();
    const stickCx = stickBox.x + stickBox.width / 2;
    const stickCy = stickBox.y + stickBox.height / 2;
    const beforeMove = await page.evaluate(() => window.__SNOWBRAWL__.getState().player);

    await dispatchTouchPointer(page, "#touch-joystick", "pointerdown", stickCx, stickCy, 30);
    await dispatchTouchPointer(page, "#touch-joystick", "pointermove", stickCx + 44, stickCy, 30);
    await page.waitForTimeout(260);
    const duringMove = await page.evaluate(() => window.__SNOWBRAWL__.getState().player);
    await dispatchTouchPointer(page, "#touch-joystick", "pointerup", stickCx + 44, stickCy, 30);

    expect(duringMove.x).toBeGreaterThan(beforeMove.x + 15);
    expect(duringMove.animState).toBe("walk");
    expect(duringMove.faceDir).toBe(1);

    // Start Wave 1 via tap on FIGHT NOW!
    await page.locator("#btn-start-wave").tap();
    await expect(page.locator("#hud-phase")).toHaveText("SNOWBRAWL!");
    await expect(page.locator("#touch-throw-title")).toHaveText("THROW");

    // Wait for first enemy to enter yard
    await page.waitForFunction(
      () => window.__SNOWBRAWL__.getState().enemies.some((e) => e.y >= 80),
      null,
      { timeout: 6000 }
    );

    // Hold & release right-thumb THROW button (auto-aim charge + fire)
    const throwBox = await page.locator("#btn-touch-throw").boundingBox();
    const throwCx = throwBox.x + throwBox.width / 2;
    const throwCy = throwBox.y + throwBox.height / 2;

    await dispatchTouchPointer(page, "#btn-touch-throw", "pointerdown", throwCx, throwCy, 40);
    await page.waitForTimeout(220);
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.player.animState).toBe("charge");
    await dispatchTouchPointer(page, "#btn-touch-throw", "pointerup", throwCx, throwCy, 40);
    await page.waitForTimeout(60);
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.player.animState).toBe("throw");
    expect(state.projectilesCount + state.kidsDefeated).toBeGreaterThanOrEqual(1);

    // Direct touch-hold-release on canvas aims & throws a charged rock-snowball
    await page.waitForTimeout(340);
    const aimX = canvasBox.x + (320 / 640) * canvasBox.width;
    const aimY = canvasBox.y + (120 / 480) * canvasBox.height;
    await dispatchTouchPointer(page, "#game-canvas", "pointerdown", aimX, aimY, 50);
    await page.waitForTimeout(220);
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.player.animState).toBe("charge");
    await dispatchTouchPointer(page, "#game-canvas", "pointerup", aimX, aimY, 50);
    await page.waitForTimeout(50);
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.player.animState).toBe("throw");
  });
});

test.describe("SNOWBRAWL iPad portrait layout (768x1024)", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 768, height: 1024 },
  });

  test("fits iPad portrait cleanly without clipping or scroll overflow", async ({ page }) => {
    await waitForReady(page);
    await page.locator("#btn-play").tap();
    await expect(page.locator("#touch-controls")).toBeVisible();

    const metrics = await page.evaluate(() => {
      const stage = document.querySelector(".stage-frame").getBoundingClientRect();
      const toolbar = document.querySelector("#build-toolbar").getBoundingClientRect();
      const stick = document.querySelector("#touch-joystick").getBoundingClientRect();
      const throwBtn = document.querySelector("#btn-touch-throw").getBoundingClientRect();
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        scrollH: document.documentElement.scrollHeight,
        innerH: window.innerHeight,
        stageWidth: stage.width,
        toolbarBottom: toolbar.bottom,
        stickInsideStage: stick.left >= stage.left && stick.bottom <= stage.bottom + 2,
        throwInsideStage: throwBtn.right <= stage.right + 2 && throwBtn.bottom <= stage.bottom + 2,
      };
    });

    expect(metrics.scrollW).toBeLessThanOrEqual(metrics.innerW);
    expect(metrics.scrollH).toBeLessThanOrEqual(metrics.innerH);
    expect(metrics.stageWidth).toBeGreaterThan(500);
    expect(metrics.toolbarBottom).toBeLessThanOrEqual(metrics.innerH + 1);
    expect(metrics.stickInsideStage).toBe(true);
    expect(metrics.throwInsideStage).toBe(true);
  });
});

