/*
 * Нативная проверка движка Mega Drive без эмулятора: собирается обычным C-компилятором с WW_HOST.
 * Проходит обе концовки по сценарию, проверяет игру в игре и прах прошлого вас,
 * а затем случайно блуждает по сюжету в поисках переполнений и слишком длинных строк.
 * Запуск на Windows: sega\tools\host-test.cmd
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "ww_engine.h"

static int failures = 0;

#define CHECK(condition, message)                                   \
    do                                                              \
    {                                                               \
        if (!(condition))                                           \
        {                                                           \
            printf("FAIL %s:%d: %s\n", __FILE__, __LINE__, message); \
            failures++;                                             \
        }                                                           \
    } while (0)

static void decode(const u8* codes, u16 length, char* out, size_t size)
{
    size_t used = 0;
    u16 i;

    out[0] = 0;
    for (i = 0; i < length; i++)
    {
        const char* utf8 = ww_glyph_utf8[codes[i]];
        size_t len = strlen(utf8);
        if (used + len + 1 >= size) break;
        memcpy(out + used, utf8, len);
        used += len;
    }
    out[used] = 0;
}

static void decode_string(u16 index, char* out, size_t size)
{
    decode(ww_string(index), ww_string_length(index), out, size);
}

static void screen_text(const WWGame* game, char* out, size_t size)
{
    decode(game->text, game->textLength, out, size);
}

/* Совет относится только к видимым действиям. Цвет ещё неизвестного исхода
 * не зависит от того, окажется ли выбор безопасным или смертельным. */
static void check_recommendations(const WWGame* game)
{
    u8 i;
    u8 unknown = 0;
    u8 recommended = 0;

    for (i = 0; i < game->choiceCount; i++)
    {
        const WWChoice* choice = &game->choices[i];
        if (choice->outcome == WW_UNKNOWN) unknown++;
        if (!choice->recommended) continue;
        recommended++;
        CHECK(choice->outcome == WW_UNKNOWN, "совет только у неизученной кнопки");
        CHECK(i + 1 == game->choiceCount, "рекомендация завершает список");
    }
    CHECK(recommended == (game->choiceCount > 1 && unknown ? 1 : 0),
          "один совет при наличии новых действий, без совета при единственной или изученных кнопках");
}

/* Выбирает вариант, текст которого содержит needle. */
static int pick(WWGame* game, const char* needle)
{
    char buffer[512];
    u8 i;

    check_recommendations(game);
    for (i = 0; i < game->choiceCount; i++)
    {
        decode_string(game->choices[i].text, buffer, sizeof buffer);
        if (strstr(buffer, needle))
        {
            ww_choose(game, i);
            return 1;
        }
    }

    printf("FAIL: нет выбора «%s». Есть:\n", needle);
    for (i = 0; i < game->choiceCount; i++)
    {
        decode_string(game->choices[i].text, buffer, sizeof buffer);
        printf("  - %s\n", buffer);
    }
    failures++;
    return 0;
}

static int play(WWGame* game, const char* const* steps)
{
    for (; *steps; steps++)
        if (!pick(game, *steps)) return 0;
    return 1;
}

static void expect_death(const WWGame* game, int id, const char* label)
{
    char message[128];
    snprintf(message, sizeof message, "%s: ожидалась смерть #%d, а получилось %d", label, id, game->death);
    CHECK(game->screen == WW_SCREEN_DEATH && game->death == id, message);
}

static void expect_choice(const WWGame* game, const char* name, u8 outcome, bool recommended)
{
    char buffer[512];
    u8 i;
    check_recommendations(game);
    for (i = 0; i < game->choiceCount; i++)
    {
        const WWChoice* choice = &game->choices[i];
        decode_string(choice->text, buffer, sizeof buffer);
        if (!strstr(buffer, name)) continue;
        CHECK(choice->outcome == outcome, name);
        CHECK(choice->recommended == recommended, name);
        if (recommended) CHECK(i + 1 == game->choiceCount, "подсказка завершает список");
        return;
    }
    CHECK(FALSE, name);
}

