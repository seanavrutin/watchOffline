import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Button, CircularProgress, Snackbar, Alert,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import RecommendationTile from '../components/RecommendationTile';
import RecommendationDialog from '../components/RecommendationDialog';
import {
  getRecommendations, refreshRecommendations, dismissRecommendation, saveTorrentToDropzone,
} from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import useTorrents from '../hooks/useTorrents';
import { movieLibraryStatus } from '../utils/library';

const POLL_MS = 10000;

function formatGeneratedAt(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function Recommendations() {
  const { isPermitted } = useAuth();
  const [data, setData] = useState({ movies: [], generatedAt: null, running: false });
  const [loading, setLoading] = useState(true);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [openId, setOpenId] = useState(null);
  // Sent from this page but not yet seen in qBittorrent's list.
  const [sent, setSent] = useState(() => new Set());
  const { torrents, refresh: refreshTorrents } = useTorrents(15000);

  const notify = (message, severity = 'success') => setSnackbar({ open: true, message, severity });

  const fetchData = useCallback(async () => {
    try {
      const result = await getRecommendations();
      setData(result);
      return result;
    } catch (err) {
      console.error('Failed to fetch recommendations:', err);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // While a run is in progress on the server, poll until it finishes.
  useEffect(() => {
    if (!data.running) return undefined;
    const id = setInterval(fetchData, POLL_MS);
    return () => clearInterval(id);
  }, [data.running, fetchData]);

  const handleRefresh = async () => {
    try {
      await refreshRecommendations();
      notify('Refreshing recommendations — this takes a few minutes', 'info');
    } catch (err) {
      if (err.response?.status !== 409) {
        notify(err.response?.data?.error || 'Failed to start refresh', 'error');
        return;
      }
    }
    setData(prev => ({ ...prev, running: true }));
  };

  const handleDownload = async (movie, version) => {
    try {
      const result = await saveTorrentToDropzone(version.magnetLink, version.infoHash, version.name, version.subtitles, false);
      const subCount = result.subtitlesSaved?.length || 0;
      notify(subCount > 0
        ? `Added ${movie.title} + saved ${subCount} subtitle${subCount > 1 ? 's' : ''}`
        : `Added ${movie.title} to qBittorrent`);
      setSent(prev => new Set(prev).add(movie.tmdbId));
      refreshTorrents();
      return true;
    } catch (err) {
      notify(`Failed to add ${movie.title}`, 'error');
      return false;
    }
  };

  const handleDismiss = async (movie) => {
    try {
      await dismissRecommendation(movie.tmdbId, movie.title);
      setOpenId(null);
      setData(prev => ({ ...prev, movies: prev.movies.filter(m => m.tmdbId !== movie.tmdbId) }));
      notify(`"${movie.title}" hidden`, 'info');
    } catch (err) {
      notify(err.response?.data?.error || 'Failed to hide movie', 'error');
    }
  };

  // Each movie's state in qBittorrent; the ones already there go to their own section.
  const statusById = useMemo(() => {
    const map = new Map();
    for (const m of data.movies) {
      const st = movieLibraryStatus(m, torrents) || (sent.has(m.tmdbId) ? { status: 'downloading', progress: 0 } : null);
      if (st) map.set(m.tmdbId, st);
    }
    return map;
  }, [data.movies, torrents, sent]);

  const toGet = data.movies.filter(m => !statusById.has(m.tmdbId));
  const owned = data.movies.filter(m => statusById.has(m.tmdbId));

  const openMovie = data.movies.find(m => m.tmdbId === openId) || null;

  const renderGrid = (movies) => (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'repeat(2, minmax(0, 1fr))',
          sm: 'repeat(auto-fill, minmax(170px, 1fr))',
        },
        gap: { xs: 1.5, sm: 2.5 },
      }}
    >
      {movies.map((movie) => (
        <RecommendationTile
          key={movie.tmdbId}
          movie={movie}
          libraryStatus={statusById.get(movie.tmdbId) || null}
          onClick={() => setOpenId(movie.tmdbId)}
        />
      ))}
    </Box>
  );

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 0.5 }}>
        <Typography variant="h5" fontWeight={600}>
          Recommended
        </Typography>
        {isPermitted && (
          <Button
            variant="outlined"
            size="small"
            onClick={handleRefresh}
            disabled={data.running}
            startIcon={data.running ? <CircularProgress size={14} /> : <RefreshIcon />}
            sx={{ color: '#00897b', borderColor: '#00897b' }}
          >
            {data.running ? 'Refreshing…' : 'Refresh'}
          </Button>
        )}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Recent, well-rated movies with a 1080p/4K torrent from a verified uploader.
        {data.generatedAt && ` Updated ${formatGeneratedAt(data.generatedAt)}.`}
      </Typography>

      {loading ? (
        <Box display="flex" justifyContent="center" mt={6}>
          <CircularProgress sx={{ color: '#00897b' }} />
        </Box>
      ) : data.movies.length === 0 ? (
        <Box textAlign="center" mt={6}>
          <Typography color="text.secondary" variant="h6">
            {data.running ? 'Building the list…' : 'No recommendations right now'}
          </Typography>
          <Typography color="text.secondary" variant="body2" sx={{ mt: 1 }}>
            {data.running
              ? 'Checking torrents and subtitles for each movie. This takes a few minutes.'
              : 'The list is rebuilt every morning.'}
          </Typography>
        </Box>
      ) : (
        <>
          {toGet.length > 0 ? renderGrid(toGet) : (
            <Typography color="text.secondary" sx={{ textAlign: 'center', my: 4 }}>
              You already have every movie on the list.
            </Typography>
          )}
          {owned.length > 0 && (
            <Box sx={{ mt: 5 }}>
              <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700, letterSpacing: 1, display: 'block', mb: 1 }}>
                Already in qBittorrent · {owned.length}
              </Typography>
              {renderGrid(owned)}
            </Box>
          )}
        </>
      )}

      <RecommendationDialog
        open={openMovie !== null}
        movie={openMovie}
        libraryStatus={openMovie ? statusById.get(openMovie.tmdbId) || null : null}
        canDismiss={isPermitted}
        onClose={() => setOpenId(null)}
        onDownload={handleDownload}
        onDismiss={handleDismiss}
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar(prev => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={snackbar.severity}
          onClose={() => setSnackbar(prev => ({ ...prev, open: false }))}
          variant="filled"
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default Recommendations;
