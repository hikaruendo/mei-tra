import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

// Ableton Live で書き出した完成音源から、Web・mobileで共用するMP3と、mobileだけのMP3を出力する。
// gain は、アプリの再生音量の設定で、前の効果音とほぼ同じ大きさに聞こえるようにする補正（dB）。
// チョンボの2つは同じ gain にする。違うと、判定の前の音量で結果が分かってしまう。
// カードの音は何度も鳴るので、前より少し小さくしてある（negri は card-play より少し下）。
const SOUNDS = [
  { name: 'chombo-correct', gain: 7, bitrate: '192k' },
  { name: 'chombo-incorrect', gain: 7, bitrate: '192k' },
  { name: 'victory', gain: -13.5, bitrate: '128k' },
  { name: 'defeat', gain: -7.1, bitrate: '128k' },
  { name: 'result-neutral', gain: -3.7, bitrate: '128k' },
  { name: 'cancel', gain: 4.6, bitrate: '128k' },
  { name: 'card-play', gain: 0.9, bitrate: '192k' },
  { name: 'shuffle', gain: 3.5, bitrate: '192k' },
  { name: 'card-select', gain: 3.2, bitrate: '192k' },
  { name: 'hand-reorder', gain: 1.9, bitrate: '192k' },
  { name: 'negri', gain: -0.8, bitrate: '192k' },
  // ボタンの音は mobile だけで使う。選択の取り消しより少し小さい。
  { name: 'button-forward', gain: 8, bitrate: '128k', mobile: 'buttons/forward.mp3' },
  { name: 'button-back', gain: 8, bitrate: '128k', mobile: 'buttons/back.mp3' },
];
const timing = JSON.parse(await readFile(new URL('../chombo-cue.json', import.meta.url), 'utf8'));
const run = (command, args) => {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.error?.message || result.stderr || `${command} failed`);
  return result.stdout.trim();
};

for (const { name, gain, bitrate, mobile } of SOUNDS) {
  const source = fileURLToPath(new URL(`../assets/sounds/ableton/${name}.flac`, import.meta.url));
  const output = fileURLToPath(new URL(
    mobile ? `../../../mei-tra-mobile/assets/sounds/${mobile}` : `../../../mei-tra-frontend/public/sounds/${name}.mp3`,
    import.meta.url,
  ));
  const seconds = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', source]));
  if (name.startsWith('chombo-') && !(Math.abs(seconds * 1000 - timing.fillMs - timing.tailMs) <= 1)) {
    throw new Error(`${name} の長さと chombo-cue.json の演奏・余韻時間が一致しません。`);
  }
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', source,
    '-af', `volume=${gain}dB,alimiter=limit=0.84:attack=2:release=60:level=false:latency=true`,
    '-codec:a', 'libmp3lame', '-b:a', bitrate, '-map_metadata', '-1', output,
  ]);
}
console.log(`${SOUNDS.length} 個の効果音を出力しました。`);
