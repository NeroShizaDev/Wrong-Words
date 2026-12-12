// node sega/tools/export-art.mjs [--check] (Node 22.18+)
// Из исходных панорам и общей таблицы сцен получаем готовые тайлы, карты и цвета Mega Drive.
// В игре нет декодера PNG. Сборка ROM читает только сгенерированный ww_art_data.c.
import { readFileSync, writeFileSync } from "node:fs";
import { crc32, inflateSync } from "node:zlib";
import { SCENES } from "../../src/story.ts";
import { SCENE_ART, sceneLayers } from "../../src/locations.ts";

const WIDTH = 320, HEIGHT = 64;
const frameURL = (name) => new URL(`../../Arts/locations/${name}.png`, import.meta.url);
const output = new URL("../src/ww_art_data.c", import.meta.url);

// Для исходников достаточно RGB/RGBA 8 бит без чересстрочной развёртки.
// Декодируем целочисленно, одинаково на Windows и в Linux без npm install.
function decodePNG(name) {
  const file = readFileSync(frameURL(name));
  if (file.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    throw new Error(`${name}.png — не PNG. Проверьте git lfs pull.`);
  }
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20);
  if (!width || !height || width * height > 32_000_000 ||
      file[24] !== 8 || ![2, 6].includes(file[25]) || file[28] !== 0) {
    throw new Error(`${name}.png — нужен обычный PNG RGB/RGBA 8 бит без чересстрочной развёртки`);
  }
  const chunks = [];
  for (let at = 8; at < file.length;) {
    const end = at + 8 + file.readUInt32BE(at);
    if (crc32(file.subarray(at + 4, end)) !== file.readUInt32BE(end)) throw new Error(`Ошибка CRC в ${name}.png`);
    const type = file.toString("ascii", at + 4, at + 8);
    if (type === "IDAT") chunks.push(file.subarray(at + 8, end));
    if (type === "IEND") break;
    at = end + 4;
  }
  const channels = file[25] === 2 ? 3 : 4;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(chunks), { maxOutputLength: height * (stride + 1) });
  if (raw.length !== height * (stride + 1)) throw new Error(`Обрезанные данные в ${name}.png`);
  const data = Buffer.alloc(height * stride);
  let src = 0, dest = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[src++];
    if (filter > 4) throw new Error(`Неизвестный фильтр PNG ${filter}`);
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? data[dest - channels] : 0;
      const up = y ? data[dest - stride] : 0;
      const corner = x >= channels && y ? data[dest - stride - channels] : 0;
      const pred = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up
        : filter === 3 ? (left + up) >> 1 : paeth(left, up, corner);
      data[dest++] = raw[src++] + pred;
    }
  }
  return { width, height, data, channels };
}

function paeth(a, b, c) {
  const p = a + b - c;
  const da = Math.abs(p - a), db = Math.abs(p - b), dc = Math.abs(p - c);
  return da <= db && da <= dc ? a : db <= dc ? b : c;
}

// Положение видимой полосы в исходном кадре. 0 — верх, 1 — низ.
const focus = {
  bed: 0.96, room: 0.63, computer: 0.57, stool: 0.76,
  cactus: 0.31, tea: 0.25, wardrobe: 0.35, wardrobeWorn: 0.35,
  window: 0.08, door: 0.88, clearDoor: 0.88, kettle: 0.61, escape: 0.39, corridor: 0.60,
};
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function sample({ width, height, data, channels }, left, top, scale, x, y) {
  const right = Math.min(width, left + scale), bottom = Math.min(height, top + scale);
  let r = 0, g = 0, b = 0;
  for (let sy = Math.floor(top); sy < bottom; sy++) {
    const dy = Math.min(sy + 1, bottom) - Math.max(sy, top);
    for (let sx = Math.floor(left); sx < right; sx++) {
      const i = (sy * width + sx) * channels;
      let weight = dy * (Math.min(sx + 1, right) - Math.max(sx, left));
      if (channels === 4) weight *= data[i + 3] / 255;
      r += data[i] ** 2 * weight;
      g += data[i + 1] ** 2 * weight;
      b += data[i + 2] ** 2 * weight;
    }
  }
  const dither = (bayer[(y % 4) * 4 + x % 4] - 7.5) / 32;
  const level = (v) => Math.min(7, Math.floor(8 * Math.sqrt(v) / (scale * 255) + 0.66 + dither));
  return level(r) | (level(g) << 3) | (level(b) << 6);
}

