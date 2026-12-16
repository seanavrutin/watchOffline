const express = require('express');
const https = require('https');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const OpenSubtitles = require('../services/openSubtitles');
const Ktuvit = require('../services/ktuvit');
const iconv = require('iconv-lite');
const qbt = require('../services/qbittorrent');
const router = express.Router();

const DROPZONE_PATH = process.env.DROPZONE_PATH || '/dropzone';

const sanitizeFilename = (name) => {
  return name.replace(/[^a-zA-Z0-9._\-\s\[\]()]/g, '').substring(0, 200);
};

// --- Subtitle fetch helpers ---

async function fetchOpenSubtitle(file_id) {
  const result = await OpenSubtitles.download(file_id);
  const { link: downloadLink } = result;

  return new Promise((resolve, reject) => {
    https.get(downloadLink, (fileRes) => {
      let data = [];
      fileRes.on('data', (chunk) => data.push(chunk));
      fileRes.on('end', () => {
        const buffer = Buffer.concat(data);
        const converted = iconv.encode(buffer.toString('utf8'), 'win1255');
        resolve(converted);
      });
    }).on('error', reject);
  });
}

async function fetchKtuvitSubtitle(filmID, ktuvit_id) {
  const response = await Ktuvit.downloadSubtitle(filmID, ktuvit_id);
  return response.data;
}

async function fetchSubtitle(sub) {
  if (sub.file_id) return fetchOpenSubtitle(sub.file_id);
  if (sub.ktuvit_id) return fetchKtuvitSubtitle(sub.filmID, sub.ktuvit_id);
  return null;
}

// --- Routes ---

router.post('/subtitle/openSubtitles', async (req, res) => {
  try {
    const { file_id, release } = req.body;
    const data = await fetchOpenSubtitle(file_id);
    const filename = sanitizeFilename(release) + '.srt';
    const filePath = path.join(DROPZONE_PATH, filename);

    fs.writeFile(filePath, data, (err) => {
      if (err) {
        console.error('Failed to write subtitle to dropzone:', err);
        return res.status(500).json({ error: 'Failed to save file' });
      }
      res.json({ success: true, filename });
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get subtitle' });
  }
});

router.post('/subtitle/ktuvit', async (req, res) => {
  try {
    const { filmID, ktuvit_id, release } = req.body;
    const data = await fetchKtuvitSubtitle(filmID, ktuvit_id);
    const filename = sanitizeFilename(release) + '.srt';
    const filePath = path.join(DROPZONE_PATH, filename);

    fs.writeFile(filePath, data, (err) => {
      if (err) {
        console.error('Failed to write subtitle to dropzone:', err);
        return res.status(500).json({ error: 'Failed to save file' });
      }
      res.json({ success: true, filename });
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get subtitle' });
  }
});

router.get('/torrents', async (req, res) => {
  try {
    const cookie = await qbt.login();
    const allTorrents = await qbt.getTorrents(cookie);
    const torrents = allTorrents.map(t => ({
      hash: t.hash,
      name: t.name,
      size: t.size,
      progress: t.progress,
      state: t.state,
      dlspeed: t.dlspeed,
      upspeed: t.upspeed,
      eta: t.eta,
      category: t.category,
      addedOn: t.added_on,              // unix seconds
      completedOn: t.completion_on > 0 ? t.completion_on : null,
      seeds: t.num_seeds,
      peers: t.num_leechs,
      ratio: t.ratio,
    }));
    res.json(torrents);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get torrents' });
  }
});

// Disk space of the media folder. statfs gives free and total; if it's not
// available (Node < 18.15) or fails, ask qBittorrent for the free space only.
router.get('/disk', async (req, res) => {
  try {
    if (typeof fs.promises.statfs === 'function') {
      try {
        const st = await fs.promises.statfs(DROPZONE_PATH);
        return res.json({ free: st.bavail * st.bsize, total: st.blocks * st.bsize });
      } catch (e) {
        console.error('statfs on dropzone failed:', e.message);
      }
    }
    const cookie = await qbt.login();
    const free = await qbt.getFreeSpace(cookie);
    if (free == null) return res.status(502).json({ error: 'Free space unknown' });
    res.json({ free, total: null });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get disk space' });
  }
});

router.delete('/torrent/:hash', async (req, res) => {
  try {
    const { hash } = req.params;
    const cookie = await qbt.login();
    await qbt.deleteTorrent(cookie, hash);
    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to delete torrent' });
  }
});

for (const action of ['pause', 'resume']) {
  router.post(`/torrent/:hash/${action}`, async (req, res) => {
    try {
      const cookie = await qbt.login();
      await qbt.setPaused(cookie, req.params.hash, action === 'pause');
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: `Failed to ${action} torrent` });
    }
  });
}

router.post('/torrent', async (req, res) => {
  try {
    const { magnetLink, infoHash, name, subtitles, isSeries } = req.body;
    if (!magnetLink) {
      return res.status(400).json({ error: 'Missing magnet link' });
    }

    const category = isSeries ? 'TV Shows' : 'Movies';
    const cookie = await qbt.login();
    await qbt.addTorrent(cookie, magnetLink, category);

    const savedSubs = [];
    const hasSubtitles = subtitles && infoHash && Object.keys(subtitles).length > 0;

    if (hasSubtitles) {
      const files = await qbt.waitForFiles(cookie, infoHash);

      if (files) {
        const videoFile = qbt.findVideoFile(files);

        if (videoFile) {
          const categoryFolder = isSeries ? 'TV Shows' : 'Movies';
          const fullVideoPath = path.join(DROPZONE_PATH, categoryFolder, videoFile.name);
          const videoDir = path.dirname(fullVideoPath);
          const videoBaseName = path.basename(videoFile.name).replace(/\.[^.]+$/, '');

          fs.mkdirSync(videoDir, { recursive: true });

          const langSuffix = { he: 'heb', en: 'eng' };

          for (const [lang, sub] of Object.entries(subtitles)) {
            try {
              const data = await fetchSubtitle(sub);
              if (data) {
                const suffix = langSuffix[lang] || lang;
                const subFilename = `${videoBaseName}.${suffix}.srt`;
                const subPath = path.join(videoDir, subFilename);
                fs.writeFileSync(subPath, data);
                savedSubs.push(subFilename);
              }
            } catch (err) {
              console.error(`Failed to save ${lang} subtitle:`, err);
            }
          }
        }
      }
    }

    const displayName = sanitizeFilename(name || 'torrent');
    res.json({
      success: true,
      filename: displayName,
      subtitlesSaved: savedSubs,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to add torrent to qBittorrent' });
  }
});

module.exports = router;
