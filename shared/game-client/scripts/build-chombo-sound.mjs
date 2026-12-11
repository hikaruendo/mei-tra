import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

// 録音ドラムの完成音源から、Web・mobileで共用するMP3を出力する。
const timing = JSON.parse(await readFile(new URL('../chombo-cue.json', import.meta.url), 'utf8'));
const source = fileURLToPath(new URL('../assets/sounds/chombo-jazz-swing/master.wav', import.meta.url));
const output = fileURLToPath(new URL('../../../mei-tra-frontend/public/sounds/chombo-reveal.mp3', import.meta.url));
const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', source], { encoding: 'utf8' });
if (probe.status !== 0) throw new Error(probe.error?.message || probe.stderr || 'ffprobe failed');
const durationMs = Number(probe.stdout.trim()) * 1000;
if (!Number.isFinite(durationMs) || Math.abs(durationMs - timing.fillMs - timing.tailMs) > 1) {
  throw new Error('完成音源の長さとchombo-cue.jsonの演奏・余韻時間が一致しません。');
}
const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', source, '-codec:a', 'libmp3lame', '-b:a', '192k', '-map_metadata', '-1', output]);
if (result.status !== 0) throw new Error(result.error?.message || result.stderr?.toString() || 'ffmpeg failed');
console.log('ジャズ・スイングのチョンボ判定音を出力しました。');
