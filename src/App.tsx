import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import menuArt from "../Arts/locations/bed.png";
import { SceneArt } from "./SceneArt";
import { visibleChoices, type VisibleChoice } from "./choiceHints";
import computerTheme from "../Music/NeroShizaDev - Ceiling Watcher.mp3";
import mainTheme from "../Music/NeroShizaDev - Layer Drop.mp3";
import deathTheme from "../Music/NeroShizaDev - Pew Error Snap.mp3";
import collectionTheme from "../Music/NeroShizaDev - Pinned Under Glass.mp3";
import victoryTheme from "../Music/NeroShizaDev - Стул на закате.mp3";
import menuTheme from "../Music/NeroShizaDev - Неверные слова (Wrong Words) Boot Theme.mp3";
import {
  DEATHS,
  DIED_FLAG,
  ENDINGS,
  GAME_TITLE,
  MAX_LAYER_DEPTH,
  NESTED_EXIT_SCENE,
  NESTED_START_SCENE,
  RESPAWN_SCENE,
  SCENES,
  START_SCENE,
  TOO_DEEP_SCENE,
  resolveScene,
  sceneText,
} from "./story";
import type { DeathId, EndingId, MemoryKey, StoryContext } from "./story";
import { RUNNER_BEST_KEY, RunnerGame } from "./RunnerGame";

type MusicTrack = "menu" | "main" | "computer" | "death" | "collection" | "victory";

type GraphicsLevel = {
  name: string;
  fontFamily: string;
  fontSize: string;
  color: string;
  bg: string;
  accent: string;
  border: string;
  textShadow: string;
  prefix: string;
  descStyle: string;
};

const TOTAL_DEATHS = Object.keys(DEATHS).length;
const TOTAL_ENDINGS = Object.keys(ENDINGS).length;

const MUSIC_TRACKS: Record<MusicTrack, { src: string; volume: number; loop: boolean }> = {
  menu: { src: menuTheme, volume: 0.34, loop: true },
  main: { src: mainTheme, volume: 0.3, loop: true },
  computer: { src: computerTheme, volume: 0.36, loop: true },
  death: { src: deathTheme, volume: 0.42, loop: false },
  collection: { src: collectionTheme, volume: 0.36, loop: true },
  victory: { src: victoryTheme, volume: 0.4, loop: true },
};

const GRAPHICS_LEVELS: GraphicsLevel[] = [
  {
    name: "HD Remaster",
    fontFamily: "'Georgia', 'Palatino', serif",
    fontSize: "17px",
    color: "#e8e0d4",
    bg: "#1a1a2e",
    accent: "#c4a35a",
    border: "2px solid #c4a35a",
    textShadow: "0 0 8px rgba(196,163,90,0.3)",
    prefix: "",
    descStyle: "Графика потрясающая. Каждая пылинка, каждый луч света.",
  },
  {
    name: "PS2 эпоха",
    fontFamily: "'Courier New', monospace",
    fontSize: "14px",
    color: "#b0b0b0",
    bg: "#0a0a12",
    accent: "#7a9e7a",
    border: "2px solid #7a9e7a",
    textShadow: "none",
    prefix: "",
    descStyle: "Зернисто. Текстуры размыты. Тени квадратные.",
  },
  {
    name: "ASCII Edition",
    fontFamily: "'Courier New', monospace",
    fontSize: "13px",
    color: "#33ff33",
    bg: "#000000",
    accent: "#33ff33",
    border: "1px solid #33ff33",
    textShadow: "0 0 5px rgba(51,255,51,0.5)",
    prefix: "",
    descStyle: "Вы — @. Стол — [СТОЛ]. Шкаф — [ШКАФ]. Добро пожаловать в терминал.",
  },
  {
    name: "бНОПНЯ Mode",
    fontFamily: "'Courier New', monospace",
    fontSize: "13px",
    color: "#ff6633",
    bg: "#0a0000",
    accent: "#ff3333",
    border: "1px solid #ff3333",
    textShadow: "0 0 3px rgba(255,51,51,0.7)",
    prefix: "╠═╣ ",
    descStyle: "бНОПНЯ рДЕУШ ЦТЮЪХЙЮ ЯХКЭМН ЯКСЛЮКЮЯЭ. щРН ДМН.",
  },
];

