#ifndef WW_AUDIO_H
#define WW_AUDIO_H

#include "ww_types.h"

enum
{
    WW_MUSIC_MAIN,
    WW_MUSIC_COMPUTER,
    WW_MUSIC_DEATH,
    WW_MUSIC_TITLE,
    WW_MUSIC_COLLECTION,
    WW_MUSIC_ENDING,
    WW_MUSIC_SILENT
};

void ww_play_music(u8 track);

#endif
