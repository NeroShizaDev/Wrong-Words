/*
 * Снимки экрана Mega Drive без эмулятора: настоящий sega/src/main.c собирается с рабочими заглушками VDP,
 * получает нажатия кнопок по сценарию и сохраняет кадры 320×224 в out/host/screens/*.ppm.
 * Запуск на Windows: sega\tools\screen-preview.cmd
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "genesis.h"

/* Тот же переводимый модуль позволяет проверять сохранение и страницы без
 * добавления отладочных функций в ROM. */
#define main ww_sega_main
#include "../src/main.c"
#undef main

static u32 vram[2048][8];
static u16 tilemap[2][28][64];
static u16 cram[64];
static u8 backgroundIndex;
static u8 sram[64];
static JoyEventCallback* joyHandler;

void VDP_setScreenWidth320(void) {}
void VDP_setBackgroundColor(u8 value) { backgroundIndex = value; }
void VDP_clearPlane(VDPPlane plane, bool wait)
{
    (void) wait;
    memset(tilemap[plane], 0, sizeof tilemap[plane]);
}
void VDP_loadTileData(const u32* data, u16 index, u16 num, TransferMethod tm)
{
    (void) tm;
    /* В стандартной раскладке SGDK 2.11 карта BG_B начинается с 0xC000.
     * Перед ней отведено ещё 96 тайлов под системный шрифт. */
    if (index + num > 0xC000 / 32 - 96) abort();
    if (index != FONT_BASE && index < FONT_BASE + WW_GLYPH_COUNT) abort();
    memcpy(vram[index], data, (size_t) num * 8 * sizeof(u32));
}
void VDP_setTileMapXY(VDPPlane plane, u16 tile, u16 x, u16 y)
{
    if (x >= 40 || y >= 28 || plane > BG_B) abort();
    tilemap[plane][y][x] = tile;
}
void PAL_setColor(u16 index, u16 value) { cram[index & 63] = value; }
void JOY_setEventHandler(JoyEventCallback* CB) { joyHandler = CB; }
void SRAM_enable(void) {}
void SRAM_enableRO(void) {}
void SRAM_disable(void) {}
u8 SRAM_readByte(u32 offset) { if (offset >= sizeof sram) abort(); return sram[offset]; }
void SRAM_writeByte(u32 offset, u8 val) { if (offset >= sizeof sram) abort(); sram[offset] = val; }

static u8 playing = WW_MUSIC_SILENT;
static u16 played[WW_MUSIC_SILENT + 1];

void ww_play_music(u8 track)
{
    /* Одна и та же тема должна идти без перезапуска при движении курсора. */
    if (track > WW_MUSIC_SILENT || track == playing) abort();
    playing = track;
    played[track]++;
}

static void check_music(void)
{
    if (state == STATE_TITLE && playing != WW_MUSIC_TITLE) abort();
    if (state == STATE_COLLECTION && playing != WW_MUSIC_COLLECTION) abort();
    if (state == STATE_ENDING && playing != WW_MUSIC_ENDING) abort();
    if (state != STATE_GAME) return;
    if (game.screen == WW_SCREEN_DEATH)
    {
        if (playing != WW_MUSIC_DEATH && playing != WW_MUSIC_SILENT) abort();
    }
    else if (playing != game.music || (game.depth && playing != WW_MUSIC_COMPUTER)) abort();
}

static void vdp_rgb(u16 color, u8* rgb)
{
    rgb[0] = (u8) (((color >> 1) & 7) * 36);
    rgb[1] = (u8) (((color >> 5) & 7) * 36);
    rgb[2] = (u8) (((color >> 9) & 7) * 36);
}

