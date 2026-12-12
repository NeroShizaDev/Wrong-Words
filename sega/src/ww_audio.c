#include <genesis.h>

#include "ww_audio.h"
#include "ww_samples.h"

typedef struct
{
    const u8* data;
    u32 size;
} Sample;

#define SAMPLE(name) {name, sizeof(name)}
static const Sample samples[] =
{
    [WW_MUSIC_MAIN] = SAMPLE(music_room),
    [WW_MUSIC_COMPUTER] = SAMPLE(music_computer),
    [WW_MUSIC_DEATH] = SAMPLE(music_death),
    [WW_MUSIC_TITLE] = SAMPLE(music_title),
    [WW_MUSIC_COLLECTION] = SAMPLE(music_collection),
    [WW_MUSIC_ENDING] = SAMPLE(music_ending)
};

void ww_play_music(u8 track)
{
    if (track == WW_MUSIC_SILENT)
    {
        SND_PCM_stopPlay();
        return;
    }
    const Sample* sample = &samples[track];
    SND_PCM_startPlay(sample->data, sample->size, SOUND_PCM_RATE_16000, SOUND_PAN_CENTER, track != WW_MUSIC_DEATH);
}
