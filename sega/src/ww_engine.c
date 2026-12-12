#include "ww_engine.h"

#define DEATH_BIT(id) (((u32)1) << (id))

const u8* ww_string(u16 index)
{
    return (const u8*) ww_strings[index];
}

u16 ww_string_length(u16 index)
{
    const u8* text = ww_string(index);
    u16 length = 0;
    while (text[length] != WW_CODE_END) length++;
    return length;
}

static bool condition_ok(const WWGame* game, u16 index, u8 depth, u16 run)
{
    const WWCond* cond = &ww_conds[index];

    if ((game->memory & cond->memAll) != cond->memAll) return FALSE;
    if (game->memory & cond->memNone) return FALSE;
    if ((run & cond->runAll) != cond->runAll) return FALSE;
    if (run & cond->runNone) return FALSE;
    if ((s16) depth < cond->minDepth) return FALSE;
    if ((s16) depth > cond->maxDepth) return FALSE;
    return TRUE;
}

static const WWVariantDef* resolve_scene(const WWGame* game, u16 scene, u8 depth, u16 run)
{
    const WWSceneDef* def = &ww_scenes[scene];
    u8 i;

    for (i = 0; i < def->variantCount; i++)
    {
        const WWVariantDef* variant = &ww_variants[def->firstVariant + i];
        if (condition_ok(game, variant->cond, depth, run)) return variant;
    }
    return &ww_variants[def->firstVariant + def->variantCount - 1];
}

static void put_code(WWGame* game, u8 code)
{
    if (game->textLength < WW_MAX_TEXT) game->text[game->textLength++] = code;
}

static void put_string(WWGame* game, u16 index);

static void put_last_death(WWGame* game)
{
    if (game->lastDeath == WW_NO_DEATH)
    {
        put_string(game, WW_UI_LAST_DEATH_NONE);
        return;
    }
    put_string(game, WW_UI_QUOTE_OPEN);
    put_string(game, ww_deaths[(u8) game->lastDeath].name);
    put_string(game, WW_UI_QUOTE_CLOSE);
}

static void put_string(WWGame* game, u16 index)
{
    const u8* text = ww_string(index);

    while (*text != WW_CODE_END)
    {
        if (*text == WW_CODE_LAST_DEATH) put_last_death(game);
        else put_code(game, *text);
        text++;
    }
}

static void put_number(WWGame* game, u8 value)
{
    if (value >= 10) put_code(game, WW_CODE_DIGIT_0 + value / 10);
    put_code(game, WW_CODE_DIGIT_0 + value % 10);
}

/* Порча текста в игре внутри игры, как corruptText() в веб-версии. */
static void corrupt(WWGame* game, u16 from)
{
    u16 i;

    if (game->depth < 2) return;
    for (i = from; i < game->textLength; i++)
    {
        if (game->depth == 2)
        {
            if ((i - from) % 13 == 0 && game->text[i] != WW_CODE_NEWLINE && game->text[i] != WW_CODE_SPACE) game->text[i] = WW_CODE_UNDERSCORE;
        }
        else if (game->text[i] < WW_CODE_COUNT)
        {
            game->text[i] = ww_corrupt[game->text[i]];
        }
    }
}

#define NO_LEARNING 0xFFFF

static const WWChoiceDef wakeChoice = {WW_UI_WAKE, 0, WW_SCENE_RESPAWN, WW_KIND_WAKE, 0, 0, NO_LEARNING, 0, 0};
static const WWChoiceDef idleChoice = {WW_STR_IDLE, 0, WW_SCENE_IDLE, WW_KIND_GOTO, 0, 0, WW_LEARN_IDLE, 0, 0};

static bool learned(const WWGame* game, u16 id)
{
    return (game->learned[id >> 3] & (1 << (id & 7))) != 0;
}

/* К моменту входа в сцену уже известен её фактический исход. */
static void remember_safe(WWGame* game, u16 id)
{
    if (id == NO_LEARNING || learned(game, id)) return;
    game->learned[id >> 3] |= (u8) (1 << (id & 7));
    game->saveDirty = TRUE;
}

