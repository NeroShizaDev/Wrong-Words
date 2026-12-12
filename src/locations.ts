// Одна таблица для веб-версии и конвертера графики Mega Drive.
// Имя кадра не зависит от формулировки реплики или номера смерти.
export const SCENE_ART: Record<string, string> = {
  start: "bed",
  bed: "bed",
  death_blanket: "bed",
  death_levitation: "bed",
  death_slippers: "bed",
  lie_1: "bed",
  lie_2: "bed",
  lie_3: "bed",
  death_wait: "bed",
  stand_up: "room",
  blanket_roll: "room",
  room: "room",
  sticker: "computer",
  stand_still: "room",
  death_vacuum: "room",
  room_move: "room",
  computer: "computer",
  chair_kick: "computer",
  pc_standing: "computer",
  death_dust: "computer",
  sit: "computer",
  pc: "computer",
  skull: "computer",
  task_manager: "computer",
  death_update: "computer",
  death_anticheat: "computer",
  alt_f4: "computer",
  death_altf4: "computer",
  death_cord: "computer",
  death_drivers: "computer",
  nested_start: "nested",
  game_exit: "computer",
  death_recursion: "nested",
  death_too_deep: "nested",
  wardrobe: "wardrobe",
  death_book: "wardrobe",
  book: "wardrobe",
  robe: "wardrobe",
  death_mirror: "wardrobe",
  window: "window",
  death_window: "window",
  death_window_update: "window",
  curtain: "room",
  cactus: "cactus",
  death_cactus: "cactus",
  cactus_friend: "room",
  death_pocket: "cactus",
  kettle: "kettle",
  water_cactus: "kettle",
  death_kettle: "kettle",
  tea: "tea",
  death_tea: "tea",
  tea_taken: "room",
  chair_stool: "stool",
  door: "door",
  death_courier: "door",
  courier_gone: "door",
  death_void: "door",
  death_titans: "computer",
  tame: "computer",
  escape: "escape",
  escape_cactus: "corridor",
};

// Области исходных панорам в процентах [слева, сверху, справа, снизу].
// Заменяем только изменившийся участок. Другие предметы остаются на своих местах.
export type ArtLayer = { name: string; box?: [number, number, number, number] };
export function sceneLayers(scene: string, run: ReadonlySet<string>, depth = 0): ArtLayer[] {
  let name = depth ? "nested" : SCENE_ART[scene];
  const mugOnDesk = !run.has("has_tea") && !run.has("tea_ready");
  if (name === "computer" && run.has("chair_stool")) name = "stool";
  if (name === "wardrobe" && run.has("has_robe")) name = "wardrobeWorn";
  if (name === "door" && run.has("courier_gone")) name = "clearDoor";
  if (name === "kettle" && run.has("tea_ready")) name = "tea";
  const layers: ArtLayer[] = [{ name }];
  if (name === "room") {
    if (!mugOnDesk) layers.push({ name: "roomTaken", box: [3.7, 57.8, 9.5, 66.8] });
    if (run.has("has_cactus")) layers.push({ name: "roomTaken", box: [51, 41, 56.9, 56] });
    if (run.has("chair_stool")) layers.push({ name: "roomTaken", box: [23, 46, 43, 98] });
    if (run.has("has_blanket") || run.has("tamed")) layers.push({ name: "roomTaken", box: [75, 85, 100, 100] });
  }
  if (name === "computer" || name === "stool") {
    // Обе сцены используют одну и ту же кружку и один и тот же пустой стол.
    const desk = mugOnDesk ? "computer" : "stool";
    if (desk !== name) layers.push({ name: desk, box: [5, 52, 18, 72.5] });
  }
  if (name === "wardrobeWorn") layers.push({ name: "wardrobe", box: [73, 0, 100, 100] });
  return layers;
}
