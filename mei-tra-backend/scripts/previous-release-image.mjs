import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUCCESS_STATUSES = new Set(['complete', 'completed', 'succeeded', 'success']);

function normalizeRelease(release) {
  return {
    version: Number(release.Version ?? release.version),
    status: String(release.Status ?? release.status ?? '').toLowerCase(),
    image: release.ImageRef ?? release.imageRef ?? release.image_ref ?? '',
  };
}

// Picks the image to roll back to from `flyctl releases --image --json`:
// the newest successful release whose image differs from the current one.
// Releases that only change secrets or config reuse the current image, so
// they are passed over.
export function choosePreviousImage(releases) {
  const list = Array.isArray(releases) ? releases : releases?.releases;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('flyctl returned no releases');
  }

  const normalized = list.map(normalizeRelease);
  const successful = normalized
    .filter((release) => SUCCESS_STATUSES.has(release.status) && release.image)
    .sort((a, b) => b.version - a.version);

  if (successful.length === 0) {
    const statuses = [...new Set(normalized.map((release) => release.status))];
    throw new Error(
      `No successful release with an image. Statuses seen: ${statuses.join(', ') || '(none)'}. Pass the image input instead.`,
    );
  }

  const current = successful[0].image;
  const previous = successful.find((release) => release.image !== current);
  if (!previous) {
    throw new Error(`Every successful release uses the current image ${current}. Pass the image input instead.`);
  }

  return previous.image;
}

async function main() {
  const path = process.argv[2];
  if (!path) {
    throw new Error('Usage: node previous-release-image.mjs <releases.json>');
  }

  const releases = JSON.parse(await readFile(path, 'utf8'));
  console.log(choosePreviousImage(releases));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
