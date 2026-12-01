export const SPRITE_MANIFEST = {
  bg_yard: "./assets/sprites/bg_yard.png",
  title_art: "./assets/sprites/title_art.png",
  player_brian: "./assets/sprites/player_brian.png",
  enemy_kid: "./assets/sprites/enemy_kid.png",
  enemy_speedy: "./assets/sprites/enemy_speedy.png",
  enemy_bully: "./assets/sprites/enemy_bully.png",
  boss_snowplow: "./assets/sprites/boss_snowplow.png",
  struct_wall: "./assets/sprites/struct_wall.png",
  struct_wall_damaged: "./assets/sprites/struct_wall_damaged.png",
  struct_snowman: "./assets/sprites/struct_snowman.png",
  struct_catapult: "./assets/sprites/struct_catapult.png",
  struct_trap: "./assets/sprites/struct_trap.png",
  prop_pine: "./assets/sprites/prop_pine.png",
  pickup_cocoa: "./assets/sprites/pickup_cocoa.png",
  pickup_goldrock: "./assets/sprites/pickup_goldrock.png",
  proj_rockball: "./assets/sprites/proj_rockball.png",
  ui_heart: "./assets/sprites/ui_heart.png",
};

function loadImage(src, label) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${label} (${src})`));
    img.src = src;
  });
}

export async function loadAllAssets() {
  const sprites = {};
  const sheets = {};

  const spritePromises = Object.entries(SPRITE_MANIFEST).map(async ([key, src]) => {
    sprites[key] = await loadImage(src, key);
  });

  const manifestRes = await fetch("./assets/sprites/sheets/manifest.json", { cache: "no-cache" });
  if (!manifestRes.ok) {
    throw new Error(`Failed to load sprite sheet manifest (${manifestRes.status})`);
  }
  const sheetManifest = await manifestRes.json();

  const sheetPromises = Object.entries(sheetManifest).map(async ([key, meta]) => {
    const image = await loadImage(meta.src, key);
    sheets[key] = {
      ...meta,
      image,
    };
  });

  await Promise.all([...spritePromises, ...sheetPromises]);
  return { sprites, sheets };
}