function pixelIndex(x, y) {
  return (y >> 3) * (WIDTH >> 3) + (x >> 3);
}

function putPixel(tiles, x, y, value) {
  tiles[pixelIndex(x, y)][(y % 8) * 8 + x % 8] = value;
}

// Видимая в комнате кружка у чайника. Та же область панорамы чая, что у TeaMug,
// с силуэтом двух ручек и просветами под разрешение 10×8.
function placeCup(tiles, room, source) {
  const mask = [0x0fc, 0x1fe, 0x3ff, 0x2fd, 0x2fd, 0x3ff, 0x0fc, 0x0fc];
  const left = room.x.findIndex((x) => x >= 79.6);
  const bottom = room.y.findIndex((y) => y >= 56.2);
  const scale = source.width / 614;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 10; x++) {
      if (!(mask[y] & (1 << x))) continue;
      const color = sample(source, (174 + x * 26) * scale, (58 + y * 26) * scale, 26 * scale, x, y);
      putPixel(tiles, left + x, bottom - 8 + y, color);
    }
  }
}

// Один масштаб для обеих осей. Усредняем площадь каждого пикселя 320×64,
// затем переводим в девять бит с упорядоченным дизерингом тёмных полутонов.
function raster(name, anchor = name) {
  const source = decodePNG(name);
  const { width, height } = source;
  const scale = Math.min(width / WIDTH, height / HEIGHT);
  const x0 = (width - WIDTH * scale) / 2;
  const y0 = (height - HEIGHT * scale) * (focus[anchor] ?? 0.5);
  const tiles = Array.from({ length: WIDTH * HEIGHT / 64 }, () => new Uint16Array(64));
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      putPixel(tiles, x, y, sample(source, x0 + x * scale, y0 + y * scale, scale, x, y));
    }
  }
  return {
    tiles,
    x: Array.from({ length: WIDTH }, (_, x) => (x0 + (x + 0.5) * scale) * 100 / width),
    y: Array.from({ length: HEIGHT }, (_, y) => (y0 + (y + 0.5) * scale) * 100 / height),
  };
}

function distance(a, b) {
  const r = (a & 7) - (b & 7);
  const g = ((a >> 3) & 7) - ((b >> 3) & 7);
  const blue = (a >> 6) - (b >> 6);
  return 3 * r * r + 5 * g * g + 2 * blue * blue;
}

// Подбираем 14 цветов по вкладу в суммарную ошибку, учитывая и редкие яркие детали.
// Места 0 и 1 во всех четырёх палитрах остаются фону и шрифту.
function palette(tiles) {
  const count = new Uint32Array(512);
  for (const tile of tiles) for (const c of tile) count[c]++;
  const error = new Uint16Array(512).fill(65535);
  const index = new Uint8Array(512);
  const colors = [];
  for (let i = 0; i < 14; i++) {
    let best = 0;
    for (let c = 1; c < 512; c++) if (count[c] * error[c] ** 2 > count[best] * error[best] ** 2) best = c;
    colors.push(((best & 7) << 1) | ((best & 56) << 2) | ((best & 448) << 3));
    for (let c = 0; c < 512; c++) {
      const d = distance(best, c);
      if (d < error[c]) {
        error[c] = d;
        index[c] = i + 2;
      }
    }
  }
  return { colors, error, index };
}

