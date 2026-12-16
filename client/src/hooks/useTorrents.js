import { useState, useEffect, useCallback } from 'react';
import { getDropzoneTorrents } from '../services/api';

// qBittorrent's torrent list, refreshed every `pollMs` while the tab is visible.
export default function useTorrents(pollMs = 5000) {
  const [torrents, setTorrents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setTorrents(await getDropzoneTorrents());
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    if (!pollMs) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, pollMs);
    return () => clearInterval(id);
  }, [refresh, pollMs]);

  return { torrents, setTorrents, loading, error, refresh };
}
