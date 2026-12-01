// Frame-by-frame sprite-sheet animation resolver + squash-and-stretch juice

const WALK_SEQUENCE = [1, 0, 2, 0]; // walk1 -> passing idle -> walk2 -> passing idle

export function getPlayerRenderAnim(engine) {
  const p = engine.player;
  const moving = Math.hypot(p.vx, p.vy) > 6;
  let frameIndex = 0;
  let scaleX = 1;
  let scaleY = 1;
  let offsetY = 0;
  let tilt = 0;

  if (p.throwAnim > 0) {
    // Dynamic pitch follow-through with snappy stretch
    frameIndex = 3;
    const t = p.throwAnim / 0.26;
    const snap = Math.sin(t * Math.PI);
    scaleX = 1 + snap * 0.14;
    scaleY = 1 - snap * 0.1;
    tilt = snap * 0.06;
  } else if (engine.charging && engine.phase === "combat" && engine.chargeTime > 0.1) {
    // Windup anticipation pose holding rock-snowball cocked back
    frameIndex = 3;
    const chargePct = Math.min(1, engine.chargeTime / 0.42);
    const pulse = chargePct >= 1 ? Math.sin(engine.time * 28) * 0.04 : 0;
    scaleX = 0.94 - chargePct * 0.06 + pulse;
    scaleY = 1.05 + chargePct * 0.06 - pulse;
    tilt = -0.05 * chargePct;
  } else if (moving) {
    const stepIdx = Math.floor(p.animTime * 10.5) % WALK_SEQUENCE.length;
    frameIndex = WALK_SEQUENCE[stepIdx];
    const isStride = frameIndex !== 0;
    offsetY = isStride ? -2.5 : 0;
    scaleX = isStride ? 1.04 : 0.97;
    scaleY = isStride ? 0.97 : 1.03;
  } else {
    frameIndex = 0;
    const breath = Math.sin(engine.time * 4.2);
    scaleX = 1 - breath * 0.025;
    scaleY = 1 + breath * 0.025;
  }

  return {
    sheetKey: "player_brian_sheet",
    frameIndex,
    scaleX,
    scaleY,
    offsetY,
    tilt,
  };
}

export function getEnemyRenderAnim(enemy, time) {
  if (enemy.isBoss) {
    let frameIndex = 0;
    let scaleX = 1;
    let scaleY = 1;
    let offsetY = 0;
    let tilt = 0;

    if (enemy.bossState === "charge") {
      frameIndex = 3; // Full snow-wave plow spray!
      const rumble = Math.sin(time * 36);
      scaleX = 1.05 + rumble * 0.025;
      scaleY = 0.96 - rumble * 0.02;
      offsetY = rumble * 1.2;
    } else if (enemy.bossState === "windup") {
      frameIndex = 2; // Gritting teeth + headlights + sparks!
      const rev = Math.sin(time * 44);
      scaleX = 1.04 + rev * 0.04;
      scaleY = 0.94 - rev * 0.04;
      tilt = rev * 0.045;
    } else {
      // Engine chug alternating drive1 & drive2 (exhaust puff)
      frameIndex = Math.floor(enemy.animTime * 6.5) % 2;
      offsetY = frameIndex === 1 ? -1.5 : 0;
      scaleY = frameIndex === 1 ? 1.02 : 0.99;
    }

    return {
      sheetKey: "boss_snowplow_sheet",
      frameIndex,
      scaleX,
      scaleY,
      offsetY,
      tilt,
    };
  }

  const sheetMap = {
    kid: "enemy_kid_sheet",
    speedy: "enemy_speedy_sheet",
    bully: "enemy_bully_sheet",
  };
  const sheetKey = sheetMap[enemy.type] || "enemy_kid_sheet";

  let frameIndex = 0;
  let scaleX = 1;
  let scaleY = 1;
  let offsetY = 0;
  let tilt = 0;

  if (enemy.stunTimer > 0) {
    frameIndex = 0;
    tilt = Math.sin(time * 16) * 0.16;
    scaleX = 1.04;
    scaleY = 0.94;
  } else if (enemy.throwAnim > 0) {
    frameIndex = 3; // Throwing pose!
    const snap = Math.sin((enemy.throwAnim / 0.28) * Math.PI);
    scaleX = 1 + snap * 0.13;
    scaleY = 1 - snap * 0.09;
  } else if (enemy.windupTelegraph) {
    // Brief pre-throw anticipation cue!
    frameIndex = 3;
    scaleX = 0.93;
    scaleY = 1.07;
  } else {
    const fps = enemy.type === "speedy" ? 13.5 : enemy.type === "bully" ? 7.2 : 9.6;
    const stepIdx = Math.floor(enemy.animTime * fps) % WALK_SEQUENCE.length;
    frameIndex = WALK_SEQUENCE[stepIdx];
    const isStride = frameIndex !== 0;
    offsetY = isStride ? (enemy.type === "bully" ? -1.8 : -2.6) : 0;
    scaleX = isStride ? 1.04 : 0.98;
    scaleY = isStride ? 0.97 : 1.02;
  }

  return {
    sheetKey,
    frameIndex,
    scaleX,
    scaleY,
    offsetY,
    tilt,
  };
}