/* Одни и те же действия с новым исходом не должны наследовать вчерашний цвет. */
static void learning(void)
{
    static WWGame game;
    char text[4096];
    u8 i;

    ww_load_progress(&game, 0, 0, WW_NO_DEATH);
    ww_start(&game);
    screen_text(&game, text, sizeof text);
    CHECK(strrchr(text, '\n') && !strncmp(strrchr(text, '\n'), "\n> ", 3), "метка у последней реплики");
    for (i = 0; i < game.choiceCount; i++)
    {
        CHECK(game.choices[i].outcome == WW_UNKNOWN, "в начальном меню все варианты белые");
    }
    expect_choice(&game, "Резко вскочить", WW_UNKNOWN, TRUE);
    expect_choice(&game, "Спрыгнуть на пол", WW_UNKNOWN, FALSE);

    /* Старый формат помнит смерти, но ничего не знает о безопасных действиях. */
    ww_load_progress(&game, WW_MEM_DIED | 1, 0, 0);
    ww_start(&game);
    expect_choice(&game, "Резко вскочить", WW_FATAL, FALSE);
    expect_choice(&game, "Спрыгнуть на пол", WW_UNKNOWN, TRUE);
    expect_choice(&game, "Осторожно встать", WW_UNKNOWN, FALSE);
    expect_choice(&game, "Выбраться из-под", WW_UNKNOWN, FALSE);

    {
        static const char* const steps[] = {"Осторожно встать", "Подойти к компьютеру", "Сесть на стул", "Открыть глаза", NULL};
        play(&game, steps);
        expect_choice(&game, "Осторожно встать", WW_SAFE, FALSE);
        pick(&game, "Осторожно встать");
        expect_choice(&game, "Подойти к компьютеру", WW_SAFE, FALSE);
        pick(&game, "Подойти к компьютеру");
        /* Уже помним смерть №7, но повторное присаживание изменило исход. */
        CHECK(ww_has_death(&game, 7), "память о мимике");
        expect_choice(&game, "Сесть на стул", WW_UNKNOWN, TRUE);
        pick(&game, "Сесть на стул");
        CHECK(game.screen == WW_SCREEN_SCENE, "второй раз мимик не съел героя");
    }

    for (i = 0; i < 2; i++)
    {
        u8 depth;
        for (depth = 0; depth <= WW_MAX_LAYER_DEPTH; depth++)
        {
            const char* label = depth ? "Запустить игру на" : "Запустить демо";
            const u8 result = !i ? WW_UNKNOWN : depth == WW_MAX_LAYER_DEPTH ? WW_FATAL : WW_SAFE;
            CHECK(game.depth == depth, "слой игры в игре");
            expect_choice(&game, label, result, i == 0);
            if (i && depth) expect_choice(&game, "Присмотреться", WW_UNKNOWN, TRUE);
            pick(&game, label);
        }
        expect_death(&game, 8, "слишком глубокий запуск");
        pick(&game, "Открыть глаза");
        pick(&game, "Осторожно встать");
        pick(&game, "Подойти к компьютеру");
        expect_choice(&game, "Сесть на стул", WW_SAFE, FALSE);
        pick(&game, "Сесть на стул");
    }
    /* После смерти в рекурсии известны запуск и опасность, но не выход.
     * Выход на одном слое не должен обучать выходу с другого. */
    pick(&game, "Запустить демо");
    expect_choice(&game, "Выйти из игры", WW_UNKNOWN, FALSE);
    pick(&game, "Присмотреться");
    expect_death(&game, 5, "рекурсия");
    pick(&game, "Открыть глаза");
    pick(&game, "Осторожно встать");
    pick(&game, "Подойти к компьютеру");
    pick(&game, "Сесть на стул");
    pick(&game, "Запустить демо");
    expect_choice(&game, "Присмотреться", WW_FATAL, FALSE);
    expect_choice(&game, "Выйти из игры", WW_UNKNOWN, TRUE);
    pick(&game, "Выйти из игры");
    pick(&game, "Запустить демо");
    expect_choice(&game, "Выйти из игры", WW_SAFE, FALSE);
    pick(&game, "Запустить игру на");
    expect_choice(&game, "Выйти из игры", WW_UNKNOWN, TRUE);
    pick(&game, "Запустить игру на");
    expect_choice(&game, "Запустить игру на", WW_FATAL, FALSE);
    expect_choice(&game, "Выйти из игры", WW_UNKNOWN, TRUE);
    pick(&game, "Выйти из игры");
    expect_choice(&game, "Выйти из игры", WW_UNKNOWN, TRUE);
    pick(&game, "Выйти из игры");
    expect_choice(&game, "Выйти из игры", WW_SAFE, FALSE);
    pick(&game, "Выйти из игры");
    pick(&game, "Встать из-за стола");
    for (i = 0; i < 2; i++)
    {
        expect_choice(&game, "Стоять столбом", i ? WW_SAFE : WW_UNKNOWN, FALSE);
        pick(&game, "Стоять столбом");
        pick(&game, "Пошевелиться");
        expect_choice(&game, "Стоять столбом", i ? WW_FATAL : WW_UNKNOWN, FALSE);
        pick(&game, "Стоять столбом");
        expect_death(&game, 25, "повторное бездействие");
        pick(&game, "Открыть глаза");
        pick(&game, "Осторожно встать");
    }
    ww_load_progress(&game, 0, 0, WW_NO_DEATH);
    ww_start(&game);
    expect_choice(&game, "Осторожно встать", WW_UNKNOWN, FALSE);
    expect_choice(&game, "Резко вскочить", WW_UNKNOWN, TRUE);

    /* Три действия с одной целью «tea» запоминаются раздельно. */
    {
        static const char* const steps[] = {
            "Осторожно встать", "Заняться чайником", "Наклониться над чайником", "Открыть глаза",
            "Осторожно встать", "Заняться чайником", "отойти на три шага", "Выпить чай", "Открыть глаза",
            "Осторожно встать", "Заняться чайником", "отойти на три шага", "Оставить чай", "Заняться чайником", NULL,
        };
        play(&game, steps);
        expect_choice(&game, "Вернуться к кружке", WW_UNKNOWN, TRUE);
        pick(&game, "Вернуться к кружке");
        expect_choice(&game, "Выпить чай", WW_FATAL, FALSE);
        pick(&game, "Взять кружку");
        pick(&game, "Заняться чайником");
        expect_choice(&game, "Поставить кружку", WW_UNKNOWN, TRUE);
        pick(&game, "Поставить кружку");
        pick(&game, "Взять кружку");
        pick(&game, "Подойти к компьютеру");
        pick(&game, "Плеснуть на стул");
        expect_choice(&game, "Сесть на табуретку", WW_UNKNOWN, TRUE);
        pick(&game, "Сесть на табуретку");
        CHECK(game.music == WW_MUSIC_COMPUTER, "герой сел на табуретку");
    }
}

