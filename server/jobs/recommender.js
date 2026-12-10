const cron = require('node-cron');
const { runRecommendations, getLastRunAt } = require('../services/recommender');

const STALE_AFTER_MS = 20 * 60 * 60 * 1000;
const BOOT_DELAY_MS = 60 * 1000;

// 06:00 UTC, an hour before the episode checker, so the two don't hit
// apibay/OpenSubtitles/Ktuvit at the same time.
cron.schedule('0 6 * * *', () => {
  runRecommendations();
});
console.log('[recommender] Scheduled daily run at 06:00');

// After a deploy or restart, build the list if there is none or it is stale.
// Read-only (no downloads, no email), so safe to run on boot.
setTimeout(async () => {
  try {
    const lastRunAt = await getLastRunAt();
    if (!lastRunAt || Date.now() - new Date(lastRunAt).getTime() > STALE_AFTER_MS) {
      console.log(`[recommender] List is ${lastRunAt ? 'stale' : 'missing'}, running now`);
      runRecommendations();
    }
  } catch (err) {
    console.error('[recommender] Boot check failed:', err.message);
  }
}, BOOT_DELAY_MS);
