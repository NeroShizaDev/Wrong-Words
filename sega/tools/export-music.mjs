// Из исходных MP3 собираем монофонические фрагменты для ЦАП Mega Drive.
// node sega/tools/export-music.mjs [--check [sega/out/rom.bin]]
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const res = fileURLToPath(new URL('../res/', import.meta.url));
const music = fileURLToPath(new URL('../../Music/', import.meta.url));
const rate = 16000;
const block = 256; // Младший байт адреса и длины драйвер не передаёт.
const check = process.argv[2] === '--check';
const rom = check && process.argv[3] ? readFileSync(process.argv[3]) : null;
const sha = data => createHash('sha256').update(data).digest('hex');

// Имя, исходная тема, стык одинаковых фраз, длина цикла, первая сильная доля (секунды).
const tracks = [
  ['title', 'Неверные слова (Wrong Words) Boot Theme', 43.02, 11.939, 43.246],
  ['room', 'Layer Drop', 21.02, 36.923, 21.321],
  ['computer', 'Ceiling Watcher', 5.62, 20.043, 5.751],
  ['collection', 'Pinned Under Glass', 24.52, 11.299, 24.791],
  ['ending', 'Стул на закате', 82.08, 20.56, 82.306],
  ['death', 'Pew Error Snap', 0, 1.4, null],
];

function render(path, start, length, downbeat) {
  const cmd = process.env.FFMPEG || 'ffmpeg';
  const { status, error, stderr, stdout } = spawnSync(cmd, [
    '-v', 'error', '-nostdin', '-i', path, '-map', '0:a:0', '-ac', '1',
    '-ar', String(rate), '-f', 'f32le', 'pipe:1',
  ], { maxBuffer: 32 * 1024 * 1024 });
  if (error) throw error;
  if (status !== 0) throw new Error(stderr.toString());
  const source = new Float32Array(stdout.buffer, stdout.byteOffset, stdout.length / 4);
  const a = Math.round(start * rate);
  const samples = new Float32Array(length);
  samples.set(source.subarray(a, a + length));
  let offset = 0;
  if (downbeat !== null) {
    // Смешиваем хвост со вступлением до первой доли, затем поворачиваем цикл
    // к ближайшему тихому переходу через ноль. Паузы между повторами нет.
    const blend = Math.round(0.096 * rate);
    if (a + length + blend > source.length) throw new Error('Слишком короткая запись ' + path);
    for (let i = 0; i < blend; i++) {
      const t = (1 - Math.cos(Math.PI * i / blend)) / 2;
      samples[i] = samples[i] * t + source[a + length + i] * (1 - t);
    }
    const beat = Math.round((downbeat - start) * rate);
    let best = Infinity;
    for (let i = beat - 480; i < beat - 80; i++) {
      const score = Math.abs(samples[i]) + Math.abs(samples[i - 1]);
      if (score < best) { best = score; offset = i; }
    }
  } else if (source.length < length - block || source.length > length) {
    throw new Error('Изменилась длительность сигнала ' + path);
  }

  // Сводим темы к близкой громкости и мягко ограничиваем пики перед переводом в signed PCM.
  const rms = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / length);
  if (!(rms > 0.01)) throw new Error('Пустая запись ' + path);
  const gain = Math.min(1.45, 0.215 / rms);
  const data = Buffer.alloc(length);
  for (let i = 0; i < length; i++) {
    const s = samples[(i + offset) % length] * gain;
    data.writeInt8(Math.round(124 * Math.tanh(s)), i);
  }
  return data;
}

if (rom && (rom.length > 0x200000 || rom.readUInt32BE(0x1b4) !== 0x200000 ||
            rom.readUInt32BE(0x1a4) !== 0x1fffff)) {
  throw new Error('Нарушена граница между ROM и памятью сохранений');
}
const info = {};
let total = 0;
for (const [id, title, start, seconds, beat] of tracks) {
  const src = join(music, 'NeroShizaDev - ' + title + '.mp3');
  const dest = join(res, id + '.pcm');
  const size = (beat === null ? Math.ceil : Math.round)(seconds * rate / block) * block;
  const pcm = check ? readFileSync(dest) : render(src, start, size, beat);
  if (pcm.length !== size) throw new Error('Неверная длина ' + dest);
  if (rom) {
    const address = rom.indexOf(pcm);
    if (address < 0 || address % block) throw new Error('В ROM отсутствует или не выровнена тема ' + id);
  }
  if (!check) writeFileSync(dest, pcm);
  info[id] = { source: sha(readFileSync(src)), pcm: sha(pcm) };
  total += size;
}
const file = join(res, 'music.json');
if (check) {
  if (JSON.stringify(info) !== JSON.stringify(JSON.parse(readFileSync(file, 'utf8')))) {
    throw new Error('Изменились MP3 или PCM. Выполните node sega/tools/export-music.mjs');
  }
} else {
  writeFileSync(file, JSON.stringify(info, null, 2) + '\n');
}
console.log('Тем и сигналов ' + tracks.length + ', ' + total + ' байт, ' + total / rate + ' с' +
            (rom ? '. Проверено в ROM.' : '.'));
