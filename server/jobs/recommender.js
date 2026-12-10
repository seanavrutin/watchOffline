const cron = require('node-cron');
const { runRecommendations, staleReason } = require('../services/recommender');

const STALE_AFTER_MS = 20 * 60 * 60 * 1000;
const BOOT_DELAY_MS = 60 * 1000;

// 06:00 UTC, an hour before the episode checker, so the two don't hit
// apibay/OpenSubtitles/Ktuvit at the same time.
cron.schedule('0 6 * * *', () => {
  runRecommendations();
});
console.log('[recommender] Scheduled daily run at 06:00');

// After a deploy or restart, build the list if there is none, it is stale, or
// it was built with different criteria. Read-only (no downloads, no email),
// so safe to run on boot.
setTimeout(async () => {
  try {
    const reason = await staleReason(STALE_AFTER_MS);
    if (reason) {
      console.log(`[recommender] List is ${reason}, running now`);
      runRecommendations();
    }
  } catch (err) {
    console.error('[recommender] Boot check failed:', err.message);
  }
}, BOOT_DELAY_MS);
