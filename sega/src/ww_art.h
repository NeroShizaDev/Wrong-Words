/* Панорамы на BG_B, под независимым слоем текста BG_A. */
#ifndef WW_ART_H
#define WW_ART_H

#include "ww_engine.h"

#define WW_ART_COLS 40
#define WW_ART_ROWS 8
#define WW_ART_COUNT (WW_ART_COLS * WW_ART_ROWS)
#define WW_ART_BANK 416

typedef struct
{
    const u32* tiles;
    u16 count;
    u16 colors[4][14];         /* Цвета 2..15 каждой палитры. */
    const u16* maps;           /* По 40×8 ячеек на состояние, общие тайлы и палитры. */
} WWArtFrame;

/* Порядок тот же, что у ww_scenes в story_data.c. */
extern const u16 ww_nested_colors[2][4][14];
extern const WWArtFrame* const ww_art_scenes[WW_SCENE_COUNT];
extern const WWArtFrame ww_art_computer, ww_art_stool, ww_art_nested;
extern const WWArtFrame ww_art_door, ww_art_clearDoor;
extern const WWArtFrame ww_art_room, ww_art_wardrobe, ww_art_wardrobeWorn, ww_art_kettle, ww_art_tea;

void ww_draw_art(const WWGame* game);
void ww_hide_art(void);

#endif