function corruptText(text: string, level: number) {
  if (level < 2) return text;
  if (level === 2) {
    return text
      .split("")
      .map((char, index) => (index % 13 === 0 ? "_" : char))
      .join("");
  }

  const koi = "абвгдежзиклмнопрстуфхцчшщъыьэюя";
  const cp = "ЮАБЦДЕФГХИЙКЛМНОПЯРСТУЖВЭЫЪЗШЬЧЩ";

  return text
    .split("")
    .map((char) => {
      const index = koi.indexOf(char.toLowerCase());
      if (index === -1) return char;
      const replacement = cp[index % cp.length];
      return char === char.toUpperCase() ? replacement.toUpperCase() : replacement.toLowerCase();
    })
    .join("");
}

function loadDeathSet() {
  try {
    const raw = window.localStorage.getItem("wrong-world-deaths");
    if (!raw) return new Set<DeathId>();
    return new Set(JSON.parse(raw) as DeathId[]);
  } catch {
    return new Set<DeathId>();
  }
}

function loadMemorySet() {
  try {
    const raw = window.localStorage.getItem("wrong-world-memory");
    if (!raw) return new Set<MemoryKey>();
    return new Set(JSON.parse(raw) as MemoryKey[]);
  } catch {
    return new Set<MemoryKey>();
  }
}

function loadEndingSet() {
  try {
    const raw = window.localStorage.getItem("wrong-world-endings");
    if (!raw) return new Set<EndingId>();
    return new Set((JSON.parse(raw) as EndingId[]).filter((id) => id in ENDINGS));
  } catch {
    return new Set<EndingId>();
  }
}

function loadLastDeath(): DeathId | null {
  try {
    const raw = window.localStorage.getItem("wrong-world-last-death");
    if (raw === null) return null;
    const id = Number(raw);
    return id in DEATHS ? (id as DeathId) : null;
  } catch {
    return null;
  }
}

// Секретная «Новая игра» («Дичь идёт») открывается, только когда собраны все смерти и все концовки.
function isCollectionComplete(deaths: Set<DeathId>, endings: Set<EndingId>) {
  return (
    Object.keys(DEATHS).every((id) => deaths.has(Number(id) as DeathId)) &&
    (Object.keys(ENDINGS) as EndingId[]).every((id) => endings.has(id))
  );
}

function DeathCard({ id, death, unlocked }: { id: DeathId; death: (typeof DEATHS)[DeathId]; unlocked: boolean }) {
  return (
    <article className={unlocked ? "death-card" : "death-card death-card--locked"}>
      <div className="death-card__number">💀 СМЕРТЬ #{id}</div>
      <div className="death-card__name">{death.name}</div>
      <div className="death-card__desc">{unlocked ? death.desc : "???"}</div>
    </article>
  );
}

type GameLayerProps = {
  depth?: number;
  hidden?: boolean;
  memory: Set<MemoryKey>;
  lastDeath: DeathId | null;
  onDeath: (id: DeathId) => void;
  onMemory: (flag: MemoryKey) => void;
  onWin: (ending: EndingId) => void;
  onMusicCue?: (track: MusicTrack) => void;
  onExit?: () => void;
  onNestedDeath?: (id: DeathId, text: string) => void;
};

const DIVIDER = "════════════════════════";