static void snapshot(const char* name)
{
    static u8 pixels[224][320][3];
    char path[256];
    FILE* file;
    int x, y;

    for (y = 0; y < 224; y++)
    {
        for (x = 0; x < 320; x++)
        {
            u8 plane;
            u16 colorIndex = backgroundIndex;
            for (plane = BG_A; plane <= BG_B; plane++)
            {
                const u16 tile = tilemap[plane][y / 8][x / 8];
                const u16 index = tile & 0x7FF;
                const u16 pal = (tile >> 13) & 3;
                const u32 row = vram[index][y % 8];
                const u8 color = (u8) ((row >> ((7 - x % 8) * 4)) & 0xF);
                if (color)
                {
                    colorIndex = pal * 16 + color;
                    break;
                }
            }
            vdp_rgb(cram[colorIndex], pixels[y][x]);
        }
    }

    snprintf(path, sizeof path, "out/host/screens/%s.ppm", name);
    file = fopen(path, "wb");
    if (!file)
    {
        printf("Не удалось записать %s\n", path);
        exit(1);
    }
    fprintf(file, "P6 320 224 255\n");
    fwrite(pixels, sizeof pixels, 1, file);
    fclose(file);
    printf("Снимок: %s\n", path);
}

/* Выбираем команды по подписи, так как изученные действия меняют порядок.
 * ! — снимок текущей страницы, ? — снимок страницы с вариантами действий. */
static const char* const script[] = {
    "!01-title", "A", "!02-intro", "?02-choices",
    "Осторожно встать", "?03-room",
    "Прочитать стикер", "?04-sticker",
    "Подойти к компьютеру", "?05-computer",
    "Отойти от стола", "?05-room-return", "Подойти к компьютеру",
    "Сесть на стул", "!06-mimic-death",
    "Открыть глаза", "?06-memory", "Осторожно встать", "Подойти к компьютеру", "Сесть на стул", "?07-pc",
    "Запустить демо", "?08-layer-1",
    "Запустить игру на компьютере", "?09-layer-2",
    "Запустить игру на компьютере", "?10-layer-3",
    "Запустить игру на компьютере", "!11-nested-death",
    "S", "D", "D", "!12-collection", "B",
    "Открыть глаза", "Осторожно встать", "Открыть шкаф", "?12-wardrobe",
    "Надеть халат", "?12-robe", "Отойти от шкафа", "Заняться чайником", "?12-kettle",
    "Наклониться над чайником", "Открыть глаза", "Осторожно встать", "Заняться чайником",
    "отойти на три шага", "?12-tea", "Выпить чай", "Открыть глаза", "Осторожно встать",
    "Заняться чайником", "отойти на три шага", "?12-learned-tea", "Взять кружку", "?12-cup",
    "Заняться чайником", "Поставить кружку", "?12-reviewed-tea", "Взять кружку",
    "Подойти к компьютеру", "?12-desk", "Плеснуть на стул", "?12-stool",
    "Отойти от стола", "?12-room-stool", "Подойти к кактусу", "Потрогать кактус",
    "Открыть глаза", "Осторожно встать", "Подойти к двери", "Открыть курьеру",
    "Открыть глаза", "Осторожно встать", "Подойти к кактусу", "?13-cactus-insight",
    "Протянуть ладонь", "?13-cactus-taken", "Заняться чайником", "пока кактус сторожит", "?14-watered",
    "Подойти к двери", "Сделать вид", "довериться кактусу", "?15-green-corridor",
    "Выйти во двор", "!16-ending", "A",
    "Резко вскочить", "Открыть глаза", "Выбраться из-под одеяла", "Подойти к компьютеру",
    "Бросить одеяло на стул-мимик", "Открыть глаза", "Выбраться из-под одеяла",
    "Подойти к компьютеру", "нырнуть за шкаф", "Выехать в дверь", "?16-escape",
    "Навстречу закату", "!16-survivor", "B", "!17-reset",
    NULL,
};

static int step = 0;

/* Сравниваем со строкой выбора до вывода на экран, без переноса слов на границе тайлов. */
static u8 find_choice(const char* label)
{
    char buffer[512];
    u8 i;
    for (i = 0; i < game.choiceCount; i++)
    {
        const u8* text = ww_string(game.choices[i].text);
        size_t used = 0;
        while (*text)
        {
            const char* glyph = ww_glyph_utf8[*text++];
            const size_t size = strlen(glyph);
            if (used + size >= sizeof buffer) abort();
            memcpy(buffer + used, glyph, size);
            used += size;
        }
        buffer[used] = 0;
        if (strstr(buffer, label)) return i;
    }
    fprintf(stderr, "Нет действия «%s», шаг %d, сцена %u\n", label, step, game.scene);
    exit(1);
}

