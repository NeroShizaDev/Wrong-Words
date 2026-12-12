// Регрессии памяти, переходов и смены предметов. Запуск через npm run check:story.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SCENES, MAX_LAYER_DEPTH, resolveScene } from "../src/story.ts";
import { visibleChoices } from "../src/choiceHints.ts";
import { SCENE_ART, sceneLayers } from "../src/locations.ts";

const mem = new Set();
const run = new Set();
function list(id, depth = 0) {
  const ctx = { mem, run, depth };
  const choices = visibleChoices(resolveScene(SCENES[id], ctx), ctx);
  const rec = choices.filter(c => c.recommended);
  const hasNew = choices.length > 1 && choices.some(c => c.outcome === "unknown");
  assert.equal(rec.length, Number(hasNew), `${id}: рекомендация нужна только при наличии нового варианта`);
  if (rec.length) {
    assert.equal(rec[0], choices.at(-1));
    assert.equal(rec[0].outcome, "unknown");
  }
  return choices;
}

function choice(id, to, depth) {
  const next = list(id, depth).find(c => (c.to ?? c.action) === to);
  assert(next, `Нет перехода из ${id} в ${to}`);
  return next;
}

const first = list("start");
assert(first.every(c => c.outcome === "unknown"));
assert.equal(first.at(-1).to, "death_blanket");
assert.deepEqual(list("start"), first, "Одинаковый прогресс даёт один и тот же совет");
assert.deepEqual(first.slice(0, -1).map(c => c.to), ["death_levitation", "stand_up", "death_slippers", "lie_1"]);
mem.add(0);
assert.equal(choice("bed", "death_blanket").outcome, "danger");
assert.equal(choice("bed", "blanket_roll").outcome, "unknown");
mem.add(choice("bed", "stand_up").learnedKey);
assert.equal(list("bed").at(-1).to, "death_levitation");
assert.equal(choice("bed", "stand_up").outcome, "safe");
assert(!choice("bed", "stand_up").recommended);
// Последняя неизвестная смерть в меню тоже заслуживает исследования.
for (const c of list("bed")) if (c.learnedKey) mem.add(c.learnedKey);
mem.add(10);
assert(choice("bed", "death_levitation").recommended);
mem.add(1);
assert(!list("bed").some(c => c.recommended));
assert.deepEqual(list("bed").map(c => c.to), SCENES.bed.choices.map(c => c.to));
mem.add(7);
assert.equal(choice("computer", "sit").outcome, "danger");
mem.add("know_mimic");
assert.equal(choice("computer", "sit").outcome, "unknown");
mem.add(choice("computer", "sit").learnedKey);
assert.equal(choice("computer", "sit").outcome, "safe");
run.add("chair_stool");
assert.equal(choice("computer", "sit").outcome, "unknown");
run.clear();
mem.add(choice("room", "stand_still").learnedKey);
assert.equal(choice("room", "stand_still").outcome, "safe");
assert(!choice("room", "stand_still").recommended);
run.add("idle_warned");
assert.equal(choice("room", "stand_still").outcome, "unknown");
mem.add(25);
assert.equal(choice("room", "stand_still").outcome, "danger");
mem.add(8);
assert.equal(choice("nested_start", "launch", MAX_LAYER_DEPTH).outcome, "danger");
assert.equal(choice("nested_start", "launch", MAX_LAYER_DEPTH - 1).outcome, "unknown");
mem.add(choice("nested_start", "exit", 1).learnedKey);
assert(choice("nested_start", "launch", 1).recommended);
assert(!choice("nested_start", "exit", 1).recommended);
assert.equal(choice("nested_start", "exit", 2).outcome, "unknown");
mem.add(2);
for (const state of [[], ["has_robe"], ["book_read"], ["has_robe", "book_read"]]) {
  run.clear();
  state.forEach(s => run.add(s));
  for (const id of ["wardrobe", "robe", "book"]) {
    assert.equal(choice(id, "room").text, "Отойти от шкафа");
  }
}
mem.add(choice("wardrobe", "room").learnedKey);
assert.equal(choice("window", "room").outcome, "unknown");
// Если знакомы все обычные действия, остаётся новое последствие бездействия.
mem.add(6);
assert(!list("wardrobe").some(c => c.recommended));
run.add("idle_warned");
mem.delete(25);
assert(choice("wardrobe", "stand_still").recommended);
mem.add(25);
assert(!list("wardrobe").some(c => c.recommended));