function GameLayer({
  depth = 0,
  hidden = false,
  memory,
  lastDeath,
  onDeath,
  onMemory,
  onWin,
  onMusicCue,
  onExit,
  onNestedDeath,
}: GameLayerProps) {
  const [log, setLog] = useState("");
  const currentLine = log.lastIndexOf("\n") + 1;
  const [frame, setFrame] = useState(() => ({
    scene: depth ? NESTED_START_SCENE : START_SCENE,
    run: new Set<string>(),
  }));
  const choicesRef = useRef<HTMLDivElement>(null);
  const [choices, setChoices] = useState<VisibleChoice[]>([]);
  const [nestedGame, setNestedGame] = useState(false);
  const runRef = useRef<Set<string>>(new Set());
  const memoryRef = useRef<Set<MemoryKey>>(new Set(memory));
  const lastDeathRef = useRef<DeathId | null>(lastDeath);
  const startedRef = useRef(false);
  const logRef = useRef<HTMLDivElement | null>(null);

  const style = GRAPHICS_LEVELS[Math.min(depth, GRAPHICS_LEVELS.length - 1)];
  const prefix = style.prefix;

  useEffect(() => {
    for (const key of memory) memoryRef.current.add(key);
  }, [memory]);

  useEffect(() => {
    const element = logRef.current;
    if (!element || hidden) return;
    const showLastLine = () => { element.scrollTop = element.scrollHeight; };
    showLastLine();
    const observer = new ResizeObserver(showLastLine);
    observer.observe(element);
    return () => observer.disconnect();
  }, [log, choices, hidden]);

  useEffect(() => {
    if (choicesRef.current) choicesRef.current.scrollTop = 0;
  }, [choices]);

  const format = (block: string) =>
    block
      .split("\n")
      .map((line) => prefix + line)
      .join("\n");

  const append = (block: string, replace = false) => {
    const formatted = format(depth >= 2 ? corruptText(block, depth) : block);
    setLog((current) => (replace || !current ? formatted : current + "\n\n" + formatted));
  };

  const context = (): StoryContext => ({
    mem: memoryRef.current,
    run: runRef.current,
    depth,
    lastDeath: lastDeathRef.current,
  });

  const die = (deathId: DeathId, text: string, fromNestedGame = false) => {
    if (depth > 0) {
      onNestedDeath?.(deathId, text);
      return;
    }

    const isNew = !memoryRef.current.has(deathId);
    const death = DEATHS[deathId];
    memoryRef.current.add(deathId);
    lastDeathRef.current = deathId;
    if (fromNestedGame) setFrame({ scene: NESTED_START_SCENE, run: new Set(runRef.current) });
    runRef.current = new Set();
    onDeath(deathId);
    if (!memoryRef.current.has(DIED_FLAG)) {
      memoryRef.current.add(DIED_FLAG);
      onMemory(DIED_FLAG);
    }

    append(
      [
        text,
        ...(fromNestedGame ? ["Руна на системнике вспыхивает и гаснет. Смерть в игре оказалась настоящей."] : []),
        "",
        DIVIDER,
        `💀 СМЕРТЬ #${deathId}: ${death.name}`,
        death.desc,
        DIVIDER,
        "",
        "Темнота. Холод. Тишина.",
        isNew ? "Новая смерть в коллекции. Вы запомнили, как это случилось." : "Опять это. Вы ведь уже знали, чем кончится.",
      ].join("\n"),
    );
    setChoices([{ text: "Открыть глаза (опять…)", action: "wake", insight: false, outcome: "unknown" }]);
  };

  const enter = (sceneId: string, replace = false) => {
    const definition = SCENES[sceneId];
    if (!definition) {
      console.warn(`${GAME_TITLE}: unknown scene "${sceneId}"`);
      return;
    }

    const scene = resolveScene(definition, context());
    for (const key of scene.remember ?? []) {
      if (!memoryRef.current.has(key)) {
        memoryRef.current.add(key);
        onMemory(key);
      }
    }
    for (const flag of scene.set ?? []) runRef.current.add(flag);
    for (const flag of scene.unset ?? []) runRef.current.delete(flag);

    const ctx = context();
    // Снимок до сброса жизни сохраняет предметы в кадре смерти.
    setFrame({ scene: sceneId, run: new Set(ctx.run) });
    const text = sceneText(scene, ctx);

    if (scene.death !== undefined) {
      die(scene.death, text);
      return;
    }

    append(scene.showGraphics ? `${style.descStyle}\n\n${text}` : text, replace);
    if (depth === 0) onMusicCue?.(scene.music === "computer" ? "computer" : "main");

    setChoices(visibleChoices(scene, ctx));
  };

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    enter(depth === 0 ? START_SCENE : NESTED_START_SCENE, true);
    // Первая сцена открывается один раз при монтировании слоя (StrictMode вызывает эффект дважды).
  }, []);

  const choose = (choice: VisibleChoice) => {
    if (choice.learnedKey && !memoryRef.current.has(choice.learnedKey)) {
      memoryRef.current.add(choice.learnedKey);
      onMemory(choice.learnedKey);
    }
    switch (choice.action) {
      case "wake":
        enter(RESPAWN_SCENE);
        return;
      case "launch": {
        if (depth >= MAX_LAYER_DEPTH) {
          enter(TOO_DEEP_SCENE);
          return;
        }
        const loadingMessage =
          depth === 0 ? "Красиво, с анимацией." : depth === 1 ? "Полоска дёргается." : "▓▓▓░░░ 43%... ████ ГОТОВО.";
        append(`Загрузка демоверсии «${GAME_TITLE}» v0.${depth + 1}...\n${loadingMessage}`);
        setNestedGame(true);
        return;
      }
      case "exit":
        onExit?.();
        return;
      case "win":
        onWin(choice.ending ?? "survivor");
        return;
    }

    if (choice.to) enter(choice.to);
  };

  if (nestedGame) {
    const nestedStyle = GRAPHICS_LEVELS[Math.min(depth + 1, GRAPHICS_LEVELS.length - 1)];

    return (
      <div
        className="nested-layer"
        hidden={hidden}
        style={
          {
            "--nested-bg": nestedStyle.bg,
            "--nested-border": style.border,
            "--nested-radius": depth > 1 ? "0" : "6px",
            "--nested-padding": depth > 2 ? "4px" : "8px",
            "--nested-shadow": depth === 0 ? "0 0 20px rgba(196,163,90,0.2)" : "none",
          } as CSSProperties
        }
      >
        <GameLayer
          depth={depth + 1}
          hidden={hidden}
          memory={memory}
          lastDeath={lastDeathRef.current}
          onDeath={onDeath}
          onMemory={onMemory}
          onWin={onWin}
          onMusicCue={onMusicCue}
          onExit={() => {
            setNestedGame(false);
            enter(NESTED_EXIT_SCENE);
          }}
          onNestedDeath={(deathId, text) => {
            setNestedGame(false);
            die(deathId, text, true);
          }}
        />
      </div>
    );
  }

  return (
    <section
      className="game-layer"
      hidden={hidden}
      style={
        {
          "--layer-font": style.fontFamily,
          "--layer-size": style.fontSize,
          "--layer-color": style.color,
          "--layer-accent": style.accent,
          "--layer-shadow": style.textShadow,
          "--layer-height": depth > 0 ? `${Math.max(150, 300 - depth * 60)}px` : "55vh",
        } as CSSProperties
      }
      aria-label={style.name}
    >
      <SceneArt scene={frame.scene} run={frame.run} depth={depth} />

      <div ref={logRef} className="story-log" tabIndex={0} aria-label="История">
        {log.slice(0, currentLine)}
        <span className="story-current" aria-live="polite">
          <strong aria-hidden="true">&gt; </strong>{log.slice(currentLine)}
        </span>
      </div>

      {choices.length > 0 && (
        <div className="choice-list" ref={choicesRef} role="group" aria-label="Действия">
          <div className="choice-heading" aria-hidden="true">
            <svg width="26" height="22" viewBox="0 0 26 22" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M1 11h3l5-5h8l5 5h3M4 11l5 5h8l5-5M13 0v4m0 14v4M3 3l3 3m14 10 3 3M3 19l3-3M20 6l3-3" />
              <path d="m13 7 3 4-3 4-3-4z" fill="currentColor" stroke="none" />
            </svg>
            Что сделать?
          </div>
          {choices.map((choice, index) => {
            const label = (choice.insight ? "⚡ " : "") + choice.text;
            const hint = choice.recommended ? "Рекомендуется"
              : choice.outcome === "danger" ? "Смертельный исход"
              : choice.outcome === "safe" ? "Безопасно" : "";
            const back = choice.to === "room" && ["wardrobe", "robe", "book"].includes(frame.scene);
            const glitchedHint = depth >= 3 ? corruptText(label, depth) : null;

            return (
              <button
                key={`${choice.to ?? choice.action}-${index}`}
                type="button"
                className={["choice-button", "choice-button--" + choice.outcome,
                  choice.recommended && "choice-button--recommended", back && "choice-button--back",
                ].filter(Boolean).join(" ")}
                title={glitchedHint ?? undefined}
                aria-label={hint ? label + ". " + hint : label}
                onClick={() => choose(choice)}
              >
                <span className="choice-label">
                  {back && <span aria-hidden="true">← </span>}
                  {prefix}{label}
                </span>
                {choice.recommended && (
                  <span className="choice-recommendation" aria-hidden="true">Рекомендуется</span>
                )}
                {choice.outcome !== "safe" && (
                  <svg className="choice-state" aria-hidden="true" viewBox="0 0 20 20" fill="none"
                    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d={choice.outcome === "danger" ? "m5 5 10 10M5 15 15 5" : "m8 5 5 5-5 5"} />
                  </svg>
                )}
                {glitchedHint !== null && (
                  <span className="choice-button__glitch" aria-hidden="true">
                    {glitchedHint}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function App() {
  const [started, setStarted] = useState(false);
  const [runnerStarted, setRunnerStarted] = useState(false);
  const [deaths, setDeaths] = useState<Set<DeathId>>(loadDeathSet);
  const [memoryFlags, setMemoryFlags] = useState<Set<MemoryKey>>(loadMemorySet);
  const [lastDeath, setLastDeath] = useState<DeathId | null>(loadLastDeath);
  const [endings, setEndings] = useState<Set<EndingId>>(loadEndingSet);
  const [showCollection, setShowCollection] = useState(false);
  const [ending, setEnding] = useState<EndingId | null>(null);
  const [gameTrack, setGameTrack] = useState<MusicTrack>("main");
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeMusicTrackRef = useRef<MusicTrack | null>(null);
  const musicUnlockedRef = useRef(false);

  useEffect(() => {
    window.localStorage.setItem("wrong-world-deaths", JSON.stringify([...deaths]));
  }, [deaths]);

  useEffect(() => {
    window.localStorage.setItem("wrong-world-memory", JSON.stringify([...memoryFlags]));
  }, [memoryFlags]);

  useEffect(() => {
    window.localStorage.setItem("wrong-world-endings", JSON.stringify([...endings]));
  }, [endings]);

  useEffect(() => {
    if (lastDeath === null) window.localStorage.removeItem("wrong-world-last-death");
    else window.localStorage.setItem("wrong-world-last-death", String(lastDeath));
  }, [lastDeath]);

  const playMusic = useCallback((track: MusicTrack, unlock = false) => {
    if (unlock) musicUnlockedRef.current = true;
    if (!musicUnlockedRef.current) return;

    const config = MUSIC_TRACKS[track];
    const current = musicAudioRef.current;

    if (current && activeMusicTrackRef.current === track) {
      // Короткий трек смерти не перезапускаем, когда игрок просто вернулся из коллекции.
      if (!config.loop) return;
      current.volume = config.volume;
      void current.play().catch(() => {});
      return;
    }

    current?.pause();
    const next = new Audio(config.src);
    next.loop = config.loop;
    next.volume = config.volume;
    musicAudioRef.current = next;
    activeMusicTrackRef.current = track;

    void next.play().catch(() => {
      if (musicAudioRef.current === next) activeMusicTrackRef.current = null;
    });
  }, []);

  const track: MusicTrack = ending
    ? "victory"
    : runnerStarted
      ? "main"
      : !started
        ? "menu"
        : showCollection
          ? "collection"
          : gameTrack;
  const trackRef = useRef(track);
  trackRef.current = track;

  useEffect(() => {
    playMusic(track);
  }, [playMusic, track]);

  // Браузер не даёт играть звук до первого действия игрока: музыка загрузки стартует с первым кликом.
  useEffect(() => {
    const unlock = () => playMusic(trackRef.current, true);
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [playMusic]);

  useEffect(
    () => () => {
      musicAudioRef.current?.pause();
    },
    [],
  );

  const handleDeath = useCallback((id: DeathId) => {
    setGameTrack("death");
    setDeaths((previous) => new Set([...previous, id]));
    setMemoryFlags((previous) => new Set([...previous, id]));
    setLastDeath(id);
  }, []);

  const handleMemory = useCallback((flag: MemoryKey) => {
    setMemoryFlags((previous) => new Set([...previous, flag]));
  }, []);

  const handleStart = useCallback(() => {
    setShowCollection(false);
    setRunnerStarted(false);
    setGameTrack("main");
    setStarted(true);
  }, []);

  const handleRunnerStart = useCallback(() => {
    setShowCollection(false);
    setStarted(false);
    setEnding(null);
    setRunnerStarted(true);
  }, []);

  const handleBackToMenu = useCallback(() => {
    setShowCollection(false);
    setStarted(false);
    setRunnerStarted(false);
    setEnding(null);
  }, []);

  const handleWin = useCallback((nextEnding: EndingId) => {
    setShowCollection(false);
    setEndings((previous) => new Set([...previous, nextEnding]));
    setEnding(nextEnding);
  }, []);

  const handleReset = useCallback(() => {
    window.localStorage.removeItem("wrong-world-deaths");
    window.localStorage.removeItem("wrong-world-memory");
    window.localStorage.removeItem("wrong-world-endings");
    window.localStorage.removeItem(RUNNER_BEST_KEY);
    setDeaths(new Set());
    setMemoryFlags(new Set());
    setEndings(new Set());
    setLastDeath(null);
    setEnding(null);
    setStarted(false);
    setRunnerStarted(false);
    setShowCollection(false);
  }, []);

  const collectionComplete = isCollectionComplete(deaths, endings);

  if (ending) {
    const currentEnding = ENDINGS[ending];

    return (
      <main className="ending-screen">
        <div className="ending-card">
          <SceneArt scene={ending === "survivor" ? "escape" : "escape_cactus"} run={new Set()} depth={0} />
          <h1>{currentEnding.icon} {currentEnding.title}</h1>
          <p>{currentEnding.desc}</p>
          {collectionComplete && (
            <p className="ending-unlock">
              💀 {TOTAL_DEATHS} / {TOTAL_DEATHS} · 🌅 {TOTAL_ENDINGS} / {TOTAL_ENDINGS}
              <br />
              Коллекция собрана. Теперь «Новая игра» — правда новая игра.
            </p>
          )}
          <div className="ending-actions">
            <button
              type="button"
              className="gold-button"
              onClick={() => {
                setEnding(null);
                setGameTrack("main");
                setStarted(true);
              }}
            >
              ИГРАТЬ ДАЛЬШЕ
            </button>
            {collectionComplete && (
              <button type="button" className="gold-button new-game-button" onClick={handleRunnerStart}>
                НОВАЯ ИГРА
              </button>
            )}
            <button type="button" className="danger-button" onClick={handleReset}>
              СБРОС
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (runnerStarted) {
    return <RunnerGame onExit={handleBackToMenu} />;
  }

  if (!started) {
    return (
      <main className="title-screen" style={{ backgroundImage: `url("${menuArt}")` }}>
        <div className="title-scrim" />
        <section className="title-card" aria-labelledby="game-title">
          <p className="eyebrow">07:00 · 220 В манны</p>
          <h1 id="game-title">
            Неверные слова <span lang="en">(Wrong Words)</span>
          </h1>
          <p>
            Ваш мир. Ваша комната.
            <br />
            Только за ночь в неё пришла магия — и всё стало неправильным.
          </p>
          <div className="title-actions">
            <button type="button" className="gold-button" onClick={handleStart}>
              ПРОСНУТЬСЯ
            </button>
            {collectionComplete && (
              <button type="button" className="gold-button new-game-button" onClick={handleRunnerStart}>
                НОВАЯ ИГРА
              </button>
            )}
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="wrong-words-shell">
      <header className="game-topbar">
        <div className="death-counter">
          <span className="game-name">{GAME_TITLE}</span>
          <span title="Смерти">💀 {deaths.size} / {TOTAL_DEATHS}</span>
          <span title="Концовки">🌅 {endings.size} / {TOTAL_ENDINGS}</span>
        </div>
        <div className="topbar-actions">
          <button type="button" onClick={() => setShowCollection((value) => !value)}>
            {showCollection ? "Играть" : "Коллекция"}
          </button>
          <button type="button" onClick={handleBackToMenu}>
            Меню
          </button>
        </div>
      </header>

      {showCollection && (
        <section className="collection-panel" aria-label="Коллекция">
          <h2 className="collection-heading">
            Концовки · {endings.size} / {TOTAL_ENDINGS}
          </h2>
          {(Object.keys(ENDINGS) as EndingId[]).map((id) =>
            endings.has(id) ? (
              <article key={id} className="death-card ending-entry">
                <div className="death-card__name">
                  {ENDINGS[id].icon} {ENDINGS[id].title}
                </div>
                <div className="death-card__desc">{ENDINGS[id].desc}</div>
              </article>
            ) : (
              <article key={id} className="locked-death">
                🌅 КОНЦОВКА: ???
              </article>
            ),
          )}
          <h2 className="collection-heading">
            Смерти · {deaths.size} / {TOTAL_DEATHS}
          </h2>
          {Object.entries(DEATHS).map(([id, death]) => {
            const deathId = Number(id) as DeathId;

            return <DeathCard key={id} id={deathId} death={death} unlocked={deaths.has(deathId)} />;
          })}
        </section>
      )}
      <GameLayer
        depth={0}
        hidden={showCollection}
        memory={memoryFlags}
        lastDeath={lastDeath}
        onDeath={handleDeath}
        onMemory={handleMemory}
        onWin={handleWin}
        onMusicCue={setGameTrack}
      />
    </main>
  );
}