/* Разрешаем цель с флагами того слоя, в который попадёт игрок.
 * Цвет смерти берём из коллекции, в том числе из сохранений версии 0.2.
 * Для ещё не встречавшейся смерти белый цвет не выдаёт исход. */
static u8 add_choice(WWGame* game, const WWChoiceDef* def)
{
    WWChoice* choice;
    const WWVariantDef* next;
    u8 depth = game->depth;
    u16 run = game->run[depth];

    if (game->choiceCount >= WW_MAX_CHOICES) return 0;
    choice = &game->choices[game->choiceCount++];
    choice->text = def->text;
    choice->target = def->target;
    choice->kind = def->action;
    choice->ending = def->ending;
    choice->insight = def->insight;
    choice->learnedId = def->learnedBase + depth;
    choice->outcome = WW_UNKNOWN;
    choice->recommended = FALSE;

    switch (choice->kind)
    {
        case WW_KIND_WAKE:
            return 0;
        case WW_KIND_WIN:
            if (!learned(game, choice->learnedId)) return 0;
            choice->outcome = WW_SAFE;
            return def->priority;
        case WW_KIND_LAUNCH:
            if (depth >= WW_MAX_LAYER_DEPTH)
                choice->target = WW_SCENE_TOO_DEEP;
            else
            {
                choice->target = WW_SCENE_NESTED_START;
                depth++;
                run = 0;
            }
            break;
        case WW_KIND_EXIT:
            choice->target = WW_SCENE_NESTED_EXIT;
            if (depth) depth--;
            run = game->run[depth];
            break;
    }

    next = resolve_scene(game, choice->target, depth, run);
    if (next->death >= 0)
    {
        if (ww_has_death(game, (u8) next->death)) choice->outcome = WW_FATAL;
        return 0;
    }
    if (!learned(game, choice->learnedId)) return 0;
    choice->outcome = WW_SAFE;
    /* Динамическая часть priority() из src/choiceHints.ts. */
    if (def->target == WW_SCENE_DOOR && (run & WW_RUN_TAMED)) return 85;
    if (def->target == WW_SCENE_COMPUTER && (run & WW_RUN_HAS_BLANKET) && ww_has_death(game, 23)) return 80;
    if (def->target == WW_SCENE_CACTUS && ww_has_death(game, 20)) return 75;
    return def->priority;
}

/* Переносим единственную подсказку вниз, остальные кнопки остаются в прежнем порядке. */
static void recommend(WWGame* game, u8 index)
{
    WWChoice selected = game->choices[index];
    u8 last = game->choiceCount - 1;

    if (!last || selected.outcome != WW_SAFE) return;
    while (index < last)
    {
        game->choices[index] = game->choices[index + 1];
        index++;
    }
    selected.recommended = TRUE;
    game->choices[last] = selected;
}

/* Отмечаем последнюю логическую строку сцены, до автоматического переноса слов.
 * Строки с описанием смерти и технические сообщения идут отдельным блоком. */
static void mark_current_line(WWGame* game)
{
    u16 i = game->textLength;
    if (!i || i + 2 > WW_MAX_TEXT) return;
    while (i && game->text[i - 1] != WW_CODE_NEWLINE)
    {
        game->text[i + 1] = game->text[i - 1];
        i--;
    }
    game->text[i] = ww_string(WW_UI_PROMPT)[0];
    game->text[i + 1] = WW_CODE_SPACE;
    game->textLength += 2;
}