// Одна палитра на тайл. Каждый дополнительный набор сначала выделяем
// худшему тайлу, затем уточняем по всем тайлам, которым он подходит лучше всего.
function quantize(tiles) {
  let palettes = [palette(tiles)];
  const selected = new Uint8Array(tiles.length);
  for (let pass = 0; pass < 9; pass++) {
    let worst = 0, maxError = 0;
    tiles.forEach((tile, i) => {
      let min = Infinity;
      palettes.forEach(({ error }, p) => {
        let cost = 0;
        for (const c of tile) cost += error[c];
        if (cost < min) { min = cost; selected[i] = p; }
      });
      if (min > maxError) { worst = i; maxError = min; }
    });
    if (pass === 8) break;
    palettes = palettes.map((_, p) => palette(tiles.filter((_, i) => selected[i] === p)));
    if (palettes.length < 4) palettes.push(palette([tiles[worst]]));
  }
  const rows = [];
  tiles.forEach((tile, i) => {
    const { index } = palettes[selected[i]];
    for (let y = 0; y < 8; y++) {
      let row = 0;
      for (let x = 0; x < 8; x++) row = (row << 4) | index[tile[y * 8 + x]];
      rows.push(row >>> 0);
    }
  });
  const map = Array.from(selected, (p, i) => (p << 13) | i);
  return { palettes, map, rows };
}

// Варианты используют те же слои и рамки, что веб-игра. Порядок состояний
// соответствует select_map в ww_art.c. Одеяло ниже видимой полосы.
function variantsFor(name) {
  const layers = (id, flags = []) => sceneLayers(id, new Set(flags));
  if (name === "room") {
    return Array.from({ length: 12 }, (_, mask) => {
      const flags = [];
      if (mask & 1) flags.push("has_cactus");
      if (mask & 2) flags.push("chair_stool");
      if (mask & 4) flags.push("has_tea");
      if (mask & 8) flags.push("tea_ready");
      return layers(name, flags);
    });
  }
  if (name === "computer") return [layers(name), layers(name, ["has_tea"])];
  if (name === "stool") return [layers("chair_stool", ["has_tea"]), layers("chair_stool")];
  if (name === "wardrobeWorn") return [layers("wardrobe", ["has_robe"])];
  if (name === "clearDoor") return [layers("door", ["courier_gone"])];
  return [layers(Object.keys(SCENE_ART).find((id) => SCENE_ART[id] === name))];
}

// Для каждого положения на экране храним только различающиеся тайлы.
// Все состояния одного кадра используют общие палитры и один банк VRAM.
function encodeFrame(name) {
  const base = raster(name);
  const sources = new Map([[name, base]]);
  const cup = name === "room" && decodePNG("tea");
  const tiles = [];
  const variants = [];
  for (const [main, ...layers] of variantsFor(name)) {
    if (main.name !== name) throw new Error(`Ожидался кадр ${name}, получен ${main.name}`);
    const current = base.tiles.map((tile) => tile.slice());
    for (const { name: source, box: [x1, y1, x2, y2] } of layers) {
      if (!sources.has(source)) sources.set(source, raster(source, name));
      const alt = sources.get(source);
      for (let y = 0; y < HEIGHT; y++) {
        if (base.y[y] < y1 || base.y[y] >= y2) continue;
        for (let x = 0; x < WIDTH; x++) {
          if (base.x[x] < x1 || base.x[x] >= x2) continue;
          const i = pixelIndex(x, y);
          const j = (y % 8) * 8 + x % 8;
          current[i][j] = alt.tiles[i][j];
        }
      }
    }
    if (cup && variants.length >= 8) placeCup(current, base, cup);
    variants.push(current.map((tile, i) => {
      for (const previous of variants) {
        const id = previous[i];
        if (tiles[id].every((v, j) => v === tile[j])) return id;
      }
      return tiles.push(tile) - 1;
    }));
  }
  if (tiles.length > 416) throw new Error(`${name}: ${tiles.length} тайлов не поместятся в банк VRAM`);
  const { palettes, map, rows } = quantize(tiles);
  // Между панорамой и текстом по два прозрачных пикселя. Верхние и нижние
  // строки обнуляем во всех вариантах карты, включая дополнительные тайлы.
  for (const variant of variants) {
    for (let x = 0; x < WIDTH / 8; x++) {
      const first = variant[x] * 8;
      const last = variant[variant.length - 1 - x] * 8;
      rows[first] = rows[first + 1] = rows[last + 6] = rows[last + 7] = 0;
    }
  }
  return { palettes, maps: variants.flatMap((variant) => variant.map((i) => map[i])), rows, count: tiles.length };
}

