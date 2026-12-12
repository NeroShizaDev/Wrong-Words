#include "ww_art.h"

#define ART_TOP 2
#define ART_FIRST (TILE_USER_INDEX + WW_GLYPH_COUNT)

/* Два банка сразу за шрифтом. Новый кадр готовим в невидимом банке.
   Первая передача до 6912 байт, вторая до 6400 + 640 карты + 112 цветов (NTSC 7200). */
#define FIRST_BATCH 216

static const WWArtFrame* loaded;
static const u16* shownMap;
static const u16 (*palette)[14];
static u16 base;
static u16 run;

static const WWArtFrame* select_frame(const WWGame* game)
{
    const WWArtFrame* frame = ww_art_scenes[game->scene];

    if (game->depth) return &ww_art_nested;
    /* При смерти движок уже сбросил флаги, но вещи должны остаться на прежних местах. */
    if (game->screen != WW_SCREEN_DEATH) run = game->run[0];
    if (frame == &ww_art_computer && (run & WW_RUN_CHAIR_STOOL)) return &ww_art_stool;
    if (frame == &ww_art_wardrobe && (run & WW_RUN_HAS_ROBE)) return &ww_art_wardrobeWorn;
    if (frame == &ww_art_door && (run & WW_RUN_COURIER_GONE)) return &ww_art_clearDoor;
    if (frame == &ww_art_kettle && (run & WW_RUN_TEA_READY)) return &ww_art_tea;
    return frame;
}

static const u16* select_map(const WWArtFrame* frame)
{
    /* Биты соответствуют порядку участков в export-art.mjs. */
    u16 variant = 0;
    const bool mugTaken = (run & (WW_RUN_HAS_TEA | WW_RUN_TEA_READY)) != 0;
    if (frame == &ww_art_room)
    {
        if (run & WW_RUN_HAS_CACTUS) variant |= 1;
        if (run & WW_RUN_CHAIR_STOOL) variant |= 2;
        if (run & WW_RUN_TEA_READY) variant |= 8;
        else if (run & WW_RUN_HAS_TEA) variant |= 4;
    }
    else if ((frame == &ww_art_computer && mugTaken) || (frame == &ww_art_stool && !mugTaken)) variant = 1;
    return frame->maps + variant * WW_ART_COUNT;
}

void ww_draw_art(const WWGame* game)
{
    const WWArtFrame* frame = select_frame(game);
    const u16* map = select_map(frame);
    const u16 (*colors)[14] = game->depth >= 2 ? ww_nested_colors[game->depth == 2 ? 0 : 1] : frame->colors;
    u16 i;

    if (frame != loaded)
    {
        base = (base == ART_FIRST) ? ART_FIRST + WW_ART_BANK : ART_FIRST;
#ifdef WW_SGDK_STUB_H
        /* Предпросмотр без очереди DMA и без дополнительных опросов контроллера. */
        VDP_loadTileData(frame->tiles, base, frame->count, DMA);
#else
        VDP_loadTileData(frame->tiles, base, FIRST_BATCH, DMA_QUEUE);
        SYS_doVBlankProcess();
        /* Эту очередь отправит основной цикл. Старая панорама видна до смены карты. */
        VDP_loadTileData(frame->tiles + FIRST_BATCH * 8, base + FIRST_BATCH, frame->count - FIRST_BATCH, DMA_QUEUE);
#endif
        loaded = frame;
    }
    if (palette != colors)
    {
#ifdef WW_SGDK_STUB_H
        for (i = 0; i < 56; i++) PAL_setColor((i / 14) * 16 + 2 + i % 14, colors[i / 14][i % 14]);
#else
        for (i = 0; i < 4; i++) PAL_setColors(i * 16 + 2, colors[i], 14, DMA_QUEUE);
#endif
        palette = colors;
    }

    if (map == shownMap) return;
#ifdef WW_SGDK_STUB_H
    for (i = 0; i < WW_ART_COUNT; i++)
        VDP_setTileMapXY(BG_B, map[i] + base, i % WW_ART_COLS, ART_TOP + i / WW_ART_COLS);
#else
    VDP_setTileMapDataRectEx(BG_B, map, base, 0, ART_TOP, WW_ART_COLS, WW_ART_ROWS, WW_ART_COLS, DMA_QUEUE);
#endif
    shownMap = map;
}

void ww_hide_art(void)
{
    if (!shownMap) return;
#ifdef WW_SGDK_STUB_H
    u16 i;
    for (i = 0; i < WW_ART_COUNT; i++) VDP_setTileMapXY(BG_B, 0, i % WW_ART_COLS, ART_TOP + i / WW_ART_COLS);
#else
    static const u16 blank[WW_ART_COUNT] = {0};
    VDP_setTileMapDataRect(BG_B, blank, 0, ART_TOP, WW_ART_COLS, WW_ART_ROWS, WW_ART_COLS, DMA_QUEUE);
#endif
    shownMap = 0;
}
