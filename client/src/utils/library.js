// Links qBittorrent torrents to what the app knows about: saved shows (by
// title + SxxEyy / season pack) and recommended movies (by info hash, or by
// title + year). Everything is derived from torrent names, the same way the
// server's /shows/:id/status does it, so no extra API is needed.

const pad = (n) => String(n).padStart(2, '0');
export const episodeKey = (season, episode) => `S${pad(season)}E${pad(episode)}`;

// Lowercase words, accents stripped ("Shōgun" -> ["shogun"]).
export function words(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

// Index where `needle` appears as a contiguous run inside `hay`, or -1.
function indexOfRun(hay, needle) {
  if (needle.length === 0) return -1;
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (hay[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

const EPISODE_RE = /^s(\d{1,2})e(\d{1,3})/;
const SEASON_RE = /^s(\d{1,2})$/;
const YEAR_RE = /^(19|20)\d{2}$/;
const RESOLUTION_RE = /^(2160p|4k|uhd|1080p|720p|480p)$/;
const TAG_RE = /^(complete|web|webrip|web-dl|webdl|bluray|blu-ray|brrip|bdrip|hdtv|hdrip|dvdrip|remux|x264|x265|h264|h265|hevc|10bit|proper|repack|multi|internal|extended|unrated|imax)$/;

// Season / episode markers in a word list. `at` is where the marker starts.
function parseEpisodeMarker(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const ep = tokens[i].match(EPISODE_RE);
    if (ep) return { at: i, season: +ep[1], episode: +ep[2] };
    const s = tokens[i].match(SEASON_RE);
    if (s) return { at: i, season: +s[1], episode: null };
    if (tokens[i] === 'season' && /^\d{1,2}$/.test(tokens[i + 1] || '')) {
      return { at: i, season: +tokens[i + 1], episode: null };
    }
  }
  return null;
}

function resolutionLabel(name) {
  if (/\b(2160p|4k|uhd)\b/i.test(name)) return '4K';
  const m = name.match(/\b(1080|720|480)p\b/i);
  return m ? `${m[1]}p` : null;
}

// Best-effort human title from a release name:
// "Dune.Part.Two.2024.1080p.WEB-DL" -> { title: "Dune Part Two", year: "2024", ... }
export function parseRelease(name) {
  const cleaned = String(name || '')
    .replace(/^\s*\[[^\]]*\]\s*/, '')             // leading [group]
    .replace(/^\s*www\.\S+\s*-\s*/i, '');         // leading "www.site.org - "
  const raw = cleaned.split(/[\s._]+/).filter(Boolean);
  const bare = raw.map(t => t.replace(/^[([]+|[)\]]+$/g, '').toLowerCase());

  let cut = raw.length;
  let year = null;
  for (let i = 0; i < bare.length; i++) {
    const t = bare[i];
    if (YEAR_RE.test(t) && i > 0) { year = t; cut = i; break; }
    if (EPISODE_RE.test(t) || SEASON_RE.test(t) || RESOLUTION_RE.test(t) || TAG_RE.test(t)
      || (t === 'season' && i > 0)) { cut = i; break; }
  }
  const marker = parseEpisodeMarker(words(cleaned));
  const title = raw.slice(0, cut).join(' ').replace(/[\s\-–:]+$/, '').trim();

  return {
    title: title || name,
    year,
    season: marker?.season ?? null,
    episode: marker?.episode ?? null,
    resolution: resolutionLabel(name),
  };
}

// Saved show this torrent belongs to, with the season/episode it covers.
// The longest matching title wins ("The Office" over "Office").
function matchShow(nameTokens, shows) {
  const marker = parseEpisodeMarker(nameTokens);
  if (!marker) return null;
  const prefix = nameTokens.slice(0, marker.at);
  let best = null;
  for (const show of shows) {
    const titleWords = words(show.title);
    if (indexOfRun(prefix, titleWords) === -1) continue;
    if (!best || titleWords.length > best.len) {
      best = { len: titleWords.length, show, season: marker.season, episode: marker.episode };
    }
  }
  return best && { kind: 'show', show: best.show, season: best.season, episode: best.episode };
}

function matchMovie(torrent, nameTokens, movies) {
  const hash = String(torrent.hash || '').toLowerCase();
  let best = null;
  for (const movie of movies) {
    if ((movie.versions || []).some(v => String(v.infoHash).toLowerCase() === hash)) {
      return { kind: 'movie', movie };
    }
    const titleWords = words(movie.title);
    const at = indexOfRun(nameTokens, titleWords);
    if (at === -1) continue;
    // The year has to follow the title, so a remake or same-named film doesn't count.
    if (movie.year && !nameTokens.slice(at + titleWords.length).includes(String(movie.year))) continue;
    if (!best || titleWords.length > best.len) best = { len: titleWords.length, movie };
  }
  return best && { kind: 'movie', movie: best.movie };
}

// Map of torrent hash -> { kind: 'show', show, season, episode } | { kind: 'movie', movie }.
export function matchTorrents(torrents, shows = [], movies = []) {
  const result = new Map();
  for (const t of torrents) {
    const tokens = words(t.name);
    const match = matchShow(tokens, shows) || matchMovie(t, tokens, movies);
    if (match) result.set(t.hash, match);
  }
  return result;
}

export const isComplete = (t) => t.progress >= 1;

// Per saved show: what is in qBittorrent.
// { episodes: Set of "SxxEyy" done, packs: Set of season numbers done,
//   downloading: [{ label, progress }], latest: "S02E06" | "Season 2" | null, torrentCount }
export function summarizeShows(torrents, shows) {
  const byShow = new Map();
  const matches = matchTorrents(torrents, shows, []);
  for (const t of torrents) {
    const m = matches.get(t.hash);
    if (!m || m.kind !== 'show') continue;
    const id = String(m.show.tmdbId);
    if (!byShow.has(id)) {
      byShow.set(id, { episodes: new Set(), packs: new Set(), downloading: [], latestRank: -1, latest: null, torrentCount: 0 });
    }
    const s = byShow.get(id);
    s.torrentCount++;
    const label = m.episode != null ? episodeKey(m.season, m.episode) : `Season ${m.season}`;
    // A whole season ranks after every single episode of that season.
    const rank = m.season * 1000 + (m.episode ?? 999);
    if (rank > s.latestRank) { s.latestRank = rank; s.latest = label; }
    if (isComplete(t)) {
      if (m.episode != null) s.episodes.add(label);
      else s.packs.add(m.season);
    } else {
      s.downloading.push({ label, progress: t.progress });
    }
  }
  return byShow;
}

// A recommended movie's state in qBittorrent, or null if it isn't there.
// { status: 'downloaded' | 'downloading', progress: 0..1 }
export function movieLibraryStatus(movie, torrents) {
  const matches = matchTorrents(torrents, [], [movie]);
  let best = null;
  for (const t of torrents) {
    if (!matches.has(t.hash)) continue;
    if (!best || t.progress > best.progress) best = t;
  }
  if (!best) return null;
  return { status: isComplete(best) ? 'downloaded' : 'downloading', progress: best.progress };
}
