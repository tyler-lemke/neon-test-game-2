export const CANVAS_W = 640;
export const CANVAS_H = 480;

// Playable snowy backyard inside the generated fence perimeter
export const ARENA = {
  minX: 54,
  maxX: 586,
  minY: 86,
  maxY: 422,
  gateMinX: 235,
  gateMaxX: 405,
};

// Tactical fort-building grid aligned cleanly inside the yard
export const GRID = {
  tileSize: 40,
  originX: 60,
  originY: 120,
  cols: 13, // 60 + 13*40 = 580
  rows: 7,  // 120 + 7*40 = 400
};

export const GAME_MODES = {
  arcade: {
    id: "arcade",
    label: "ARCADE (3 HP)",
    maxHp: 3,
    scoreMult: 1,
    startingSnow: 70,
  },
  classic1999: {
    id: "classic1999",
    label: "1999 CLASSIC (1-HIT)",
    maxHp: 1,
    scoreMult: 1.5,
    startingSnow: 85,
  },
};

export const PREP_DURATION = 10.0;

export const BUILD_ITEMS = {
  wall: {
    id: "wall",
    key: "1",
    name: "Snow Wall",
    shortName: "WALL",
    cost: 15,
    maxHp: 4,
    radius: 20,
    blocksEnemies: true,
    blocksEnemyShots: true,
    attractsEnemies: false,
    sprite: "struct_wall",
    damagedSprite: "struct_wall_damaged",
    desc: "Blocks enemy snowballs & slows kids. Your rock-balls lob right over it!",
  },
  snowman: {
    id: "snowman",
    key: "2",
    name: "Snowman Decoy",
    shortName: "DECOY",
    cost: 25,
    maxHp: 5,
    radius: 17,
    blocksEnemies: true,
    blocksEnemyShots: true,
    attractsEnemies: true,
    aggroRange: 230,
    sprite: "struct_snowman",
    desc: "Draws rival kids' snowball fire away from Brian!",
  },
  trap: {
    id: "trap",
    key: "3",
    name: "Spring Log Trap",
    shortName: "TRAP",
    cost: 30,
    maxHp: 2, // 2 snaps before breaking
    radius: 18,
    blocksEnemies: false,
    blocksEnemyShots: false,
    attractsEnemies: false,
    triggerRadius: 24,
    damage: 2,
    knockback: 260,
    stunDuration: 1.4,
    cooldown: 0.7,
    sprite: "struct_trap",
    desc: "WHACK! Springs a hidden log into rushing kids, knocking them dizzy!",
  },
  catapult: {
    id: "catapult",
    key: "4",
    name: "Snow Catapult",
    shortName: "CATAPULT",
    cost: 45,
    maxHp: 3,
    radius: 19,
    blocksEnemies: true,
    blocksEnemyShots: true,
    attractsEnemies: false,
    range: 340,
    fireRate: 2.35,
    damage: 2,
    splashRadius: 44,
    sprite: "struct_catapult",
    desc: "Auto-launches mega snow boulders with splash knockback!",
  },
};

export const BUILD_ORDER = ["wall", "snowman", "trap", "catapult"];

export const ENEMY_TYPES = {
  kid: {
    id: "kid",
    name: "Rival Kid",
    sprite: "enemy_kid",
    hp: 2,
    speed: 62,
    radius: 15,
    fireCooldown: 1.9,
    projectileSpeed: 205,
    preferredDist: 175,
    score: 100,
    snowReward: 12,
  },
  speedy: {
    id: "speedy",
    name: "Speedy Kid",
    sprite: "enemy_speedy",
    hp: 1,
    speed: 106,
    radius: 14,
    fireCooldown: 1.45,
    projectileSpeed: 235,
    preferredDist: 115,
    score: 130,
    snowReward: 14,
  },
  bully: {
    id: "bully",
    name: "Bully Giant",
    sprite: "enemy_bully",
    hp: 5,
    speed: 44,
    radius: 20,
    fireCooldown: 2.35,
    projectileSpeed: 190,
    preferredDist: 200,
    spreadCount: 3,
    spreadAngle: 0.28,
    score: 260,
    snowReward: 25,
  },
  snowplow: {
    id: "snowplow",
    name: "THE SNOWPLOW",
    sprite: "boss_snowplow",
    hp: 28,
    speed: 68,
    chargeSpeed: 185,
    radius: 30,
    fireCooldown: 1.95,
    projectileSpeed: 215,
    score: 1200,
    snowReward: 60,
    isBoss: true,
  },
};