/* Обе концовки и все действия изучены. Даже сюжетные подсказки больше не нужны. */
static void recommendations(void)
{
    static WWGame game;
    ww_load_progress(&game, 0x3FFFFFFFUL, 3, 0);
    memset(game.learned, 0xff, sizeof game.learned);
    ww_start(&game);
    expect_choice(&game, "Полежать ещё", WW_SAFE, FALSE);
    expect_choice(&game, "Выбраться из-под", WW_SAFE, FALSE);
    pick(&game, "Осторожно встать");
    expect_choice(&game, "Подойти к кактусу", WW_SAFE, FALSE);
    pick(&game, "Подойти к кактусу");
    expect_choice(&game, "Протянуть ладонь", WW_SAFE, FALSE);
    pick(&game, "Протянуть ладонь");
    expect_choice(&game, "Заняться чайником", WW_SAFE, FALSE);
    pick(&game, "Заняться чайником");
    expect_choice(&game, "пока кактус сторожит", WW_SAFE, FALSE);
    pick(&game, "пока кактус сторожит");
    expect_choice(&game, "Подойти к двери", WW_SAFE, FALSE);
    pick(&game, "Подойти к двери");
    expect_choice(&game, "Сделать вид", WW_SAFE, FALSE);
    pick(&game, "Сделать вид");
    expect_choice(&game, "довериться кактусу", WW_SAFE, FALSE);
    pick(&game, "довериться кактусу");
    expect_choice(&game, "Выйти во двор", WW_SAFE, FALSE);

    ww_start(&game);
    pick(&game, "Выбраться из-под");
    expect_choice(&game, "Подойти к компьютеру", WW_SAFE, FALSE);
    pick(&game, "Подойти к компьютеру");
    expect_choice(&game, "нырнуть за шкаф", WW_SAFE, FALSE);
    pick(&game, "нырнуть за шкаф");
    expect_choice(&game, "Выехать в дверь", WW_SAFE, FALSE);
}