static void die(WWGame* game, u8 id)
{
    const bool nested = game->depth > 0;
    const bool isNew = (game->memory & DEATH_BIT(id)) == 0;
    u8 i;

    /* Смерть в игре внутри игры настоящая: все слои схлопываются в комнату. */
    if (nested)
    {
        put_code(game, WW_CODE_NEWLINE);
        put_string(game, WW_UI_NESTED_DEATH);
    }
    put_code(game, WW_CODE_NEWLINE);
    put_code(game, WW_CODE_NEWLINE);
    put_string(game, WW_UI_DIVIDER);
    put_code(game, WW_CODE_NEWLINE);
    put_string(game, WW_UI_DEATH_PREFIX);
    put_number(game, id);
    put_string(game, WW_UI_COLON_SPACE);
    put_string(game, ww_deaths[id].name);
    put_code(game, WW_CODE_NEWLINE);
    put_string(game, ww_deaths[id].desc);
    put_code(game, WW_CODE_NEWLINE);
    put_string(game, WW_UI_DIVIDER);
    put_code(game, WW_CODE_NEWLINE);
    put_code(game, WW_CODE_NEWLINE);
    put_string(game, WW_UI_DARKNESS);
    put_code(game, WW_CODE_NEWLINE);
    put_string(game, isNew ? WW_UI_NEW_DEATH : WW_UI_OLD_DEATH);

    game->memory |= DEATH_BIT(id) | WW_MEM_DIED;
    game->lastDeath = (s8) id;
    game->depth = 0;
    for (i = 0; i <= WW_MAX_LAYER_DEPTH; i++) game->run[i] = 0;
    game->screen = WW_SCREEN_DEATH;
    game->death = (s8) id;
    game->music = WW_MUSIC_DEATH;
    game->saveDirty = TRUE;

    game->choiceCount = 0;
    add_choice(game, &wakeChoice);
}

static void enter(WWGame* game, u16 scene, u16 learnedId)
{
    const WWVariantDef* variant = resolve_scene(game, scene, game->depth, game->run[game->depth]);
    u8 bestIndex = 0;
    u8 bestPriority = 0;
    bool following = FALSE;
    u16 textStart;
    u8 i;

    if ((game->memory | variant->rememberMask) != game->memory)
    {
        game->memory |= variant->rememberMask;
        game->saveDirty = TRUE;
    }
    game->run[game->depth] |= variant->setMask;
    game->run[game->depth] &= (u16) ~variant->unsetMask;

    game->scene = scene;
    game->screen = WW_SCREEN_SCENE;
    game->death = WW_NO_DEATH;
    game->textLength = 0;
    game->choiceCount = 0;

    if ((variant->flags & WW_VARIANT_GRAPHICS) && game->depth > 0)
    {
        const u8 level = game->depth > 3 ? 3 : game->depth;
        put_string(game, level == 1 ? WW_UI_LAYER_1 : level == 2 ? WW_UI_LAYER_2 : WW_UI_LAYER_3);
        put_code(game, WW_CODE_NEWLINE);
        put_code(game, WW_CODE_NEWLINE);
    }

    textStart = game->textLength;
    put_string(game, variant->text);
    for (i = 0; i < variant->noteCount; i++)
    {
        const WWNoteDef* note = &ww_notes[variant->firstNote + i];
        if (!condition_ok(game, note->cond, game->depth, game->run[game->depth])) continue;
        put_code(game, WW_CODE_NEWLINE);
        put_string(game, note->text);
    }

    if (variant->death < 0) corrupt(game, textStart);
    mark_current_line(game);
    if (variant->death >= 0)
    {
        die(game, (u8) variant->death);
        return;
    }

    remember_safe(game, learnedId);

    for (i = 0; i < variant->choiceCount; i++)
    {
        const WWChoiceDef* def = &ww_choices[variant->firstChoice + i];
        const u16 run = game->run[game->depth];
        const bool step = !following && def->preferCond && condition_ok(game, def->preferCond, game->depth, run);
        u8 priority;

        /* Как в visibleChoices: если продолжение ещё закрыто или не изучено,
         * не заменяем его советом отойти или выбрать другую концовку. */
        if (step)
        {
            following = TRUE;
            bestPriority = 0;
        }
        if (!condition_ok(game, def->cond, game->depth, run)) continue;
        priority = add_choice(game, def);
        if ((!following || step) && priority > bestPriority)
        {
            bestPriority = priority;
            bestIndex = game->choiceCount - 1;
        }
    }
    if (game->depth == 0 && (variant->flags & WW_VARIANT_IDLE) && game->choiceCount > 0)
    {
        add_choice(game, &idleChoice);
    }
    if (bestPriority) recommend(game, bestIndex);

    game->music = (game->depth > 0 || (variant->flags & WW_VARIANT_COMPUTER)) ? WW_MUSIC_COMPUTER : WW_MUSIC_MAIN;
}