const hex = (n, width) => "0x" + n.toString(16).padStart(width, "0");
function format(data, perLine, width) {
  const lines = [];
  for (let i = 0; i < data.length; i += perLine) {
    const row = data.slice(i, i + perLine).map((v) => hex(v, width)).join(", ");
    lines.push(`        ${row},`);
  }
  return lines.join("\n");
}

const scenes = Object.keys(SCENES);
for (const id of scenes) {
  if (!/^[a-z][a-zA-Z0-9_]*$/.test(SCENE_ART[id] ?? "")) throw new Error(`Для сцены ${id} нет кадра в src/locations.ts`);
}
for (const id of Object.keys(SCENE_ART)) if (!SCENES[id]) throw new Error(`Неизвестная сцена ${id}`);
const frames = [...new Set([...scenes.map((id) => SCENE_ART[id]), "wardrobeWorn", "clearDoor"])];
const result = [
  "/* Сгенерировано командой node sega/tools/export-art.mjs. Не править вручную. */",
  '#include "ww_art.h"',
  "",
  `#if WW_SCENE_COUNT != ${scenes.length} || WW_ART_COLS != ${WIDTH / 8} || WW_ART_ROWS != ${HEIGHT / 8}`,
  '#error "Run node sega/tools/export-art.mjs"',
  "#endif",
  "",
];
let maxTiles = 0;
for (const name of frames) {
  const { palettes, maps, rows, count } = encodeFrame(name);
  maxTiles = Math.max(maxTiles, count);
  result.push(
    `static const u32 tiles_${name}[] = {`, format(rows, 8, 8), "};",
    `static const u16 maps_${name}[] = {`, format(maps, 10, 4), "};",
    `const WWArtFrame ww_art_${name} = {`, `    tiles_${name}, ${count},`, "    {",
  );
  for (const { colors } of palettes) result.push(`        {${colors.map((v) => hex(v, 4)).join(", ")}},`);
  result.push("    },", `    maps_${name}`, "};", "");
  // Для второго и третьего слоёв в игре внутри игры меняются только цвета.
  if (name === "nested") {
    result.push("const u16 ww_nested_colors[2][4][14] = {");
    for (const depth of [2, 3]) {
      result.push("    {");
      for (const { colors } of palettes) {
        const tinted = colors.map((v) => {
          const light = (((v >> 1) & 7) + 2 * ((v >> 5) & 7) + ((v >> 9) & 7) + 2) >> 2;
          const half = light >> 1;
          return depth === 2 ? (half << 9) | (light << 5) | (half << 1) : (half << 5) | (light << 1);
        });
        result.push(`        {${tinted.map((v) => hex(v, 4)).join(", ")}},`);
      }
      result.push("    },");
    }
    result.push("};", "");
  }
}
result.push(`#if WW_ART_BANK < ${maxTiles}`, '#error "Artwork exceeds VRAM bank size"', "#endif", "");
result.push("const WWArtFrame* const ww_art_scenes[WW_SCENE_COUNT] = {");
for (const id of scenes) result.push(`    &ww_art_${SCENE_ART[id]}, /* ${id} */`);
result.push("};", "");
const data = result.join("\n");
if (process.argv.includes("--check")) {
  if (readFileSync(output, "utf8").replaceAll("\r\n", "\n") !== data) {
    throw new Error("Устаревший ww_art_data.c. Выполните node sega/tools/export-art.mjs");
  }
} else {
  writeFileSync(output, data);
}
console.log(`Панорамы Mega Drive: ${frames.length} кадров, ${scenes.length} сцен, ${WIDTH}×${HEIGHT}.`);