static u16 palMode;
u16 SYS_isPAL(void) { return palMode; }

static void check_controls(void)
{
    const u16 actions[] = {BUTTON_A, BUTTON_B, BUTTON_C, BUTTON_START};
    u16 pad, i, frame, delay;

    state = STATE_COLLECTION;
    for (pad = JOY_1; pad <= JOY_2; pad++)
    {
        for (i = 0; i < sizeof actions / sizeof actions[0]; i++)
        {
            on_joy(pad, actions[i], actions[i]);
            if (read_controls() != actions[i]) abort();
            for (frame = 0; frame < 60; frame++) if (read_controls()) abort();
            on_joy(pad, actions[i], 0);
        }

        for (palMode = 0; palMode <= 1; palMode++)
        {
            delay = palMode ? 20 : 24;
            on_joy(pad, BUTTON_DOWN, BUTTON_DOWN);
            if (read_controls() != BUTTON_DOWN) abort();
            for (frame = 1; frame < delay; frame++) if (read_controls()) abort();
            if (read_controls() != BUTTON_DOWN) abort();
            for (frame = 1; frame < delay / 4; frame++) if (read_controls()) abort();
            if (read_controls() != BUTTON_DOWN) abort();
            on_joy(pad, BUTTON_DOWN, 0);
            for (frame = 0; frame < 30; frame++) if (read_controls()) abort();
        }
    }

    palMode = 0;
    on_joy(JOY_1, BUTTON_UP, BUTTON_UP);
    on_joy(JOY_2, BUTTON_DOWN, BUTTON_DOWN);
    if (read_controls()) abort();
    on_joy(JOY_1, BUTTON_UP, 0);
    on_joy(JOY_2, BUTTON_DOWN, 0);
    on_joy(JOY_2, BUTTON_UP, BUTTON_UP);
    if (read_controls() != BUTTON_UP) abort();
    on_joy(JOY_1, BUTTON_A, BUTTON_A);
    if (read_controls() != BUTTON_A) abort();
    on_joy(JOY_1, BUTTON_A, 0);
    for (frame = 0; frame < 60; frame++) if (read_controls()) abort();
    on_joy(JOY_2, BUTTON_UP, 0);
    state = STATE_TITLE;
    printf("Проверены оба порта, удержание и отпускание кнопок в PAL и NTSC.\n");
}

static void check_storage(void)
{
    /* Загружаем запись старой версии с открытой смертью №0 и одной концовкой. */
    const u8 old[10] = {'W', 'W', '0', '1', 0x04, 0, 0, 1, 1, 0};
    u16 i;
    memcpy(sram, old, sizeof old);
    load_progress();
    if (game.memory != 0x04000001 || game.endings != 1 || game.lastDeath != 0) abort();
    for (i = 0; i < WW_LEARN_BYTES; i++) if (game.learned[i]) abort();
    game.learned[0] = 0x25;
    game.learned[WW_LEARN_BYTES - 1] = 0x41;
    save_progress();
    ww_load_progress(&game, 0, 0, WW_NO_DEATH);
    load_progress();
    if (game.learned[0] != 0x25 || game.learned[WW_LEARN_BYTES - 1] != 0x41) abort();
    sram[LEARN_START] ^= 1;
    load_progress();
    if (game.memory != 0x04000001 || game.endings != 1) abort();
    for (i = 0; i < WW_LEARN_BYTES; i++) if (game.learned[i]) abort();
    memset(sram, 0, sizeof sram);
}

/* У всех вариантов одинаковый отступ. Курсор не перекрывает текст.
 * Проверяем цвет и символы каждой строки даже при переходах между снимками. */