void ww_load_progress(WWGame* game, u32 memory, u8 endings, s8 lastDeath)
{
    u16 i;
    for (i = 0; i < WW_LEARN_BYTES; i++) game->learned[i] = 0;
    game->memory = memory;
    game->endings = endings;
    game->lastDeath = (lastDeath >= 0 && lastDeath < WW_DEATH_COUNT) ? lastDeath : WW_NO_DEATH;
    game->saveDirty = FALSE;
}

void ww_start(WWGame* game)
{
    u8 i;

    game->depth = 0;
    for (i = 0; i <= WW_MAX_LAYER_DEPTH; i++) game->run[i] = 0;
    game->wonEnding = WW_NO_ENDING;
    enter(game, WW_SCENE_START, NO_LEARNING);
}

void ww_choose(WWGame* game, u8 index)
{
    const WWChoice* choice;

    if (index >= game->choiceCount) return;
    choice = &game->choices[index];

    switch (choice->kind)
    {
        case WW_KIND_LAUNCH:
            if (game->depth < WW_MAX_LAYER_DEPTH)
            {
                game->depth++;
                game->run[game->depth] = 0;
            }
            break;
        case WW_KIND_EXIT:
            if (game->depth) game->depth--;
            break;
        case WW_KIND_WIN:
            remember_safe(game, choice->learnedId);
            game->endings |= (u8) (1 << choice->ending);
            game->wonEnding = (s8) choice->ending;
            game->saveDirty = TRUE;
            return;
    }
    enter(game, choice->target, choice->learnedId);
}

u8 ww_death_count(const WWGame* game)
{
    u8 count = 0;
    u8 id;

    for (id = 0; id < WW_DEATH_COUNT; id++)
        if (game->memory & DEATH_BIT(id)) count++;
    return count;
}

u8 ww_ending_count(const WWGame* game)
{
    u8 count = 0;
    u8 id;

    for (id = 0; id < WW_ENDING_COUNT; id++)
        if (game->endings & (1 << id)) count++;
    return count;
}

bool ww_has_death(const WWGame* game, u8 id)
{
    return (game->memory & DEATH_BIT(id)) != 0;
}

bool ww_has_ending(const WWGame* game, u8 id)
{
    return (game->endings & (1 << id)) != 0;
}

u8 ww_wrap(const u8* text, u16 length, u8 width, WWLine* lines, u8 maxLines)
{
    u8 count = 0;
    u16 start = 0;

    if (!width) return 0;
    while (start < length && count < maxLines)
    {
        u16 end;
        u16 lastSpace = 0xFFFF;
        while (start < length && text[start] == WW_CODE_SPACE) start++;
        if (start == length) break;
        end = start;

        while (end < length && text[end] != WW_CODE_NEWLINE && end - start < width)
        {
            if (text[end] == WW_CODE_SPACE) lastSpace = end;
            end++;
        }

        /* Слово не влезло — переносим его целиком; слишком длинное слово режем. */
        if (end < length && end - start == width && text[end] != WW_CODE_NEWLINE && text[end] != WW_CODE_SPACE &&
            lastSpace != 0xFFFF)
        {
            end = lastSpace;
        }

        lines[count].start = start;
        start = end;
        while (end > lines[count].start && text[end - 1] == WW_CODE_SPACE) end--;
        lines[count].length = (u8) (end - lines[count].start);
        count++;

        while (start < length && text[start] == WW_CODE_SPACE) start++;
        if (start < length && text[start] == WW_CODE_NEWLINE) start++;
    }

    return count;
}