/* Возврат изучен до первого побега. У двери нельзя советовать бесконечный отход. */
static void cactus_path(void)
{
    static WWGame game;
    const char* const first[] = {
        "Осторожно встать", "Подойти к двери", "Отойти от двери",
        "Подойти к кактусу", "Отойти от кактуса", "Подойти к кактусу", NULL
    };
    const char* const water[] = {
        "Протянуть ладонь", "Заняться чайником", "Отойти от чайника", "Заняться чайником", NULL
    };
    const char* const door[] = {"пока кактус сторожит", "Подойти к двери", NULL};
    const char* const again[] = {"Отойти от двери", "Подойти к двери", NULL};
    const char* const finish[] = {"довериться кактусу", "Выйти во двор", NULL};

    ww_load_progress(&game, WW_MEM_DIED | (1UL << 20) | (1UL << 22), 0, 22);
    ww_start(&game);
    play(&game, first);
    expect_choice(&game, "Протянуть ладонь", WW_UNKNOWN, TRUE);
    expect_choice(&game, "Отойти от кактуса", WW_SAFE, FALSE);
    play(&game, water);
    expect_choice(&game, "пока кактус сторожит", WW_UNKNOWN, TRUE);
    expect_choice(&game, "Отойти от чайника", WW_SAFE, FALSE);
    play(&game, door);
    expect_choice(&game, "Сделать вид", WW_UNKNOWN, TRUE);
    expect_choice(&game, "Отойти от двери", WW_SAFE, FALSE);
    pick(&game, "Сделать вид");
    expect_choice(&game, "довериться кактусу", WW_UNKNOWN, TRUE);
    expect_choice(&game, "Отойти от двери", WW_SAFE, FALSE);
    play(&game, again);
    expect_choice(&game, "довериться кактусу", WW_UNKNOWN, TRUE);
    expect_choice(&game, "Отойти от двери", WW_SAFE, FALSE);
    play(&game, finish);
    CHECK(game.wonEnding == 1, "после отхода от двери остаётся выход с кактусом");

    /* Оба финала знакомы, мимик приручён раньше кактуса. */
    ww_load_progress(&game, 0x3FFFFFFFUL, 3, 0);
    memset(game.learned, 0xff, sizeof game.learned);
    ww_start(&game);
    pick(&game, "Выбраться из-под");
    pick(&game, "Подойти к компьютеру");
    pick(&game, "нырнуть за шкаф");
    pick(&game, "Сначала осмотреться");
    pick(&game, "Подойти к кактусу");
    pick(&game, "Протянуть ладонь");
    expect_choice(&game, "Заняться чайником", WW_SAFE, FALSE);
    pick(&game, "Заняться чайником");
    pick(&game, "пока кактус сторожит");
    expect_choice(&game, "Подойти к двери", WW_SAFE, FALSE);
    pick(&game, "Подойти к двери");
    expect_choice(&game, "Сделать вид", WW_SAFE, FALSE);
    pick(&game, "Сделать вид");
    expect_choice(&game, "Выехать в дверь", WW_SAFE, FALSE);
    expect_choice(&game, "довериться кактусу", WW_SAFE, FALSE);
    play(&game, finish);
    CHECK(game.wonEnding == 1, "мимик не перехватывает финал с кактусом");
}

/* Первым выбирается доступное продолжение, если оно новое. Иначе берём
 * первую незнакомую кнопку в исходном порядке, включая ещё не виденную смерть. */
