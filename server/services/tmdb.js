const axios = require('axios');
const TMDB_API_KEY = process.env.TMDB_API_KEY;

async function getImdbIdFromTmdbId(tmdbId, mediaType = 'movie') {
  try {
    const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}/external_ids?api_key=${TMDB_API_KEY}`;
    const res = await axios.get(url);
    return res.data.imdb_id || null;
  } catch (err) {
    console.error('Failed to get IMDb ID from TMDb:', err.message);
    return null;
  }
}

async function getTvInfo(tmdbId) {
  try {
    const url = `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${TMDB_API_KEY}`;
    const res = await axios.get(url);
    return res.data || { error: 'Failed to get seasons data from TMDb' };
  } catch (err) {
    console.error('Failed to get seasons data from TMDb:', err.message);
    return undefined;
  }
}

async function getSeasonDetails(tmdbId, seasonNumber) {
  try {
    const url = `https://api.themoviedb.org/3/tv/${tmdbId}/season/${seasonNumber}?api_key=${TMDB_API_KEY}`;
    const res = await axios.get(url);
    return res.data || null;
  } catch (err) {
    console.error(`Failed to get season ${seasonNumber} details from TMDb:`, err.message);
    return null;
  }
}

// Movies released digitally (4) or on disc (5) in [fromDate, toDate] with a
// rating floor. Throws on failure so the caller can log which page broke.
async function discoverMovies({ fromDate, toDate, minRating, minVotes, page = 1 }) {
  const res = await axios.get('https://api.themoviedb.org/3/discover/movie', {
    params: {
      api_key: TMDB_API_KEY,
      'release_date.gte': fromDate,
      'release_date.lte': toDate,
      with_release_type: '4|5',
      'vote_average.gte': minRating,
      'vote_count.gte': minVotes,
      include_adult: false,
      sort_by: 'popularity.desc',
      page,
    },
  });
  return res.data;
}

module.exports = { getImdbIdFromTmdbId, getTvInfo, getSeasonDetails, discoverMovies };
