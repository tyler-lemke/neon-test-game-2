import { test, expect } from "@playwright/test";

async function waitForReady(page) {
  await page.goto("/");
  await page.waitForFunction(() => window.__SNOWBRAWL__?.getState().spritesLoaded === true, null, {
    timeout: 10_000,
  });
}

async function worldToClient(page, lx, ly) {
  return page.evaluate(({ lx, ly }) => window.__SNOWBRAWL__.worldToClient(lx, ly), { lx, ly });
}

async function clickCanvasLogical(page, lx, ly, options = {}) {
  const pt = await worldToClient(page, lx, ly);
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.click(pt.x, pt.y, options);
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
    for (let attempt = 0; attempt < 6; attempt++) {
      const state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
      if (state.kidsDefeated >= 1) break;
      const target = state.enemies[0];
      if (!target) {
        await page.waitForTimeout(250);
        continue;
      }
      const pt = await worldToClient(page, target.x, target.y);
      await page.mouse.move(pt.x, pt.y);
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
    const tilePt = await worldToClient(page, 280, 260);
    await dispatchTouchPointer(page, "#game-canvas", "pointerdown", tilePt.x, tilePt.y, 21);
    await dispatchTouchPointer(page, "#game-canvas", "pointerup", tilePt.x, tilePt.y, 21);

    let state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.structures).toHaveLength(1);
    expect(state.structures[0].type).toBe("wall");
    expect(state.snowPoints).toBe(55);

    // Toggle REFUND tool and tap the same tile to refund +15 Snow Points
    await page.locator("#build-refund").tap();
    await expect(page.locator("#build-refund")).toHaveClass(/selected/);
    await expect(page.locator("#touch-throw-title")).toHaveText("REFUND");

    await dispatchTouchPointer(page, "#game-canvas", "pointerdown", tilePt.x, tilePt.y, 22);
    await dispatchTouchPointer(page, "#game-canvas", "pointerup", tilePt.x, tilePt.y, 22);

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

    // Build toolbar collapses smoothly during combat in Touch Mode
    await expect(page.locator("#build-toolbar")).toBeHidden();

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
    const aimPt = await worldToClient(page, 320, 120);
    await dispatchTouchPointer(page, "#game-canvas", "pointerdown", aimPt.x, aimPt.y, 50);
    await page.waitForTimeout(220);
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.player.animState).toBe("charge");
    await dispatchTouchPointer(page, "#game-canvas", "pointerup", aimPt.x, aimPt.y, 50);
    await page.waitForTimeout(50);
    state = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(state.player.animState).toBe("throw");
  });
});

