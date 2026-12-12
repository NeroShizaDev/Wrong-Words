// Скриншоты PC-версии для README: npm run screenshots (собирает игру и снимает её в окне Electron 1280×720).
// Игра проходится кликами по тексту кнопок, снимки ложатся в docs/screens/*.png.
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");

const outDir = path.join(__dirname, "../docs/screens");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    useContentSize: true,
    show: false,
    backgroundColor: "#0a0a12",
    webPreferences: { partition: "screenshots", backgroundThrottling: false },
  });
  const run = (code) => win.webContents.executeJavaScript(code);

  const click = async (text) => {
    const found = await run(`(() => {
      const button = [...document.querySelectorAll("button")]
        .filter((b) => b.offsetParent !== null)
        .find((b) => (b.getAttribute("aria-label") || b.innerText).includes(${JSON.stringify(text)}));
      if (!button) return false;
      button.click();
      return true;
    })()`);
    if (!found) throw new Error(`Нет кнопки «${text}»`);
    await wait(65);
  };

  // Сравниваем видимые пиксели после отрисовки слоёв в игре.
  const samples = new Map();
  const shot = async (name) => {
    for (let attempt = 0; attempt < 100; ++attempt) {
      const ready = await run("document.querySelector('.scene-illustration canvas')?.dataset.ready");
      if (!ready || ready === "true") break;
      if (ready === "error" || attempt === 99) throw new Error("Не загружена иллюстрация " + name);
      await wait(50);
    }
    await run("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))");
    await win.webContents.capturePage();
    await wait(140);
    const image = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, `${name}.png`), image.toPNG());
    const rect = await run("document.querySelector('.scene-illustration')?.getBoundingClientRect().toJSON()");
    if (rect) {
      const area = (x, y, w, h) => image.crop({
        x: Math.round(rect.left + rect.width * x), y: Math.round(rect.top + rect.height * y),
        width: Math.round(rect.width * w), height: Math.round(rect.height * h),
      }).toBitmap();
      samples.set(name, {
        mug: area(.043, .59, .044, .065), chair: area(.25, .48, .15, .41),
        cup: area(.062, .54, .11, .16), monitor: area(.31, .19, .12, .17),
        kettle: area(.795, .49, .035, .07),
      });
    }
    console.log(`docs/screens/${name}.png`);
  };

  const play = async (...steps) => {
    for (const step of steps) await click(step);
  };

  try {
    fs.mkdirSync(outDir, { recursive: true });
    await win.loadFile(path.join(__dirname, "../dist/index.html"));
    await wait(800);

    const title = await run("document.querySelector('#game-title')?.textContent");
    if (title !== "Неверные слова (Wrong Words)" || title !== (await run("document.title"))) {
      throw new Error(`Проверьте название игры «${title}»`);
    }
    const background = await run("getComputedStyle(document.querySelector('.title-screen')).backgroundImage");
    if (background === "none") throw new Error("Не задан фон титульного экрана");
    await shot("title");
    await play("ПРОСНУТЬСЯ");
    const recommended = () => run("document.querySelector('.choice-button--unknown:last-child .choice-recommendation')?.parentElement.querySelector('.choice-label').innerText");
    assert.equal(await recommended(), "Резко вскочить с кровати");
    await play("Осторожно встать");
    await shot("room");

    await play("Открыть шкаф");
    await shot("wardrobe");
    await play("Надеть халат", "Отойти от шкафа", "Подойти к компьютеру");
    await shot("computer");
    await play("Сесть на стул");
    await shot("death");

    await play("Открыть глаза", "Осторожно встать", "Подойти к компьютеру", "Сесть на стул");
    await play("Запустить демо «Неверные слова (Wrong Words)»");
    await shot("game-in-game");

    await play("Запустить игру на компьютере в игре", "Запустить игру на компьютере в игре", "Запустить игру на компьютере в игре");
    await play("Открыть глаза", "Осторожно встать", "Заняться чайником", "Наклониться");
    const brew = ["Открыть глаза", "Осторожно встать", "Заняться чайником", "на три шага"];
    await play(...brew, "Выпить чай");
    await play(...brew);
    await shot("tea");
    await play("Оставить чай");
    await shot("stand");
    await play("Заняться чайником", "Вернуться к кружке", "Взять кружку", "Подойти к компьютеру");
    await shot("potion");
    await play("Плеснуть на стул");
    await shot("stool");
    await play("Отойти от стола");
    await shot("hints");
    assert.equal(await run("document.querySelectorAll('.choice-key, .choice-button svg').length"), 0);
    assert(await run("!!document.querySelector('.choice-button--unknown:last-child .choice-recommendation')"));
    assert(await run("Array.from(document.querySelectorAll('.choice-label')).every(el => !/^[0-9⚡✓✔✕×←]/.test(el.innerText))"));
    await play("Подойти к кактусу", "Потрогать кактус");
    await play("Открыть глаза", "Осторожно встать", "Подойти к двери", "Открыть курьеру");
    await play("Открыть глаза", "Осторожно встать", "Подойти к кактусу", "Протянуть ладонь");
    await play("Заняться чайником");
    assert.match(await recommended(), /пока кактус сторожит/);
    await play("пока кактус сторожит", "Подойти к двери", "Сделать вид");
    assert.match(await recommended(), /довериться кактусу/);
    await play("довериться кактусу");
    await shot("cactus");
    await play("Выйти во двор");
    await shot("ending");

    await play("ИГРАТЬ ДАЛЬШЕ", "Коллекция");
    await shot("collection");
    await play("Играть", "Резко вскочить", "Открыть глаза", "скатать его", "Подойти к компьютеру");
    await play("Бросить одеяло", "Открыть глаза", "скатать его", "Подойти к компьютеру");
    await play("нырнуть за шкаф", "Выехать в дверь");
    await shot("escape");
    await play("Навстречу закату");

    function compare(part, from, to, same) {
      const match = samples.get(from)[part].equals(samples.get(to)[part]);
      assert.equal(match, same, "Проверьте участок " + part + " при переходе " + from + " → " + to);
    }
    compare("mug", "room", "stand", false);
    compare("kettle", "room", "stand", false);
    compare("chair", "room", "stand", true);
    compare("mug", "room", "hints", true);
    compare("chair", "room", "hints", false);
    compare("cup", "computer", "potion", false);
    compare("cup", "computer", "stool", true);
    compare("monitor", "computer", "potion", true);
    console.log("Пиксели кружки, чайника, кресла и монитора проверены.");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }

  app.quit();
});