// Раньше изученный отход от двери зацикливал совет при первом выходе с кактусом.
mem.clear();
run.clear();
for (const death of [13, 17, 20, 22]) mem.add(death);
function learnStep(id, to) {
  const step = choice(id, to);
  assert(step.learnedKey);
  mem.add(step.learnedKey);
}
function checkStep(id, to) {
  const step = choice(id, to);
  if (step.outcome === "unknown") {
    assert(step.recommended, `${id}: совет уводит от ${to}`);
    learnStep(id, to);
  }
  assert(!choice(id, to).recommended, `${id} → ${to}`);
}
learnStep("door", "room");
run.add("has_cactus");
run.add("cactus_watered");
run.add("courier_gone");
for (const id of ["courier_gone", "door"]) {
  assert.equal(choice(id, "escape_cactus").outcome, "unknown");
  assert.equal(choice(id, "room").outcome, "safe");
  assert(choice(id, "escape_cactus").recommended, `${id}: нельзя советовать отход от двери`);
  assert(!list(id).some(c => c.to === "death_void"));
}
run.clear();
learnStep("cactus", "room");
checkStep("cactus", "cactus_friend");
run.add("tamed");
learnStep("room", "escape");
assert(!choice("room", "escape").recommended);
run.add("has_cactus");
checkStep("cactus_friend", "kettle");
assert(!choice("door", "room").recommended);
learnStep("kettle", "room");
for (const tea of [null, "has_tea", "tea_ready"]) {
  if (tea) run.add(tea);
  learnStep("kettle", "tea");
  checkStep("kettle", "water_cactus");
  mem.delete(choice("kettle", "water_cactus").learnedKey);
  if (tea) run.delete(tea);
}
run.add("cactus_watered");
checkStep("water_cactus", "door");
mem.delete(22);
assert(choice("door", "death_courier").recommended, "Вместо закрытого действия предлагаем незнакомого курьера");
mem.add(22);
checkStep("door", "courier_gone");
run.add("courier_gone");
checkStep("courier_gone", "escape_cactus");
checkStep("door", "escape_cactus");
assert.equal(choice("door", "escape").outcome, "safe");
assert(choice("door", "stand_still").recommended);
learnStep("door", "stand_still");
assert(!list("door").some(c => c.recommended));
assert(!choice("escape_cactus", "win").recommended);
assert.equal(choice("escape_cactus", "win").ending, "cactus");
run.clear();
run.add("courier_gone");
assert.equal(choice("door", "death_void").outcome, "danger");
assert(!list("door").some(c => c.to === "escape_cactus"));
console.log("Проверены рекомендации новых действий, смерти, отсутствие повторов и путь с кактусом.");

assert.deepEqual(Object.keys(SCENE_ART).sort(), Object.keys(SCENES).sort());
const art = new Set();
const sources = (id, flags = []) => {
  const layers = sceneLayers(id, new Set(flags));
  layers.forEach(layer => art.add(layer.name));
  return layers.map(layer => layer.name);
};
for (const id of Object.keys(SCENES)) sources(id);
assert.deepEqual(sources("room"), ["room"]);
assert.deepEqual(sources("computer"), ["computer"]);
assert.deepEqual(sources("wardrobe", ["has_robe"]), ["wardrobeWorn", "wardrobe"]);
assert.deepEqual(sources("door", ["courier_gone"]), ["clearDoor"]);
assert.deepEqual(sources("kettle", ["tea_ready"]), ["tea"]);
assert.deepEqual(sources("tea_taken", ["has_tea"]), ["room", "roomTaken"]);
assert.deepEqual(sources("chair_stool", ["chair_stool"]), ["stool", "computer"]);
const objects = ["has_robe", "has_cactus", "has_blanket", "chair_stool"];
for (let mask = 0; mask < 16; ++mask) {
  for (const tea of [[], ["has_tea"], ["tea_ready"]]) {
    const flags = new Set([...objects.filter((_, n) => mask & (1 << n)), ...tea]);
    const room = sceneLayers("room", flags);
    const desk = sceneLayers("computer", flags);
    const sourceAt = (layers, x, y) => layers.findLast(({ box }) =>
      !box || (x >= box[0] && y >= box[1] && x <= box[2] && y <= box[3])).name;
    assert.equal(sourceAt(room, 6, 62), tea.length ? "roomTaken" : "room");
    assert.equal(sourceAt(room, 54, 49), flags.has("has_cactus") ? "roomTaken" : "room");
    assert.equal(sourceAt(room, 31, 80), flags.has("chair_stool") ? "roomTaken" : "room");
    assert.equal(sourceAt(room, 95, 96), flags.has("has_blanket") ? "roomTaken" : "room");
    assert.equal(sourceAt(desk, 12, 60), tea.length ? "stool" : "computer");
    assert.equal(sourceAt(desk, 82, 60), flags.has("chair_stool") ? "stool" : "computer");
  }
}
assert.deepEqual(sceneLayers("room", new Set(["tamed"])), sceneLayers("room", new Set(["has_blanket"])));
assert.deepEqual(Object.keys(SCENES).filter(id => SCENES[id].set?.includes("chair_stool")), ["chair_stool"]);
assert.deepEqual(SCENES.chair_stool.unset, ["has_tea"]);
for (const name of art) {
  const bytes = readFileSync(new URL(`../Arts/locations/${name}.png`, import.meta.url));
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", name);
  assert.equal(bytes.readUInt32BE(16), bytes.readUInt32BE(20) * 2, name);
}
console.log(`Проверены подсказки, возврат от шкафа, ${art.size} панорам и 48 сочетаний предметов.`);
