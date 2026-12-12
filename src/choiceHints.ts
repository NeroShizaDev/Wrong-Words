import {
  IDLE_CHOICE_TEXT, IDLE_SCENE, MAX_LAYER_DEPTH, SCENES, TOO_DEEP_SCENE,
  checkCondition, resolveScene,
} from "./story.ts";
import type { ChoiceDef, SceneVariant, StoryContext } from "./story.ts";

export type VisibleChoice = Omit<ChoiceDef, "action"> & {
  action?: ChoiceDef["action"] | "wake";
  outcome: "unknown" | "safe" | "danger";
  learnedKey?: string;
  recommended?: boolean;
};

// Прогноз вычисляем по той же ветке, в которую попадёт герой сейчас.
// Например, с приручённым мимиком посадка на стул уже не смертельна.
function assess(choice: ChoiceDef, ctx: StoryContext): VisibleChoice {
  const target = choice.action === "launch" && ctx.depth >= MAX_LAYER_DEPTH ? TOO_DEEP_SCENE : choice.to;
  const death = target ? resolveScene(SCENES[target], ctx).death : undefined;
  if (death !== undefined) {
    return { ...choice, outcome: ctx.mem.has(death) ? "danger" : "unknown" };
  }

  // У разных кнопок бывает одна цель (например, комната). Не раскрываем
  // остальные кнопки, когда игрок проверил только одну из них.
  const learnedKey = `safe:${ctx.depth}:${choice.to ?? choice.action}:${choice.text}`;
  return { ...choice, learnedKey, outcome: ctx.mem.has(learnedKey) ? "safe" : "unknown" };
}

export function visibleChoices(scene: SceneVariant, ctx: StoryContext): VisibleChoice[] {
  const available = (scene.choices ?? []).filter((choice) => checkCondition(choice.if, ctx));
  if (ctx.depth === 0 && scene.idle !== false && available.length) {
    available.push({ text: IDLE_CHOICE_TEXT, to: IDLE_SCENE });
  }
  const choices = available.map((choice) => assess(choice, ctx));
  if (choices.length < 2) return choices;

  // Выбираем только среди белых пунктов, независимо от скрытого исхода.
  // Сначала продолжение начатой цепочки, затем первый новый пункт по сценарию.
  let index = choices.findIndex(c => c.outcome === "unknown" && c.preferIf && checkCondition(c.preferIf, ctx));
  if (index < 0) index = choices.findIndex(c => c.outcome === "unknown");
  if (index >= 0) {
    const [recommendation] = choices.splice(index, 1);
    choices.push({ ...recommendation, recommended: true });
  }
  return choices;
}