static void explore_choices(void)
{
    static WWGame game;
    ww_load_progress(&game, WW_MEM_DIED | (1UL << 20), 0, 20);
    ww_start(&game);
    pick(&game, "Осторожно встать");
    expect_choice(&game, "Прочитать стикер", WW_UNKNOWN, TRUE);
    expect_choice(&game, "Стоять столбом", WW_UNKNOWN, FALSE);
    pick(&game, "Подойти к кактусу");
    pick(&game, "Протянуть ладонь");
    expect_choice(&game, "Заняться чайником", WW_UNKNOWN, TRUE);
    expect_choice(&game, "Прочитать стикер", WW_UNKNOWN, FALSE);
    pick(&game, "Подойти к двери");
    expect_choice(&game, "Открыть курьеру", WW_UNKNOWN, FALSE);
    expect_choice(&game, "Отойти от двери", WW_UNKNOWN, TRUE);
    pick(&game, "Отойти от двери");
    pick(&game, "Заняться чайником");
    expect_choice(&game, "пока кактус сторожит", WW_UNKNOWN, TRUE);
    expect_choice(&game, "Наклониться над чайником", WW_UNKNOWN, FALSE);
    pick(&game, "пока кактус сторожит");
    /* Переход к двери уже изучен. Совет переключается на стикер. */
    expect_choice(&game, "Подойти к двери", WW_SAFE, FALSE);
    expect_choice(&game, "Прочитать стикер", WW_UNKNOWN, TRUE);
    pick(&game, "Подойти к двери");
    /* «Сделать вид…» пока скрыто. Первая новая кнопка ведёт к смерти. */
    expect_choice(&game, "Открыть курьеру", WW_UNKNOWN, TRUE);
    pick(&game, "Открыть курьеру");
    expect_death(&game, 22, "неизученная угроза у двери");
    expect_choice(&game, "Открыть глаза", WW_UNKNOWN, FALSE);

    /* Всё изучено, кроме первого бездействия и смерти при его повторе. */
    ww_load_progress(&game, 0x3FFFFFFFUL & ~(1UL << 25), 3, 0);
    memset(game.learned, 0xff, sizeof game.learned);
    game.learned[WW_LEARN_IDLE >> 3] &= (u8) (0xffu ^ (1u << (WW_LEARN_IDLE & 7)));
    ww_start(&game);
    pick(&game, "Осторожно встать");
    expect_choice(&game, "Стоять столбом", WW_UNKNOWN, TRUE);
    pick(&game, "Стоять столбом");
    pick(&game, "Пошевелиться");
    expect_choice(&game, "Стоять столбом", WW_UNKNOWN, TRUE);
    pick(&game, "Стоять столбом");
    expect_death(&game, 25, "тот же выбор с новой угрозой");
    pick(&game, "Открыть глаза");
    pick(&game, "Осторожно встать");
    expect_choice(&game, "Стоять столбом", WW_SAFE, FALSE);
    pick(&game, "Стоять столбом");
    pick(&game, "Пошевелиться");
    expect_choice(&game, "Стоять столбом", WW_FATAL, FALSE);
}

