// main/cover-search.js
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { net } = require('electron');

const SEARCH_URL = 'https://api.deezer.com/search';
const IMAGE_URL = 'https://cdn-images.dzcdn.net/images/cover';

/** Deezer erlaubt 50 Anfragen in 5 Sekunden, mit diesem Abstand bleibt die App darunter. */
const SEARCH_INTERVAL_MS = 120;

/** Wartezeit, falls das Limit doch erreicht wird (5 Sekunden). */
const QUOTA_PAUSE_MS = 5 * 1000;
const QUOTA_ERROR_CODE = 4;

/** Zeitlimit für eine einzelne Anfrage (15 Sekunden). */
const REQUEST_TIMEOUT_MS = 15 * 1000;

const RESULT_LIMIT = 25;

/** Kantenlängen in Pixeln, wie rekordbox sie ablegt */
const IMAGE_SIZES = { large: 500, medium: 240, small: 80 };

/** So viele Tracks werden gleichzeitig heruntergeladen. */
const PARALLEL_DOWNLOADS = 4;

const COVER_ID = /^[0-9a-f]{32}$/;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let nextSearchAt = 0;

async function waitForSlot() {
  const now = Date.now();
  const slot = Math.max(now, nextSearchAt);
  nextSearchAt = slot + SEARCH_INTERVAL_MS;
  await sleep(slot - now);
}

async function request(url) {
  const response = await net.fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), credentials: 'omit' });
  if (!response.ok) throw new Error(`Deezer antwortet mit Status ${response.status}`);
  return response;
}

/**
 * @param {string} query
 * @returns {Promise<object[]>}
 */
async function search(query, canRetry = true) {
  await waitForSlot();
  const response = await request(`${SEARCH_URL}?${new URLSearchParams({ q: query, limit: String(RESULT_LIMIT) })}`);
  const { data, error } = await response.json();
  if (!error) return data ?? [];
  if (error.code !== QUOTA_ERROR_CODE || !canRetry) throw new Error(`Deezer meldet: ${error.message}`);
  await sleep(QUOTA_PAUSE_MS);
  return search(query, false);
}

/** @returns {Promise<Buffer>} */
async function loadImage(coverId, size) {
  if (!COVER_ID.test(coverId)) throw new Error('Ungültige Cover-Kennung');
  const response = await request(`${IMAGE_URL}/${coverId}/${size}x${size}-000000-80-0-0.jpg`);
  return Buffer.from(await response.arrayBuffer());
}

/** Sucht das Cover zu einem Track. Liefert null, wenn es keinen passenden Treffer gibt. */
async function findCover(sidecar, { query, title, artist }) {
  const results = await search(query);
  const { match } = await sidecar.send('match_cover', { title, artist, results });
  if (!match || !COVER_ID.test(match.cover_id)) return null;
  const preview = await loadImage(match.cover_id, IMAGE_SIZES.medium);
  return { ...match, preview: `data:image/jpeg;base64,${preview.toString('base64')}` };
}

async function downloadImages(directory, index, coverId) {
  const images = {};
  for (const [name, size] of Object.entries(IMAGE_SIZES)) {
    images[name] = path.join(directory, `${index}-${name}.jpg`);
    await fs.writeFile(images[name], await loadImage(coverId, size));
  }
  return images;
}

/** Lädt die gewählten Cover und lässt sie vom Backend eintragen. */
async function addCovers(sidecar, covers, timeoutMs) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'covers-'));
  try {
    const ready = [];
    const failed = [];
    const queue = [...covers.entries()];
    const download = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [index, { trackPath, coverId }] = next;
        try {
          ready.push({ track_path: trackPath, images: await downloadImages(directory, index, coverId) });
        } catch (err) {
          failed.push({
            track_name: path.basename(trackPath), track_path: trackPath, status: 'failed', error: err.message,
          });
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, download));
    if (ready.length === 0) return { results: failed };
    const { results } = await sidecar.send('add_covers', { covers: ready }, timeoutMs);
    return { results: [...results, ...failed] };
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}

module.exports = { findCover, addCovers };
