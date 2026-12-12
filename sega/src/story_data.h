/* Сгенерировано sega/tools/export-story.mjs из src/story.ts. Не править вручную: node sega/tools/export-story.mjs */

#ifndef WW_STORY_DATA_H
#define WW_STORY_DATA_H

#include "ww_data.h"

#define WW_TEXT_WIDTH 38
#define WW_MAX_TEXT 932
#define WW_MAX_CHOICES 11
#define WW_MAX_LAYER_DEPTH 3
#define WW_SCENE_COUNT 62
#define WW_CHOICE_DEF_COUNT 240
#define WW_DEATH_COUNT 26
#define WW_ENDING_COUNT 2
#define WW_GLYPH_COUNT 136
#define WW_CODE_COUNT 139

#define WW_SCENE_START 0
#define WW_SCENE_RESPAWN 1
#define WW_SCENE_NESTED_START 30
#define WW_SCENE_NESTED_EXIT 31
#define WW_SCENE_TOO_DEEP 33
#define WW_SCENE_IDLE 13
#define WW_SCENE_DOOR 54
#define WW_SCENE_KETTLE 47
#define WW_SCENE_COMPUTER 16
#define WW_SCENE_CACTUS 43

#define WW_MEM_DIED 0x04000000
/* память "died" — бит 26 */
/* память "know_book" — бит 27 */
/* память "know_mimic" — бит 28 */
/* память "woke_before" — бит 29 */
#define WW_RUN_BOOK_READ 0x1
#define WW_RUN_CACTUS_WATERED 0x2
#define WW_RUN_CHAIR_STOOL 0x4
#define WW_RUN_COURIER_GONE 0x8
#define WW_RUN_HAS_BLANKET 0x10
#define WW_RUN_HAS_CACTUS 0x20
#define WW_RUN_HAS_ROBE 0x40
#define WW_RUN_HAS_TEA 0x80
#define WW_RUN_IDLE_WARNED 0x100
#define WW_RUN_STICKER_READ 0x200
#define WW_RUN_TAMED 0x400
#define WW_RUN_TEA_READY 0x800

#define WW_LEARN_BYTES 40
#define WW_LEARN_SCHEMA 0xC4B04ADEUL
#define WW_LEARN_IDLE 0
#define WW_STR_IDLE 36
#define WW_UI_TITLE 0
#define WW_UI_EYEBROW 1
#define WW_UI_SUBTITLE_1 2
#define WW_UI_SUBTITLE_2 3
#define WW_UI_SUBTITLE_3 4
#define WW_UI_MENU_WAKE 5
#define WW_UI_MENU_COLLECTION 6
#define WW_UI_STATUS_HINT 7
#define WW_UI_COLLECTION 6
#define WW_UI_BACK 8
#define WW_UI_ENDINGS 9
#define WW_UI_DEATHS 10
#define WW_UI_LOCKED 11
#define WW_UI_DEATH_PREFIX 12
#define WW_UI_COLON_SPACE 13
#define WW_UI_DIVIDER 14
#define WW_UI_DARKNESS 15
#define WW_UI_NEW_DEATH 16
#define WW_UI_OLD_DEATH 17
#define WW_UI_NESTED_DEATH 18
#define WW_UI_WAKE 19
#define WW_UI_MORE 20
#define WW_UI_ENDING_CONTINUE 21
#define WW_UI_ENDING_RESET 22
#define WW_UI_LAST_DEATH_NONE 23
#define WW_UI_LAYER_1 24
#define WW_UI_LAYER_2 25
#define WW_UI_LAYER_3 26
#define WW_UI_ICON_DEATH 27
#define WW_UI_ICON_ENDING 28
#define WW_UI_ICON_INSIGHT 29
#define WW_UI_ICON_DANGER 30
#define WW_UI_CURSOR 31
#define WW_UI_PROMPT 32
#define WW_UI_QUOTE_OPEN 33
#define WW_UI_QUOTE_CLOSE 34
#define WW_UI_RECOMMENDED 35

#define WW_CODE_SPACE 3
#define WW_CODE_UNDERSCORE 39
#define WW_CODE_SLASH 13
#define WW_CODE_DIGIT_0 14

extern const char* const ww_strings[];
extern const WWCond ww_conds[];
extern const WWSceneDef ww_scenes[];
extern const WWVariantDef ww_variants[];
extern const WWNoteDef ww_notes[];
extern const WWChoiceDef ww_choices[];
extern const WWDeathDef ww_deaths[];
extern const WWEndingDef ww_endings[];
extern const u8 ww_corrupt[];
extern const u32 ww_font_tiles[];
#if defined(WW_HOST) || defined(WW_SGDK_STUB_H)
extern const char* const ww_glyph_utf8[];
#endif

#endif