static void scripted(void)
{
    static WWGame game;
    char text[4096];

    ww_load_progress(&game, 0, 0, WW_NO_DEATH);
    ww_start(&game);
    screen_text(&game, text, sizeof text);
    CHECK(strstr(text, "Будильник звонит в 7:00") != NULL, "стартовая сцена");
    CHECK(game.music == WW_MUSIC_MAIN, "в комнате играет основная тема");

    /* Прах прошлого вас называет прошлую смерть. */
    {
        static const char* const steps[] = {"Резко вскочить", NULL};
        play(&game, steps);
        expect_death(&game, 0, "одеяло");
        CHECK(game.music == WW_MUSIC_DEATH, "музыка смерти");
    }
    {
        static const char* const steps[] = {"Открыть глаза", "Осторожно встать", "Подойти к компьютеру", "Сдуть пыль", NULL};
        play(&game, steps);
        expect_death(&game, 11, "пыль");
        screen_text(&game, text, sizeof text);
        CHECK(strstr(text, "того, кого убило «Одеяло-убийца»") != NULL, "прах напоминает прошлую смерть");
    }

    /* Побег на мимике: одеяло, стул, битва титанов, приручение. */
    {
        static const char* const steps[] = {"Открыть глаза", "Осторожно встать", "Подойти к компьютеру", "Сесть на стул", NULL};
        play(&game, steps);
        expect_death(&game, 7, "стул-мимик");
    }
    {
        static const char* const steps[] = {"Открыть глаза", "Выбраться из-под одеяла", "Подойти к компьютеру", "Бросить одеяло на стул-мимик", NULL};
        play(&game, steps);
        expect_death(&game, 23, "битва титанов");
    }
    {
        static const char* const steps[] = {"Открыть глаза", "Выбраться из-под одеяла", "Подойти к компьютеру", "нырнуть за шкаф",
                                            "Выехать в дверь", "Навстречу закату", NULL};
        play(&game, steps);
        CHECK(game.wonEnding == 0, "концовка «Выживший»");
        CHECK(ww_has_ending(&game, 0), "концовка сохранена");
    }

    /* Компьютер и игра в игре: музыка компьютера, четвёртый слой убивает и возвращает в комнату. */
    ww_start(&game);
    {
        static const char* const steps[] = {"Осторожно встать", "Подойти к компьютеру", "Сесть на стул", NULL};
        play(&game, steps);
        CHECK(game.music == WW_MUSIC_COMPUTER, "за компьютером играет его тема");
    }
    {
        static const char* const steps[] = {"Запустить демо «Неверные слова (Wrong Words)»", "Выйти из игры", NULL};
        play(&game, steps);
        CHECK(game.depth == 0 && game.screen == WW_SCREEN_SCENE, "выход из игры возвращает к компьютеру");
    }
    {
        static const char* const steps[] = {"Запустить демо «Неверные слова (Wrong Words)»", "Запустить игру на компьютере в игре",
                                            "Запустить игру на компьютере в игре", NULL};
        play(&game, steps);
        CHECK(game.depth == 3, "третий слой");
        screen_text(&game, text, sizeof text);
        CHECK(strstr(text, "бНОПНЯ") != NULL, "описание графики третьего слоя");
        pick(&game, "Запустить игру");
        expect_death(&game, 8, "слишком глубоко");
        CHECK(game.depth == 0, "смерть в игре схлопывает слои");
        screen_text(&game, text, sizeof text);
        CHECK(strstr(text, "Смерть в игре оказалась настоящей") != NULL, "строка про настоящую смерть");
    }

    /* Стоять столбом: пылесос, а во второй раз — столб. */
    {
        static const char* const steps[] = {"Открыть глаза", "Осторожно встать", "Стоять столбом", "Стоять дальше", NULL};
        play(&game, steps);
        expect_death(&game, 14, "пылесос");
    }
    {
        static const char* const steps[] = {"Открыть глаза", "Осторожно встать", "Стоять столбом", "Пошевелиться", "Стоять столбом", NULL};
        play(&game, steps);
        expect_death(&game, 25, "столб");
    }

    /* Кактус не виноват: испуг, курьер, извинение, полив, зелёный коридор. */
    ww_load_progress(&game, 0, 0, WW_NO_DEATH);
    ww_start(&game);
    {
        static const char* const steps[] = {"Осторожно встать", "Подойти к кактусу", "Потрогать кактус", NULL};
        play(&game, steps);
        expect_death(&game, 20, "кактус");
        screen_text(&game, text, sizeof text);
        CHECK(strstr(text, "Кактус не виноват") != NULL, "название смерти №20");
    }
    {
        static const char* const steps[] = {"Открыть глаза", "Осторожно встать", "Подойти к двери", "Открыть курьеру", NULL};
        play(&game, steps);
        expect_death(&game, 22, "курьер");
    }
    {
        static const char* const steps[] = {"Открыть глаза", "Осторожно встать", "Подойти к кактусу", "Протянуть ладонь",
                                            "Заняться чайником", "пока кактус сторожит", "Подойти к двери", "Сделать вид",
                                            "довериться кактусу", "Выйти во двор", NULL};
        play(&game, steps);
        CHECK(game.wonEnding == 1, "концовка «Кактус не виноват»");
    }
}

