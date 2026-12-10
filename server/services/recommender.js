// Builds the "Recommended" movie list: recent, well-rated movies (TMDb) that
// already have a good torrent from a verified uploader (apibay). Hebrew subs
// are a bonus (ranked higher), not a requirement. The result is stored in
// Firestore so the page only reads it.
const { db } = require('../firebase');
const { discoverMovies, getImdbIdFromTmdbId } = require('./tmdb');
const Apibay = require('./apibay');
const OpenSubtitles = require('./openSubtitles');
const Ktuvit = require('./ktuvit');
const qbt = require('./qbittorrent');
const matchSubtitles = require('../utils/matchSubtitles');

const RESULTS_DOC = db.collection('recommendations').doc('latest');
const DISMISSED_COLLECTION = 'dismissedMovies';

// Candidate selection (TMDb)
const MAX_AGE_DAYS = 365;       // original release within this many days
const MIN_RATING = 7.0;
const MIN_VOTES = 300;
const DISCOVER_PAGES = 2;       // 20 movies per page

// Torrent quality bar (apibay)
const VERIFIED_STATUSES = new Set(['vip', 'trusted', 'helper', 'moderator', 'supermod', 'admin']);
const MIN_SEEDERS = 10;
const UHD_MIN_SEEDERS = 20;     // 4K is preferred only with at least this many
const MIN_SIZE_MB = 700;
const MAX_SIZE_MB = { 1080: 20000, 2160: 40000 };
const MAX_VERSIONS = 3;         // torrents kept per movie
const HEBREW_BONUS = 0.3;       // added to the rating when ranking movies

// Stored with the list. When it differs from the stored one, the boot check
// rebuilds the list instead of waiting for the next daily run.
const CRITERIA = `v2 age=${MAX_AGE_DAYS} rating=${MIN_RATING} votes=${MIN_VOTES}`;

const BAD_SOURCE = /\b(cam|hdcam|camrip|ts|hdts|telesync|pdvd|tc|hdtc|telecine|scr|screener|dvdscr|r5|hc|hcsub|korsub)\b/i;

let running = false;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isoDate = (d) => d.toISOString().split('T')[0];
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const words = (s) => s.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function resolutionOf(name) {
  if (/\b(2160p|4k|uhd)\b/i.test(name)) return 2160;
  if (/\b1080p\b/i.test(name)) return 1080;
  return null;
}

function sourceOf(name) {
  if (/remux/i.test(name)) return 'Remux';
  if (/blu[-. ]?ray|bdrip|brrip/i.test(name)) return 'BluRay';
  if (/web[-. ]?dl/i.test(name)) return 'WEB-DL';
  if (/webrip/i.test(name)) return 'WEBRip';
  if (/\bweb\b/i.test(name)) return 'WEB';
  return null;
}

function isSameMovie(torrent, imdbId, title, year) {
  if (torrent.imdb) return torrent.imdb === imdbId;
  // No IMDb tag on the upload: require every title word and the year in the name.
  const nameWords = new Set(words(torrent.name));
  return words(title).every(w => nameWords.has(w)) && nameWords.has(String(year));
}

function passesQualityBar(t) {
  const resolution = resolutionOf(t.name);
  const sizeMB = parseFloat(t.size) || 0;
  return VERIFIED_STATUSES.has(t.status)
    && resolution
    && sourceOf(t.name)
    && !BAD_SOURCE.test(t.name)
    && (parseInt(t.seeders, 10) || 0) >= MIN_SEEDERS
    && sizeMB >= MIN_SIZE_MB
    && sizeMB <= MAX_SIZE_MB[resolution];
}

// Higher is better, compared left to right: Hebrew sub, then 4K (if well
// seeded) over 1080p over poorly seeded 4K, then seeders.
function rankKey(t) {
  const tier = t.resolution === 2160 ? (t.seeders >= UHD_MIN_SEEDERS ? 2 : 0) : 1;
  return [t.subtitles.he ? 1 : 0, tier, t.seeders];
}

function compareTorrents(a, b) {
  const ka = rankKey(a);
  const kb = rankKey(b);
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i]) return kb[i] - ka[i];
  }
  return 0;
}

