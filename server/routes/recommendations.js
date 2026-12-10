const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const {
  runRecommendations, getRecommendations, dismissMovie, isRunning,
} = require('../services/recommender');

router.get('/', async (req, res) => {
  try {
    res.json(await getRecommendations());
  } catch (err) {
    console.error('Failed to get recommendations:', err.message);
    res.status(500).json({ error: 'Failed to get recommendations' });
  }
});

router.post('/refresh', requireAuth, (req, res) => {
  if (isRunning()) {
    return res.status(409).json({ error: 'A run is already in progress' });
  }
  res.status(202).json({ message: 'Recommendation run started' });
  runRecommendations();
});

router.post('/:tmdbId/dismiss', requireAuth, async (req, res) => {
  try {
    await dismissMovie(req.params.tmdbId, req.body?.title);
    res.json({ success: true });
  } catch (err) {
    console.error('Failed to dismiss movie:', err.message);
    res.status(500).json({ error: 'Failed to dismiss movie' });
  }
});

module.exports = router;
