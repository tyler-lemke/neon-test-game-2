<p align="center">
  <img src="assets/sprites/player_brian.png" width="48" alt="Brian" style="image-rendering: pixelated;">
</p>

<h1 align="center">SNOWBRAWL</h1>

<p align="center">
  <strong>A pure browser-based 16-bit pixel-art fort-defense snowball brawler — inspired by the 1999 Blackeye Software classic and built as a live demo for <code>gemini-4-neon</code>.</strong>
</p>

<p align="center">
  <a href="https://snowbrawl.vercel.app"><strong>▶ Play Live at snowbrawl.vercel.app</strong></a>
  &nbsp;•&nbsp; Installable PWA on iPhone, iPad &amp; Android
</p>

<p align="center">
  <img src="assets/gameplay.gif" alt="SNOWBRAWL Gameplay Demo GIF" width="640" />
</p>

---

## About the Original *Snowbrawl* (1999)

This game is a tribute to [***Snowbrawl*** (1999)](https://www.youtube.com/watch?v=xMBYZaAYC6w), a cult-classic freeware Windows arcade game created in Multimedia Fusion 1.2 by **Blackeye Software**—the indie duo of **Derek Yu** and **Jon Perry** (who later created *Eternal Daughter*, *Spelunky*, and *UFO 50*).

In the original game, you play as **Brian**, an unpopular neighborhood kid ambushed in an all-out backyard snowball war by every other kid on the block. What made *Snowbrawl* unforgettable was its tight arcade-strategy loop:

- **Frantic Preparation Phase:** Before each wave, you get a brief ~8–10 second scramble to throw together a snow fort using **snow barricades**, **snowman decoys** that soak up enemy volleys, **spring-loaded log traps**, and automated **snow catapults**.
- **Escalating Chaos & Dark Slapstick Humor:** Waves grow faster and larger—eventually introducing giant bully kids firing 3-snowball spreads—while Brian evens the odds by packing a rock inside his snowballs under a ruthless **one-hit KO** rule.
- **The *Snowpack* 2-Player Edition (`Sno2play.exe`):** Expanded the original with additional stages and a chaotic **snowplow** boss hazard—reimagined here as our Wave 5 boss, **THE SNOWPLOW**.

---

## A Demo for Neon (`gemini-4-neon`)

This repository is an end-to-end demonstration of **`gemini-4-neon`** running in [T3 Code](https://t3.codes) via the Antigravity harness—taking a single prompt with a YouTube gameplay link and shipping a complete, tested, playable browser game:

1. **Game Design & Research:** Identified the exact 1999 Blackeye Software game from the YouTube reference and translated its fort-building prep phase, decoy aggro, catapults, spring traps, 1-hit classic mode, and Snowplow boss into a responsive browser arcade loop.
2. **Consistent Custom-Generated Pixel Art & Sprite Sheets (`assets/sprites/` & `assets/sprites/sheets/`):** Generated 17 cohesive 16-bit sprites plus **8 uniform-cell horizontal sprite sheets (29 bespoke animation frames)** anchored to a shared master style reference—complete with idle/walk/throw cycles for Brian and every rival kid, a 4-stage mechanical Snow Catapult cycle, armed/sprung Spring Log Trap, bucket-popping Snowman Decoy hit reaction, and a 4-frame Snowplow boss (`drive1`, `drive2`, headlight-spark `windup`, and snow-wave `charge`).
3. **Zero-Runtime-Dependency Browser Architecture:** Pure HTML5 Canvas (`image-rendering: pixelated`), modular ES6 JavaScript (`src/`), a dedicated sprite-sheet animation controller with squash-and-stretch and parabolic boulder arcs (`src/animator.js`), and a procedural Web Audio API 16-bit chiptune SFX & winter BGM synthesizer—no build step or backend required.
4. **Automated End-to-End Verification:** Includes an 11-test [Playwright E2E suite](tests/e2e/snowbrawl.spec.mjs) verifying static sprites and all 8 horizontal sprite sheets, live animation state transitions (`idle`/`walk`/`charge`/`throw` and catapult firing cycles), zero console/network errors, mode toggling, fort placement & refunds, charged combat KOs, pause/mute/restart flows, the Wave 5 Snowplow boss, and iPad touch mode in both landscape (`1024×768`) and portrait (`768×1024`).

---

## Gameplay & Features

- **Prep Phase (10s or press `Enter`):** Spend Snow Points on the backyard grid:
  - **`1` Snow Wall (`15❄`)** — Blocks enemy snowballs & slows kids while your rock-snowballs lob right over it. Visibly crumbles when damaged.
  - **`2` Snowman Decoy (`25❄`)** — Attracts rival kids' snowball fire away from Brian.
  - **`3` Spring Log Trap (`30❄`)** — Whacks rushing kids backward and leaves them stunned with dizzy stars.
  - **`4` Snow Catapult (`45❄`)** — Auto-launches arcing snow boulders with splash knockback.
- **Action Phase:** Dodge enemy spreads and hurl rock-packed snowballs (`Click` or `Space`/`Ctrl`). **Hold fire** to charge a **Mega Rock-Snowball** for 2× damage and heavy knockback, and scoop up dropped **Hot Cocoa** (+1 Heart) or **Golden Rocks** (rapid-fire mega balls!).
- **Two Modes:** Play **Arcade Mode (3 Hearts)** or toggle **1999 Classic Mode (1-Hit KO, 1.5× Score Bonus)** on the title screen.
- **5-Wave Campaign + Endless Blizzard:** Fight through Rival Kids, Speedy Flankers, 3-shot Bully Giants, and **Wave 5 Boss: THE SNOWPLOW**, then keep brawling in Endless Mode.
- **iPad & Touch Mode:** Auto-enables on touch devices (or toggle anytime via `TOUCH: ON/OFF` in the top HUD) with multi-touch virtual joystick, direct tap-to-build and `REFUND` tool button, direct tap-hold-to-aim throws, and a right-thumb auto-aim `THROW` / `PLACE` button.

## Controls

| Action | Desktop (Keys / Mouse) | iPad / Touch Mode |
| --- | --- | --- |
| Move Brian | `WASD` or `Arrow Keys` | Left-thumb virtual joystick |
| Select Fort Structure | `1`–`4`, `Q`/`E`, Mouse Wheel, or toolbar click | Tap structure cards (`WALL` / `DECOY` / `TRAP` / `CATAPULT`) |
| Place Structure (Prep Phase) | `Left-Click` tile or `Space` / `Ctrl` | Tap any grid tile or right-thumb `PLACE` button |
| Refund Structure (Prep Phase) | `Right-Click` tile or `X` / `Backspace` | Tap `REFUND` tool card, then tap a placed tile |
| Launch Wave Immediately | `Enter`, `F`, or `FIGHT NOW!` button | Tap `FIGHT NOW!` button |
| Throw / Charge Rock-Snowball | `Left-Click` or `Space` / `Ctrl` (hold to charge) | Tap & hold yard to aim & charge, or hold right-thumb `THROW` (auto-aim) |
| Toggle Touch Controls / Pause / Mute | `TOUCH` button / `P` (`Esc`) / `M` | `TOUCH: ON/OFF` / `PAUSE` / `SFX` buttons |

## Run Locally (Pure Browser)

```bash
npm start
```

Open `http://127.0.0.1:4173` in any modern browser. Because it is a pure client-side static web app, it can also be served directly from any static host (e.g., GitHub Pages).

## Run End-to-End Tests

```bash
npm install
npm run test:e2e
```
