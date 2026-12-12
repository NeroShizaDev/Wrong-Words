import { useEffect, useRef } from "react";
import { sceneLayers } from "./locations";

const images = import.meta.glob<string>("../Arts/locations/*.png", {
  eager: true, query: "?url", import: "default",
});
const art = (name: string) => images[`../Arts/locations/${name}.png`];
const descriptions: Record<string, string> = {
  bed: "Вид из-под золотого одеяла. На тумбочке будильник.",
  room: "Комната с компьютером, окном, шкафом и чайником.",
  computer: "Компьютер с жёлтой запиской на мониторе и кресло с янтарным глазом.",
  stool: "У компьютера стоит деревянная табуретка.",
  wardrobe: "В шкафу висят халат, кольчуга и футболка. Рядом тяжёлая книга и зеркало.",
  wardrobeWorn: "На месте халата пустая вешалка. Кольчуга, футболка, книга и зеркало на месте.",
  cactus: "Одноглазый кактус в горшке на подоконнике.",
  window: "За окном зимний двор. На лавочке кто-то сидит.",
  nested: "На экране у клавиатуры стоит темноволосый мужчина в синей пижаме с мелким золотистым узором.",
  kettle: "В светящемся чайнике свернулась саламандра.",
  tea: "Бежевая кружка с двумя ручками и горячим чаем.",
  door: "Под дверью две тени ног.",
  clearDoor: "Из-под двери струится ровный голубой свет.",
  escape: "Тот же мужчина в синей пижаме едет на кресле-мимике по заснеженному двору навстречу закату.",
  corridor: "Зелёный коридор из переплетённых корней ведёт во двор.",
};

// На дальних планах показываем ту же кружку с чаем, что на крупном плане.
// Контур задан в координатах панорамы чая, включая просветы обеих ручек.
function TeaMug({ position }: { position: string }) {
  return (
    <svg viewBox="170 60 268 202" className={"tea-mug tea-mug--" + position} aria-hidden="true">
      <defs>
        <clipPath id="cup-outline">
          <path clipRule="evenodd" d="M228 78 Q228 63 302 63 Q379 63 379 78 V99 H399 Q435 99 435 135 V171
            Q435 210 399 210 H378 V240 Q378 259 304 259 Q229 259 229 242 V210 H208
            Q172 210 172 173 V135 Q172 99 208 99 H228 Z
            M228 117 H209 Q190 117 190 135 V172 Q190 192 208 192 H228 Z
            M379 117 V192 H399 Q417 192 417 172 V135 Q417 117 399 117 Z" />
        </clipPath>
      </defs>
      <image href={art("tea")} width="614" height="307" clipPath="url(#cup-outline)" />
    </svg>
  );
}

type Props = { scene: string; run: ReadonlySet<string>; depth: number };
export function SceneArt({ scene, run, depth }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const name = sceneLayers(scene, run, depth)[0].name;
  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    let cancelled = false;
    const layers = sceneLayers(scene, run, depth);
    const images = layers.map(({ name }) => {
      const image = new Image();
      image.src = art(name);
      return image;
    });
    // Рисуем всю сцену за один кадр. Пока загружается последний фрагмент,
    // игрок не увидит пустой стол или кресло из другой версии комнаты.
    target.dataset.ready = "false";
    Promise.all(images.map(image => image.decode())).then(() => {
      if (cancelled) return;
      const ctx = target.getContext("2d");
      if (!ctx) return;
      const width = target.width = images[0].naturalWidth;
      const height = target.height = images[0].naturalHeight;
      for (const [index, { box }] of layers.entries()) {
        const [left, top, right, bottom] = box ?? [0, 0, 100, 100];
        const x = Math.round(left * width / 100);
        const y = Math.round(top * height / 100);
        const w = Math.round(right * width / 100) - x;
        const h = Math.round(bottom * height / 100) - y;
        ctx.drawImage(images[index], x, y, w, h, x, y, w, h);
      }
      target.dataset.ready = "true";
    }).catch(() => {
      if (!cancelled) target.dataset.ready = "error";
    });
    return () => { cancelled = true; };
  }, [scene, run, depth]);
  const onStand = run.has("tea_ready") && ["room", "door", "clearDoor"].includes(name);
  const inHand = run.has("has_tea") && !["tea", "escape", "corridor", "nested"].includes(name);
  const atDesk = ["room", "computer", "stool"].includes(name);
  const mug = onStand ? " Кружка у чайника." : inHand ? " Кружка в руке."
    : atDesk && !run.has("tea_ready") ? " Кружка с двумя ручками на столе." : "";

  return (
    <figure className="scene-illustration" data-art={name} data-depth={depth}
      role="img" aria-label={descriptions[name] + mug}>
      <canvas ref={canvas} aria-hidden="true" />
      {onStand && <TeaMug position={name === "room" ? "room" : "door"} />}
      {inHand && <TeaMug position="hand" />}
    </figure>
  );
}