// Classic escalating waves paying tribute to 1999 Snowbrawl + Sno2play Snowplow boss!
export const WAVES = [
  {
    wave: 1,
    title: "BACKYARD AMBUSH",
    subtitle: "Two rival kids spotted at the gate!",
    bonusSnow: 35,
    spawns: [
      { type: "kid", delay: 0.4 },
      { type: "kid", delay: 1.5 },
      { type: "kid", delay: 3.6 },
    ],
  },
  {
    wave: 2,
    title: "NEIGHBORHOOD RUSH",
    subtitle: "Watch out for speedy flankers!",
    bonusSnow: 45,
    spawns: [
      { type: "kid", delay: 0.4 },
      { type: "speedy", delay: 1.3 },
      { type: "kid", delay: 2.5 },
      { type: "speedy", delay: 3.6 },
      { type: "kid", delay: 5.0 },
    ],
  },
  {
    wave: 3,
    title: "THE BIG BULLY",
    subtitle: "Heavy hitter fires 3-snowball spreads!",
    bonusSnow: 55,
    spawns: [
      { type: "kid", delay: 0.4 },
      { type: "bully", delay: 1.5 },
      { type: "speedy", delay: 2.9 },
      { type: "kid", delay: 4.2 },
      { type: "speedy", delay: 5.5 },
      { type: "bully", delay: 7.0 },
    ],
  },
  {
    wave: 4,
    title: "SNOWBALL BLITZ",
    subtitle: "Hold the snow fort!",
    bonusSnow: 70,
    spawns: [
      { type: "speedy", delay: 0.3 },
      { type: "speedy", delay: 1.0 },
      { type: "bully", delay: 2.0 },
      { type: "kid", delay: 3.0 },
      { type: "kid", delay: 4.0 },
      { type: "bully", delay: 5.2 },
      { type: "speedy", delay: 6.4 },
      { type: "kid", delay: 7.6 },
    ],
  },
  {
    wave: 5,
    title: "BOSS: THE SNOWPLOW!",
    subtitle: "Smash the mega-plow before it flattens your fort!",
    bonusSnow: 90,
    isBossWave: true,
    spawns: [
      { type: "snowplow", delay: 0.8 },
      { type: "kid", delay: 3.2 },
      { type: "speedy", delay: 6.4 },
      { type: "kid", delay: 10.0 },
    ],
  },
];

export function getWaveConfig(waveNum) {
  if (waveNum <= WAVES.length) {
    return WAVES[waveNum - 1];
  }
  // Procedural Endless Mode scaling beyond Wave 5
  const extra = waveNum - WAVES.length;
  const spawns = [];
  const totalCount = 6 + extra * 2;
  let t = 0.4;
  if (waveNum % 3 === 2) {
    spawns.push({ type: "snowplow", delay: 1.0 });
  }
  for (let i = 0; i < totalCount; i++) {
    const roll = (i * 37 + waveNum * 13) % 10;
    const type = roll < 3 ? "bully" : roll < 6 ? "speedy" : "kid";
    spawns.push({ type, delay: t });
    t += Math.max(0.65, 1.35 - extra * 0.08);
  }
  return {
    wave: waveNum,
    title: waveNum % 3 === 2 ? `ENDLESS PLOW WAVE ${waveNum}` : `ENDLESS BLIZZARD ${waveNum}`,
    subtitle: "Survive the endless neighborhood onslaught!",
    bonusSnow: 65 + extra * 10,
    isBossWave: waveNum % 3 === 2,
    spawns,
  };
}
