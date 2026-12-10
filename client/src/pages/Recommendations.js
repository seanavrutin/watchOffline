import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Button, CircularProgress, Snackbar, Alert,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import RecommendationCard from '../components/RecommendationCard';
import {
  getRecommendations, refreshRecommendations, dismissRecommendation, saveTorrentToDropzone,
} from '../services/api';
import { useAuth } from '../contexts/AuthContext';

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
      return true;
    } catch (err) {
      notify(`Failed to add ${movie.title}`, 'error');
      return false;
    }
  };

  const handleDismiss = async (movie) => {
    try {
      await dismissRecommendation(movie.tmdbId, movie.title);
      setData(prev => ({ ...prev, movies: prev.movies.filter(m => m.tmdbId !== movie.tmdbId) }));
      notify(`"${movie.title}" hidden`, 'info');
    } catch (err) {
      notify(err.response?.data?.error || 'Failed to hide movie', 'error');
    }
  };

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
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', xl: '1fr 1fr' }, gap: 2 }}>
          {data.movies.map((movie) => (
            <RecommendationCard
              key={movie.tmdbId}
              movie={movie}
              canDismiss={isPermitted}
              onDownload={handleDownload}
              onDismiss={handleDismiss}
            />
          ))}
        </Box>
      )}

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