export function getStructureRenderAnim(s, time) {
  // Bouncy squash-and-stretch pop-in right after placement!
  let popScaleX = 1;
  let popScaleY = 1;
  if (s.buildPop > 0) {
    const t = 1 - s.buildPop / 0.28; // 0 -> 1
    const bounce = Math.sin(t * Math.PI * 1.5) * (1 - t) * 0.28;
    popScaleX = 1 - bounce;
    popScaleY = 1 + bounce;
  }

  if (s.type === "catapult") {
    let frameIndex = 0; // loaded
    let extraScaleY = 1;
    let extraScaleX = 1;
    if (s.animState === "launch") {
      frameIndex = 1;
      extraScaleY = 1.08;
      extraScaleX = 0.94;
    } else if (s.animState === "empty") {
      frameIndex = 2;
      extraScaleY = 0.95;
      extraScaleX = 1.06;
    } else if (s.animState === "reload") {
      frameIndex = 3;
    }
    return {
      sheetKey: "struct_catapult_sheet",
      frameIndex,
      scaleX: popScaleX * extraScaleX,
      scaleY: popScaleY * extraScaleY,
      tilt: 0,
    };
  }

  if (s.type === "trap") {
    const sprung = s.springAnim > 0;
    let extraScaleX = 1;
    let extraScaleY = 1;
    if (sprung) {
      const snap = Math.sin((s.springAnim / 0.5) * Math.PI);
      extraScaleY = 1 + snap * 0.14;
      extraScaleX = 1 - snap * 0.08;
    }
    return {
      sheetKey: "struct_trap_sheet",
      frameIndex: sprung ? 1 : 0,
      scaleX: popScaleX * extraScaleX,
      scaleY: popScaleY * extraScaleY,
      tilt: 0,
    };
  }

  if (s.type === "snowman") {
    let frameIndex = 0;
    let tilt = 0;
    if (s.wobble > 0) {
      frameIndex = 2; // Tin bucket hat popping off!
      tilt = Math.sin(s.wobble * 34) * 0.12;
    } else {
      // Gentle winter breeze sway between idle & sway frames
      frameIndex = Math.floor((time + s.id * 0.7) * 1.6) % 2;
    }
    return {
      sheetKey: "struct_snowman_sheet",
      frameIndex,
      scaleX: popScaleX,
      scaleY: popScaleY,
      tilt,
    };
  }

  // Snow Wall (static damaged/intact sprites with pop-in & hit wobble)
  return {
    sheetKey: null,
    frameIndex: 0,
    scaleX: popScaleX,
    scaleY: popScaleY,
    tilt: s.wobble > 0 ? Math.sin(s.wobble * 42) * 0.08 : 0,
  };
}
