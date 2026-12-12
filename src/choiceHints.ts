import {
  IDLE_CHOICE_TEXT, IDLE_SCENE, MAX_LAYER_DEPTH, SCENES, TOO_DEEP_SCENE,
  checkCondition, isInsight, resolveScene,
} from "./story.ts";
import type { ChoiceDef, SceneVariant, StoryContext } from "./story.ts";

export type VisibleChoice = Omit<ChoiceDef, "action"> & {
  action?: ChoiceDef["action"] | "wake";
  insight: boolean;
  outcome: "unknown" | "safe" | "danger";
  learnedKey?: string;
  recommended?: boolean;
};

// Прогноз вычисляем по той же ветке, в которую попадёт герой сейчас.
// Например, с приручённым мимиком посадка на стул уже не смертельна.
function assess(choice: ChoiceDef, ctx: StoryContext): VisibleChoice {
  const target = choice.action === "launch" && ctx.depth >= MAX_LAYER_DEPTH ? TOO_DEEP_SCENE : choice.to;
  const death = target ? resolveScene(SCENES[target], ctx).death : undefined;
  const insight = isInsight(choice);
  if (death !== undefined) {
    return { ...choice, insight, outcome: ctx.mem.has(death) ? "danger" : "unknown" };
  }

  // У разных кнопок бывает одна цель (например, комната). Не раскрываем
  // остальные кнопки, когда игрок проверил только одну из них.
  const learnedKey = `safe:${ctx.depth}:${choice.to ?? choice.action}:${choice.text}`;
  return { ...choice, insight, learnedKey, outcome: ctx.mem.has(learnedKey) ? "safe" : "unknown" };
}

function priority(choice: VisibleChoice, ctx: StoryContext) {
  if (choice.outcome !== "safe") return 0;
  if (choice.action === "win" || choice.to === "escape" || choice.to === "escape_cactus") return 100;
  if (choice.action === "exit") return 90;
  if (choice.action === "launch" || choice.to === IDLE_SCENE || choice.to?.startsWith("lie_")) return 0;
  if (choice.to === "door" && ctx.run.has("tamed")) return 85;
  if (choice.to === "computer" && ctx.run.has("has_blanket") && ctx.mem.has(23)) return 80;
  if (choice.to === "cactus" && ctx.mem.has(20)) return 75;
  if (choice.to === "tame" || choice.to === "water_cactus" || choice.to === "courier_gone") return 70;
  if (choice.insight) return 60;
  if (choice.to === "room" || choice.to === "pc") return 10;
  return 30;
}

export function visibleChoices(scene: SceneVariant, ctx: StoryContext): VisibleChoice[] {
  const available = (scene.choices ?? []).filter((choice) => checkCondition(choice.if, ctx));
  if (ctx.depth === 0 && scene.idle !== false && available.length) {
    available.push({ text: IDLE_CHOICE_TEXT, to: IDLE_SCENE });
  }
  const choices = available.map((choice) => assess(choice, ctx));
  if (choices.length < 2) return choices;

  // Сначала учитываем цель игрока. Знакомая кнопка «Отойти» не должна
  // вытеснять ещё не опробованное продолжение или вести по кругу.
  const step = scene.choices?.find(c => c.preferIf && checkCondition(c.preferIf, ctx));
  let best = -1;
  let score = 0;
  choices.forEach((choice, index) => {
    if (step && available[index] !== step) return;
    const next = priority(choice, ctx);
    if (next > score) {
      best = index;
      score = next;
    }
  });
  if (best >= 0) {
    const [recommendation] = choices.splice(best, 1);
    choices.push({ ...recommendation, recommended: true });
  }
  return choices;
}
