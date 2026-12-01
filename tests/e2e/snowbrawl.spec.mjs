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
});