async function searchTorrents(title, year) {
  const searchTitle = title.replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const seen = new Set();
  const results = [];
  // With the year first (fewer unrelated hits); without it as a fallback.
  for (const query of [`${searchTitle} ${year}`, searchTitle]) {
    const found = await Apibay.search(query);
    for (const t of found) {
      if (t.id === '0' || seen.has(t.infoHash)) continue; // id 0 = "No results returned"
      seen.add(t.infoHash);
      results.push(t);
    }
    if (results.length > 0) break;
  }
  return results;
}

async function searchSubtitles(imdbId, title, year) {
  const subs = [];
  try {
    subs.push(...(await OpenSubtitles.search(imdbId) || []));
  } catch (err) {
    console.error(`[recommender] OpenSubtitles search failed for ${title}:`, err.message);
  }
  try {
    const ktuvitSubs = await Ktuvit.getSubtitles(imdbId, title, year, undefined, undefined, false);
    if (ktuvitSubs) subs.push(...ktuvitSubs);
  } catch (err) {
    console.error(`[recommender] Ktuvit search failed for ${title}:`, err.message);
  }
  return subs;
}

function alreadyInQbt(ownedTorrents, title, year, infoHashes = []) {
  const titleNorm = squash(title);
  const hashes = new Set(infoHashes.map(h => h.toLowerCase()));
  return ownedTorrents.some(t => {
    if (hashes.has(String(t.hash).toLowerCase())) return true;
    const nameNorm = squash(t.name);
    return titleNorm && nameNorm.includes(titleNorm) && nameNorm.includes(String(year));
  });
}

async function evaluateMovie(movie, ownedTorrents) {
  const title = movie.title;
  const year = (movie.release_date || '').split('-')[0];

  if (alreadyInQbt(ownedTorrents, title, year)) {
    console.log(`[recommender] Skip ${title} (${year}): already in qBittorrent`);
    return null;
  }

  const imdbId = await getImdbIdFromTmdbId(movie.id, 'movie');
  if (!imdbId) {
    console.log(`[recommender] Skip ${title} (${year}): no IMDb id`);
    return null;
  }

  const found = await searchTorrents(title, year);
  const good = found.filter(t => isSameMovie(t, imdbId, title, year) && passesQualityBar(t));
  if (good.length === 0) {
    console.log(`[recommender] Skip ${title} (${year}): no verified 1080p/4K torrent (${found.length} found)`);
    return null;
  }
  if (alreadyInQbt(ownedTorrents, title, year, good.map(t => t.infoHash))) {
    console.log(`[recommender] Skip ${title} (${year}): already in qBittorrent`);
    return null;
  }

  const subs = await searchSubtitles(imdbId, title, year);
  const subsByHash = new Map(matchSubtitles(good, subs).map(t => [t.infoHash, t.subtitles]));

  const versions = good
    .map(t => ({
      infoHash: t.infoHash,
      name: t.name,
      magnetLink: t.magnetLink,
      size: t.size,
      sizeMB: parseFloat(t.size) || 0,
      seeders: parseInt(t.seeders, 10) || 0,
      leechers: parseInt(t.leechers, 10) || 0,
      resolution: resolutionOf(t.name),
      source: sourceOf(t.name),
      uploaderStatus: t.status,
      added: t.added ? new Date(parseInt(t.added, 10) * 1000).toISOString() : null,
      subtitles: subsByHash.get(t.infoHash) || {},
    }))
    .sort(compareTorrents)
    .slice(0, MAX_VERSIONS);

  const hasHebrewSubs = versions.some(v => v.subtitles.he);
  console.log(`[recommender] Recommend ${title} (${year}): ${versions[0].name} (seeders: ${versions[0].seeders}, he: ${hasHebrewSubs})`);

  return {
    tmdbId: movie.id,
    imdbId,
    title,
    year,
    releaseDate: movie.release_date || null,
    overview: movie.overview || '',
    posterPath: movie.poster_path ? `https://image.tmdb.org/t/p/w342${movie.poster_path}` : null,
    voteAverage: movie.vote_average || 0,
    voteCount: movie.vote_count || 0,
    hasHebrewSubs,
    versions,
  };
}