test.describe("SNOWBRAWL mobile & tablet integrated layout ergonomics", () => {
  const formFactors = [
    { name: "iPhone 14 Portrait (390x844)", width: 390, height: 844, expectMode: "portrait-phone" },
    { name: "iPhone SE Portrait (375x667)", width: 375, height: 667, expectMode: "portrait-phone" },
    { name: "iPhone Landscape (844x390)", width: 844, height: 390, expectMode: "landscape-phone" },
    { name: "iPad Portrait (768x1024)", width: 768, height: 1024, expectMode: "portrait-tablet" },
    { name: "iPad Landscape (1024x768)", width: 1024, height: 768, expectMode: "landscape" },
  ];

  for (const ff of formFactors) {
    test(`clean full-bleed geometry, 1:1 aspect ratio, and zero arena overlap on ${ff.name}`, async ({
      browser,
    }) => {
      const ctx = await browser.newContext({
        hasTouch: true,
        isMobile: true,
        viewport: { width: ff.width, height: ff.height },
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });

      await waitForReady(page);

      // 1. Title screen hides gameplay HUD & shows hero art + Start button cleanly without clipping
      const titleCheck = await page.evaluate(() => {
        const art = document.querySelector(".title-art").getBoundingClientRect();
        const play = document.querySelector("#btn-play").getBoundingClientRect();
        const hudStyle = getComputedStyle(document.querySelector("#top-hud"));
        return {
          artH: art.height,
          playBottom: play.bottom,
          innerH: window.innerHeight,
          hudHidden: hudStyle.visibility === "hidden" || hudStyle.opacity === "0",
        };
      });
      expect(titleCheck.artH).toBeGreaterThanOrEqual(90);
      expect(titleCheck.playBottom).toBeLessThanOrEqual(titleCheck.innerH + 1);
      expect(titleCheck.hudHidden).toBe(true);

      // 2. Start game -> Prep Phase checks
      await page.locator("#btn-play").tap();
      await expect(page.locator("#touch-controls")).toBeVisible();
      await expect(page.locator("#build-toolbar")).toBeVisible();

      const prepMetrics = await page.evaluate(() => {
        const layout = window.__SNOWBRAWL__.getLayout();
        const arena = layout.arenaRect;
        const yard = layout.yardRect;
        const hud = document.querySelector("#top-hud").getBoundingClientRect();
        const toolbar = document.querySelector("#build-toolbar").getBoundingClientRect();
        const stickZone = document.querySelector("#touch-joystick-zone").getBoundingClientRect();
        const stick = document.querySelector("#touch-joystick").getBoundingClientRect();
        const throwEl = document.querySelector("#btn-touch-throw");
        const throwVisible = getComputedStyle(throwEl).display !== "none";
        const throwRect = throwEl.getBoundingClientRect();

        const overlaps = (a, b) =>
          a.width > 0 &&
          a.height > 0 &&
          a.left < b.right - 2 &&
          a.right > b.left + 2 &&
          a.top < b.bottom - 2 &&
          a.bottom > b.top + 2;

        return {
          mode: layout.layoutMode,
          aspectRatio: yard.width / yard.height,
          hudHeight: hud.height,
          arenaTop: arena.top,
          arenaLeft: arena.left,
          stickWidth: stick.width,
          scrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth,
          scrollH: document.documentElement.scrollHeight,
          innerH: window.innerHeight,
          stickOverlapsArena: overlaps(stick, arena),
          stickZoneOverlapsArena: overlaps(stickZone, arena),
          toolbarOverlapsArena: overlaps(toolbar, arena),
          throwOverlapsArena: throwVisible ? overlaps(throwRect, arena) : false,
          toolbarInsideVp:
            toolbar.left >= -1 &&
            toolbar.right <= window.innerWidth + 1 &&
            toolbar.bottom <= window.innerHeight + 1,
        };
      });

      expect(prepMetrics.mode).toBe(ff.expectMode);
      expect(Math.abs(prepMetrics.aspectRatio - 4 / 3)).toBeLessThan(0.02);
      expect(prepMetrics.hudHeight).toBeLessThanOrEqual(46);
      expect(prepMetrics.scrollW).toBeLessThanOrEqual(prepMetrics.innerW);
      expect(prepMetrics.scrollH).toBeLessThanOrEqual(prepMetrics.innerH);
      expect(prepMetrics.stickOverlapsArena).toBe(false);
      expect(prepMetrics.stickZoneOverlapsArena).toBe(false);
      expect(prepMetrics.toolbarOverlapsArena).toBe(false);
      expect(prepMetrics.throwOverlapsArena).toBe(false);
      expect(prepMetrics.toolbarInsideVp).toBe(true);

      // 3. Enter Combat -> build dock collapses cleanly, joystick + THROW stay clear of arena
      await page.locator("#btn-start-wave").tap();
      await expect(page.locator("#build-toolbar")).toBeHidden();
      await expect(page.locator("#btn-touch-throw")).toBeVisible();

      const combatMetrics = await page.evaluate(() => {
        const layout = window.__SNOWBRAWL__.getLayout();
        const arena = layout.arenaRect;
        const stickZone = document.querySelector("#touch-joystick-zone").getBoundingClientRect();
        const stick = document.querySelector("#touch-joystick").getBoundingClientRect();
        const throwRect = document.querySelector("#btn-touch-throw").getBoundingClientRect();
        const overlaps = (a, b) =>
          a.width > 0 &&
          a.height > 0 &&
          a.left < b.right - 2 &&
          a.right > b.left + 2 &&
          a.top < b.bottom - 2 &&
          a.bottom > b.top + 2;
        return {
          arenaTop: arena.top,
          arenaLeft: arena.left,
          stickOverlapsArena: overlaps(stick, arena),
          stickZoneOverlapsArena: overlaps(stickZone, arena),
          throwOverlapsArena: overlaps(throwRect, arena),
          stickWidth: stick.width,
          throwWidth: throwRect.width,
          stickInsideVp:
            stick.left >= -1 && stick.bottom <= window.innerHeight + 2 && stick.top >= 0,
          throwInsideVp:
            throwRect.right <= window.innerWidth + 2 &&
            throwRect.bottom <= window.innerHeight + 2 &&
            throwRect.top >= 0,
        };
      });

      expect(combatMetrics.stickOverlapsArena).toBe(false);
      expect(combatMetrics.stickZoneOverlapsArena).toBe(false);
      expect(combatMetrics.throwOverlapsArena).toBe(false);
      expect(combatMetrics.stickWidth).toBeGreaterThanOrEqual(72);
      expect(combatMetrics.throwWidth).toBeGreaterThanOrEqual(72);
      expect(combatMetrics.stickInsideVp).toBe(true);
      expect(combatMetrics.throwInsideVp).toBe(true);

      // Portrait modes must keep 0px camera jump & consistent joystick size across Prep -> Combat
      if (ff.expectMode === "portrait-phone" || ff.expectMode === "portrait-tablet") {
        expect(Math.abs(combatMetrics.arenaTop - prepMetrics.arenaTop)).toBeLessThanOrEqual(1);
        expect(Math.abs(combatMetrics.stickWidth - prepMetrics.stickWidth)).toBeLessThanOrEqual(1);
      }

      // 4. Simultaneous move + charge on touch device works without conflict
      const stickBox = await page.locator("#touch-joystick").boundingBox();
      const throwBox = await page.locator("#btn-touch-throw").boundingBox();
      const before = await page.evaluate(() => window.__SNOWBRAWL__.getState().player);

      await page.evaluate(
        ({ sx, sy, tx, ty }) => {
          const stickEl = document.querySelector("#touch-joystick");
          const throwEl = document.querySelector("#btn-touch-throw");
          stickEl.dispatchEvent(
            new PointerEvent("pointerdown", {
              bubbles: true,
              pointerId: 71,
              pointerType: "touch",
              button: 0,
              buttons: 1,
              clientX: sx,
              clientY: sy,
            })
          );
          stickEl.dispatchEvent(
            new PointerEvent("pointermove", {
              bubbles: true,
              pointerId: 71,
              pointerType: "touch",
              button: -1,
              buttons: 1,
              clientX: sx + 38,
              clientY: sy,
            })
          );
          throwEl.dispatchEvent(
            new PointerEvent("pointerdown", {
              bubbles: true,
              pointerId: 72,
              pointerType: "touch",
              button: 0,
              buttons: 1,
              clientX: tx,
              clientY: ty,
            })
          );
        },
        {
          sx: stickBox.x + stickBox.width / 2,
          sy: stickBox.y + stickBox.height / 2,
          tx: throwBox.x + throwBox.width / 2,
          ty: throwBox.y + throwBox.height / 2,
        }
      );

      await page.waitForTimeout(220);
      const mid = await page.evaluate(() => window.__SNOWBRAWL__.getState().player);
      expect(mid.x).toBeGreaterThan(before.x + 8);
      expect(mid.animState).toBe("charge");

      await page.evaluate(() => {
        document.querySelector("#touch-joystick").dispatchEvent(
          new PointerEvent("pointerup", { bubbles: true, pointerId: 71, pointerType: "touch" })
        );
        document.querySelector("#btn-touch-throw").dispatchEvent(
          new PointerEvent("pointerup", { bubbles: true, pointerId: 72, pointerType: "touch" })
        );
      });

      expect(errors).toEqual([]);
      await ctx.close();
    });
  }

  test("narrow landscape (667x375) boss bar clears HUD pills and notched safe-area insets keep joystick zone clear of arena", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 667, height: 375 },
    });
    const page = await ctx.newPage();
    await waitForReady(page);
    await page.locator("#btn-play").tap();

    // Launch Wave 5 boss
    await page.evaluate(() => {
      window.__SNOWBRAWL__.skipToWave(5);
      window.__SNOWBRAWL__.startWaveNow();
    });
    await page.waitForFunction(() => window.__SNOWBRAWL__.getState().boss !== null, null, {
      timeout: 6000,
    });
    await expect(page.locator("#boss-hud-bar")).toBeVisible();

    const bossMetrics = await page.evaluate(() => {
      const boss = document.querySelector("#boss-hud-bar").getBoundingClientRect();
      const left = document.querySelector(".hud-left").getBoundingClientRect();
      const right = document.querySelector(".hud-right").getBoundingClientRect();
      const overlaps = (a, b) =>
        a.width > 0 &&
        a.height > 0 &&
        a.left < b.right - 1 &&
        a.right > b.left + 1 &&
        a.top < b.bottom - 1 &&
        a.bottom > b.top + 1;
      return {
        bossW: boss.width,
        overlapsLeft: overlaps(boss, left),
        overlapsRight: overlaps(boss, right),
        insideVp: boss.left >= 0 && boss.right <= window.innerWidth,
      };
    });

    expect(bossMetrics.bossW).toBeGreaterThan(100);
    expect(bossMetrics.overlapsLeft).toBe(false);
    expect(bossMetrics.overlapsRight).toBe(false);
    expect(bossMetrics.insideVp).toBe(true);

    // Simulate iPhone notch safe-area insets (44px left/right) and verify joystick zone stays clear of arena
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => {
      document.documentElement.style.setProperty("--sal", "44px");
      document.documentElement.style.setProperty("--sar", "44px");
      window.dispatchEvent(new Event("resize"));
    });
    await page.waitForTimeout(100);

    const notchMetrics = await page.evaluate(() => {
      const layout = window.__SNOWBRAWL__.getLayout();
      const arena = layout.arenaRect;
      const stickZone = document.querySelector("#touch-joystick-zone").getBoundingClientRect();
      const overlaps = (a, b) =>
        a.width > 0 &&
        a.height > 0 &&
        a.left < b.right - 2 &&
        a.right > b.left + 2 &&
        a.top < b.bottom - 2 &&
        a.bottom > b.top + 2;
      return {
        stickZoneOverlapsArena: overlaps(stickZone, arena),
        stickZoneWidth: stickZone.width,
        arenaInsideVp: arena.left >= 0 && arena.right <= window.innerWidth,
      };
    });

    expect(notchMetrics.stickZoneOverlapsArena).toBe(false);
    expect(notchMetrics.stickZoneWidth).toBeGreaterThanOrEqual(72);
    expect(notchMetrics.arenaInsideVp).toBe(true);

    await ctx.close();
  });

  test("prevents phone pinch-zoom, double-tap zoom, multi-touch pointer hijack, and visualViewport zoom thrashing", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });

    await waitForReady(page);

    // 1. Viewport meta and CSS touch-action locks
    const cssAndMeta = await page.evaluate(() => {
      const vpMeta = document.querySelector('meta[name="viewport"]')?.getAttribute("content") || "";
      const ta = (sel) => getComputedStyle(document.querySelector(sel)).touchAction;
      return {
        vpMeta,
        html: ta("html"),
        body: ta("body"),
        canvas: ta("#game-canvas"),
        stickZone: ta("#touch-joystick-zone"),
        stick: ta("#touch-joystick"),
        throwBtn: ta("#btn-touch-throw"),
        buildWall: ta("#build-wall"),
        startWave: ta("#btn-start-wave"),
        pauseBtn: ta("#btn-pause"),
        topHud: ta("#top-hud"),
        bottomBar: ta("#build-toolbar"),
        titleCard: ta(".title-card"),
      };
    });

    expect(cssAndMeta.vpMeta).toContain("minimum-scale=1.0");
    expect(cssAndMeta.vpMeta).toContain("maximum-scale=1.0");
    expect(cssAndMeta.vpMeta).toContain("user-scalable=no");
    expect(cssAndMeta.html).toBe("none");
    expect(cssAndMeta.body).toBe("none");
    expect(cssAndMeta.canvas).toBe("none");
    expect(cssAndMeta.stickZone).toBe("none");
    expect(cssAndMeta.stick).toBe("none");
    expect(cssAndMeta.throwBtn).toBe("none");
    expect(cssAndMeta.buildWall).toBe("none");
    expect(cssAndMeta.startWave).toBe("none");
    expect(cssAndMeta.pauseBtn).toBe("none");
    expect(cssAndMeta.topHud).toBe("none");
    expect(cssAndMeta.bottomBar).toBe("none");
    expect(cssAndMeta.titleCard).toBe("pan-y");

    // Start game
    await page.locator("#btn-play").tap();
    await expect(page.locator("#touch-controls")).toBeVisible();

    // 2. Safari gesture events, dblclick, multi-touch pinch, and direct surface touch events are cancelled
    const gestureResults = await page.evaluate(() => {
      const canvas = document.querySelector("#game-canvas");
      const stick = document.querySelector("#touch-joystick");
      const throwBtn = document.querySelector("#btn-touch-throw");
      const startBtn = document.querySelector("#btn-start-wave");

      const fireCancelable = (target, type) => {
        const ev = new Event(type, { bubbles: true, cancelable: true });
        target.dispatchEvent(ev);
        return ev.defaultPrevented;
      };

      const makeTouch = (id, target, x, y) =>
        new Touch({
          identifier: id,
          target,
          clientX: x,
          clientY: y,
          pageX: x,
          pageY: y,
        });

      const tStick = makeTouch(1, stick, 60, 740);
      const tThrow = makeTouch(2, throwBtn, 330, 740);
      const tCanvas1 = makeTouch(3, canvas, 150, 260);
      const tCanvas2 = makeTouch(4, canvas, 260, 260);
      const tStartBtn = makeTouch(5, startBtn, 200, 500);

      const pinchStartCanvas = new TouchEvent("touchstart", {
        bubbles: true,
        cancelable: true,
        touches: [tCanvas1, tCanvas2],
        targetTouches: [tCanvas1, tCanvas2],
        changedTouches: [tCanvas2],
      });
      canvas.dispatchEvent(pinchStartCanvas);

      const pinchStartStickThrow = new TouchEvent("touchstart", {
        bubbles: true,
        cancelable: true,
        touches: [tStick, tThrow],
        targetTouches: [tThrow],
        changedTouches: [tThrow],
      });
      throwBtn.dispatchEvent(pinchStartStickThrow);

      const pinchMove = new TouchEvent("touchmove", {
        bubbles: true,
        cancelable: true,
        touches: [tStick, tThrow],
        targetTouches: [tThrow],
        changedTouches: [tThrow],
      });
      throwBtn.dispatchEvent(pinchMove);

      // Single new finger tapping a click button while thumb holds joystick should NOT cancel touchstart
      // (so the click still fires), while touchmove across 2 fingers IS cancelled.
      const stickPlusClickBtnStart = new TouchEvent("touchstart", {
        bubbles: true,
        cancelable: true,
        touches: [tStick, tStartBtn],
        targetTouches: [tStartBtn],
        changedTouches: [tStartBtn],
      });
      startBtn.dispatchEvent(stickPlusClickBtnStart);

      const stickPlusClickBtnMove = new TouchEvent("touchmove", {
        bubbles: true,
        cancelable: true,
        touches: [tStick, tStartBtn],
        targetTouches: [tStartBtn],
        changedTouches: [tStartBtn],
      });
      startBtn.dispatchEvent(stickPlusClickBtnMove);

      const rapidCanvasEnd1 = new TouchEvent("touchend", {
        bubbles: true,
        cancelable: true,
        touches: [],
        changedTouches: [tCanvas1],
      });
      canvas.dispatchEvent(rapidCanvasEnd1);

      const rapidCanvasEnd2 = new TouchEvent("touchend", {
        bubbles: true,
        cancelable: true,
        touches: [],
        changedTouches: [tCanvas1],
      });
      canvas.dispatchEvent(rapidCanvasEnd2);

      const ctrlWheel = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        deltaY: -20,
      });
      canvas.dispatchEvent(ctrlWheel);

      return {
        gestureStartPrevented: fireCancelable(canvas, "gesturestart"),
        gestureChangePrevented: fireCancelable(canvas, "gesturechange"),
        gestureEndPrevented: fireCancelable(canvas, "gestureend"),
        dblclickPrevented: fireCancelable(canvas, "dblclick"),
        pinchStartCanvasPrevented: pinchStartCanvas.defaultPrevented,
        pinchStartStickThrowPrevented: pinchStartStickThrow.defaultPrevented,
        pinchMovePrevented: pinchMove.defaultPrevented,
        stickPlusClickBtnStartPrevented: stickPlusClickBtnStart.defaultPrevented,
        stickPlusClickBtnMovePrevented: stickPlusClickBtnMove.defaultPrevented,
        rapidCanvasEnd1Prevented: rapidCanvasEnd1.defaultPrevented,
        rapidCanvasEnd2Prevented: rapidCanvasEnd2.defaultPrevented,
        ctrlWheelPrevented: ctrlWheel.defaultPrevented,
      };
    });

    expect(gestureResults.gestureStartPrevented).toBe(true);
    expect(gestureResults.gestureChangePrevented).toBe(true);
    expect(gestureResults.gestureEndPrevented).toBe(true);
    expect(gestureResults.dblclickPrevented).toBe(true);
    expect(gestureResults.pinchStartCanvasPrevented).toBe(true);
    expect(gestureResults.pinchStartStickThrowPrevented).toBe(true);
    expect(gestureResults.pinchMovePrevented).toBe(true);
    expect(gestureResults.stickPlusClickBtnStartPrevented).toBe(false);
    expect(gestureResults.stickPlusClickBtnMovePrevented).toBe(true);
    expect(gestureResults.rapidCanvasEnd1Prevented).toBe(true);
    expect(gestureResults.rapidCanvasEnd2Prevented).toBe(true);
    expect(gestureResults.ctrlWheelPrevented).toBe(true);

    // 3. Enter Combat -> secondary stray finger on canvas does not hijack or reset active charge
    await page.locator("#btn-start-wave").tap();
    await expect(page.locator("#hud-phase")).toHaveText("SNOWBRAWL!");

    const aimPt1 = await worldToClient(page, 320, 140);
    const aimPt2 = await worldToClient(page, 100, 300);
    await page.evaluate(
      ({ p1 }) => {
        const canvas = document.querySelector("#game-canvas");
        canvas.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            pointerId: 81,
            pointerType: "touch",
            button: 0,
            buttons: 1,
            clientX: p1.x,
            clientY: p1.y,
          })
        );
      },
      { p1: aimPt1 }
    );

    await page.waitForTimeout(260);
    const beforeStray = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(beforeStray.player.animState).toBe("charge");

    // Stray 2nd finger taps & lifts on canvas while 1st finger is still charging
    await page.evaluate(
      ({ p2 }) => {
        const canvas = document.querySelector("#game-canvas");
        canvas.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            pointerId: 82,
            pointerType: "touch",
            button: 0,
            buttons: 1,
            clientX: p2.x,
            clientY: p2.y,
          })
        );
        canvas.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            cancelable: true,
            pointerId: 82,
            pointerType: "touch",
            button: 0,
            buttons: 0,
            clientX: p2.x,
            clientY: p2.y,
          })
        );
      },
      { p2: aimPt2 }
    );

    await page.waitForTimeout(190);
    // Releasing the original finger after >420ms total fires a charged shot (2 dmg rockball)
    await page.evaluate(
      ({ p1 }) => {
        const canvas = document.querySelector("#game-canvas");
        canvas.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            cancelable: true,
            pointerId: 81,
            pointerType: "touch",
            button: 0,
            buttons: 0,
            clientX: p1.x,
            clientY: p1.y,
          })
        );
      },
      { p1: aimPt1 }
    );
    await page.waitForTimeout(40);
    const afterRelease = await page.evaluate(() => window.__SNOWBRAWL__.getState());
    expect(afterRelease.player.animState).toBe("throw");
    expect(afterRelease.projectilesCount + afterRelease.kidsDefeated).toBeGreaterThanOrEqual(1);

    // 4. Simulated browser pinch-zoom (visualViewport.scale = 2.0, shrunken width/height) must NOT
    // collapse canvas backing store or flip portrait-phone into landscape-phone!
    const zoomResilience = await page.evaluate(() => {
      const before = window.__SNOWBRAWL__.getLayout();
      const origVV = window.visualViewport;
      Object.defineProperty(window, "visualViewport", {
        configurable: true,
        value: {
          width: 195,
          height: 310,
          scale: 2.0,
          offsetLeft: 40,
          offsetTop: 80,
          addEventListener() {},
          removeEventListener() {},
        },
      });
      window.dispatchEvent(new Event("resize"));
      const duringZoom = window.__SNOWBRAWL__.getLayout();
      Object.defineProperty(window, "visualViewport", {
        configurable: true,
        value: origVV,
      });
      window.dispatchEvent(new Event("resize"));
      return {
        beforeMode: before.layoutMode,
        beforeVw: before.vw,
        beforeVh: before.vh,
        duringMode: duringZoom.layoutMode,
        duringVw: duringZoom.vw,
        duringVh: duringZoom.vh,
        duringIsZoomed: duringZoom.isBrowserZoomed,
      };
    });

    expect(zoomResilience.beforeMode).toBe("portrait-phone");
    expect(zoomResilience.duringIsZoomed).toBe(true);
    expect(zoomResilience.duringMode).toBe("portrait-phone");
    expect(zoomResilience.duringVw).toBe(zoomResilience.beforeVw);
    expect(zoomResilience.duringVh).toBe(zoomResilience.beforeVh);

    expect(errors).toEqual([]);
    await ctx.close();
  });
});