static void check_choice_text(void)
{
    u8 i;
    if (state != STATE_GAME || page != pageCount - 1) return;
    for (i = 0; i < game.choiceCount; i++)
    {
        const WWChoice* choice = &game.choices[i];
        const u8* text = ww_string(choice->text);
        const u16 pal = choice->outcome == WW_SAFE ? PAL_SAFE : choice->outcome == WW_FATAL ? PAL_DANGER : PAL_TEXT;
        u8 line;
        if (choice->recommended)
        {
            const u8* label = ww_string(WW_UI_RECOMMENDED);
            const u16 len = ww_string_length(WW_UI_RECOMMENDED);
            const u16 row = choiceRow[i] + choiceLineCount[i] - 1 + (recommendationBelow ? 1 : 0);
            u16 x;
            if (choice->outcome != WW_UNKNOWN || i + 1 != game.choiceCount || row > BOTTOM_ROW) abort();
            for (x = 0; x < len; x++)
                if (tilemap[BG_A][row][SCREEN_COLS - LEFT - len + x] != glyph_tile(label[x], PAL_TEXT)) abort();
        }
        for (line = 0; line < choiceLineCount[i]; line++)
        {
            const WWLine* part = &choiceLines[i][line];
            const u16 row = choiceRow[i] + line;
            const u16 pointer = i == cursor && !line ? glyph_tile(ww_string(WW_UI_CURSOR)[0], PAL_ACCENT) : 0;
            u8 x;
            if (row > BOTTOM_ROW || part->length > CHOICE_WIDTH) abort();
            if (tilemap[BG_A][row][LEFT] != pointer || tilemap[BG_A][row][LEFT + 1]) abort();
            for (x = 0; x < part->length; x++)
                if (tilemap[BG_A][row][LEFT + 2 + x] != glyph_tile(text[part->start + x], pal)) abort();
        }
    }
}

bool SYS_doVBlankProcess(void)
{
    const char* action = script[step];
    u16 button = 0;

    check_choice_text();
    check_music();

    if (!action)
    {
        u16 i;
        if (state != STATE_TITLE) abort();
        load_progress();
        if (game.memory || game.endings || game.lastDeath != WW_NO_DEATH) abort();
        for (i = 0; i < WW_LEARN_BYTES; i++) if (game.learned[i]) abort();
        for (i = 0; i <= WW_MUSIC_SILENT; i++) if (!played[i]) abort();
        if (played[WW_MUSIC_ENDING] != 2 || played[WW_MUSIC_SILENT] != 1) abort();
        printf("Проверены снимки, SRAM, пять музыкальных тем и сигнал смерти.\n");
        exit(0);
    }
    if (action[0] == '!' || (action[0] == '?' && page == pageCount - 1))
    {
        if (action[0] == '?' && state != STATE_GAME) abort();
        if (!strcmp(action, "!16-ending") && (state != STATE_ENDING || game.wonEnding != 1)) abort();
        if (!strcmp(action, "!16-survivor") && (state != STATE_ENDING || game.wonEnding != 0 || ww_ending_count(&game) != 2)) abort();
        if ((!strcmp(action, "!06-mimic-death") || !strcmp(action, "!11-nested-death")) && playing != WW_MUSIC_DEATH) abort();
        if (!strcmp(action, "?07-pc") && playing != WW_MUSIC_COMPUTER) abort();
        if (!strcmp(action, "?03-room") && playing != WW_MUSIC_MAIN) abort();
        snapshot(action + 1);
        step++;
        return TRUE;
    }
    if (!action[1])
    {
        switch (action[0])
        {
            case 'A': button = BUTTON_A; break;
            case 'B': button = BUTTON_B; break;
            case 'S': button = BUTTON_START; break;
            case 'D': button = BUTTON_DOWN; break;
            default: abort();
        }
        step++;
    }
    else if (state != STATE_GAME) abort();
    else if (page < pageCount - 1) button = BUTTON_A;
    else if (cursor != find_choice(action)) button = BUTTON_DOWN;
    else
    {
        button = BUTTON_A;
        step++;
    }
    const u16 pad = (step & 1) ? JOY_2 : JOY_1;
    joyHandler(pad, button, button);
    joyHandler(pad, button, 0);
    return TRUE;
}

int main(void)
{
    check_controls();
    check_storage();
    return ww_sega_main(TRUE);
}