static int bit_count(u32 value)
{
    int count = 0;
    for (; value; value &= value - 1) count++;
    return count;
}

static void check_layout(const WWGame* game)
{
    WWLine lines[4];
    u8 rows = 0;
    u8 i;
    check_recommendations(game);
    for (i = 0; i < game->choiceCount; i++)
    {
        const WWChoice* choice = &game->choices[i];
        const u8 width = WW_TEXT_WIDTH - 2;
        const u8 count = ww_wrap(ww_string(choice->text), ww_string_length(choice->text), width, lines, 4);
        CHECK(count >= 1 && count <= 2, "высота кнопки");
        rows += count;
        if (choice->recommended)
        {
            if (lines[count - 1].length + 2 + ww_string_length(WW_UI_RECOMMENDED) > width) rows++;
        }
    }
    CHECK(rows <= 15, "рядом с кнопками не осталось места для реплики");
}

/* Случайное блуждание: ни буфер текста, ни список выборов не должны переполняться. */
static void random_walk(void)
{
    static WWGame game;
    static WWLine lines[64];
    u32 seed = 12345;
    long step;
    u32 deaths = 0;
    u8 endings = 0;
    u16 longestText = 0;
    u8 mostLines = 0;

    ww_load_progress(&game, 0, 0, WW_NO_DEATH);
    ww_start(&game);

    for (step = 0; step < 300000; step++)
    {
        u8 count;
        u8 i;

        CHECK(game.textLength < WW_MAX_TEXT, "буфер текста переполнен");
        CHECK(game.choiceCount > 0 || game.wonEnding != WW_NO_ENDING, "тупик без выборов");
        if (game.textLength > longestText) longestText = game.textLength;

        count = ww_wrap(game.text, game.textLength, WW_TEXT_WIDTH, lines, 64);
        if (count > mostLines) mostLines = count;
        for (i = 0; i < count; i++) CHECK(lines[i].length <= WW_TEXT_WIDTH, "строка шире экрана");

        if (game.screen == WW_SCREEN_DEATH) deaths |= ((u32) 1) << game.death;
        if (game.wonEnding != WW_NO_ENDING)
        {
            endings |= (u8) (1 << game.wonEnding);
            ww_start(&game);
            continue;
        }

        seed = seed * 1103515245u + 12345u;
        check_layout(&game);
        {
            const u8 index = (u8) ((seed >> 16) % game.choiceCount);
            const u8 outcome = game.choices[index].outcome;
            ww_choose(&game, index);
            CHECK(outcome != WW_SAFE || game.screen != WW_SCREEN_DEATH, "зелёная кнопка привела к смерти");
            CHECK(outcome != WW_FATAL || game.screen == WW_SCREEN_DEATH, "красная кнопка оказалась безопасной");
        }
        if (failures > 20) break;
    }

    printf("Случайное блуждание: смертей встречено %d/%d, концовок %d/%d, самый длинный экран %u байт (буфер %d), "
           "строк до %u.\n",
           bit_count(deaths), WW_DEATH_COUNT, bit_count(endings), WW_ENDING_COUNT, longestText, WW_MAX_TEXT,
           mostLines);
}

/* Каждая строка выбора должна помещаться в две строки экрана рядом с курсором. */
static void choice_widths(void)
{
    static WWLine lines[8];
    u16 i;

    for (i = 0; i < WW_CHOICE_DEF_COUNT; i++)
    {
        const u16 text = ww_choices[i].text;
        const u8 count = ww_wrap(ww_string(text), ww_string_length(text), WW_TEXT_WIDTH - 2, lines, 8);
        CHECK(count <= 2, "выбор занимает больше двух строк");
    }
}

int main(void)
{
    learning();
    recommendations();
    cactus_path();
    explore_choices();
    scripted();
    choice_widths();
    random_walk();

    if (failures)
    {
        printf("Провалено проверок: %d\n", failures);
        return 1;
    }
    printf("Движок Mega Drive: все проверки пройдены.\n");
    return 0;
}
