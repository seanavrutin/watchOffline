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

// Movies first released (anywhere, any type) in [releasedFrom, releasedTo]
// that already have a digital (4) or disc (5) release by releasedTo.
// primary_release_date is the movie's original release. release_date matches
// a release of ANY type in ANY country, so filtering on it alone also matches
// old films that got a new 4K disc or a digital release somewhere recently.
async function discoverMovies({ releasedFrom, releasedTo, minRating, minVotes, page = 1 }) {
  const res = await axios.get('https://api.themoviedb.org/3/discover/movie', {
    params: {
      api_key: TMDB_API_KEY,
      'primary_release_date.gte': releasedFrom,
      'primary_release_date.lte': releasedTo,
      'release_date.lte': releasedTo,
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