async function getCandidates() {
  const toDate = new Date();
  const releasedFrom = isoDate(new Date(toDate.getTime() - MAX_AGE_DAYS * 24 * 60 * 60 * 1000));
  const byId = new Map();
  let tooOld = 0;
  for (let page = 1; page <= DISCOVER_PAGES; page++) {
    const data = await discoverMovies({
      releasedFrom,
      releasedTo: isoDate(toDate),
      minRating: MIN_RATING,
      minVotes: MIN_VOTES,
      page,
    });
    for (const m of data.results || []) {
      // release_date in discover results is the original release. Check it
      // here too, so an old film can't slip in if TMDb ignores the filter.
      if (!m.release_date || m.release_date < releasedFrom) {
        tooOld++;
        continue;
      }
      byId.set(m.id, m);
    }
    if (page >= (data.total_pages || 1)) break;
  }
  if (tooOld > 0) {
    console.log(`[recommender] Dropped ${tooOld} TMDb results released before ${releasedFrom}`);
  }
  return [...byId.values()];
}

async function getDismissedIds() {
  const snap = await db.collection(DISMISSED_COLLECTION).get();
  return new Set(snap.docs.map(d => d.id));
}

// Returns false if a run is already in progress.
async function runRecommendations() {
  if (running) {
    console.log('[recommender] Already running, skipping');
    return false;
  }
  running = true;
  const startedAt = Date.now();
  console.log('[recommender] Starting run...');

  try {
    const candidates = await getCandidates();
    const dismissed = await getDismissedIds();
    console.log(`[recommender] ${candidates.length} candidates from TMDb, ${dismissed.size} dismissed`);

    let ownedTorrents = [];
    try {
      const cookie = await qbt.login();
      ownedTorrents = await qbt.getTorrents(cookie);
    } catch (err) {
      console.error('[recommender] qBittorrent unavailable, not filtering owned movies:', err.message);
    }

    const movies = [];
    for (const movie of candidates) {
      if (dismissed.has(String(movie.id))) continue;
      try {
        const rec = await evaluateMovie(movie, ownedTorrents);
        if (rec) movies.push(rec);
      } catch (err) {
        console.error(`[recommender] Failed on ${movie.title}:`, err.message);
      }
      await sleep(1000);
    }

    const score = (m) => m.voteAverage + (m.hasHebrewSubs ? HEBREW_BONUS : 0);
    movies.sort((a, b) => score(b) - score(a));

    // JSON round-trip drops undefined fields, which Firestore rejects.
    await RESULTS_DOC.set(JSON.parse(JSON.stringify({
      generatedAt: new Date().toISOString(),
      criteria: CRITERIA,
      candidates: candidates.length,
      movies,
    })));

    const secs = Math.round((Date.now() - startedAt) / 1000);
    console.log(`[recommender] Finished. ${movies.length} of ${candidates.length} candidates recommended (${secs}s)`);
  } catch (err) {
    console.error('[recommender] Run failed:', err.message);
  } finally {
    running = false;
  }
  return true;
}

async function getRecommendations() {
  const [doc, dismissed] = await Promise.all([RESULTS_DOC.get(), getDismissedIds()]);
  const data = doc.exists ? doc.data() : {};
  return {
    generatedAt: data.generatedAt || null,
    running,
    movies: (data.movies || []).filter(m => !dismissed.has(String(m.tmdbId))),
  };
}

async function dismissMovie(tmdbId, title) {
  await db.collection(DISMISSED_COLLECTION).doc(String(tmdbId)).set({
    title: title || null,
    dismissedAt: new Date().toISOString(),
  });
}

// Why the stored list needs rebuilding, or null if it is current.
async function staleReason(maxAgeMs) {
  const doc = await RESULTS_DOC.get();
  if (!doc.exists || !doc.data().generatedAt) return 'missing';
  const { generatedAt, criteria } = doc.data();
  if (criteria !== CRITERIA) return 'built with old criteria';
  if (Date.now() - new Date(generatedAt).getTime() > maxAgeMs) return 'stale';
  return null;
}

const isRunning = () => running;

module.exports = { runRecommendations, getRecommendations, dismissMovie, staleReason, isRunning };
