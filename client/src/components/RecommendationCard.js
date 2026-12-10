import React, { useState } from 'react';
import {
  Card, Box, Typography, Chip, Button, IconButton, Tooltip, CircularProgress,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import CheckIcon from '@mui/icons-material/Check';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import VerifiedIcon from '@mui/icons-material/Verified';

const ACCENT = '#00897b';

function formatSize(mb) {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function resolutionLabel(res) {
  return res === 2160 ? '4K' : `${res}p`;
}

function SubChips({ subtitles }) {
  return (
    <>
      {subtitles?.he && (
        <Chip label="HE" size="small" sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700, color: '#fff', backgroundColor: ACCENT }} />
      )}
      {subtitles?.en && (
        <Chip label="EN" size="small" variant="outlined" sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700 }} />
      )}
    </>
  );
}

function RecommendationCard({ movie, canDismiss, onDownload, onDismiss }) {
  const [selected, setSelected] = useState(0);
  const [state, setState] = useState('idle'); // idle | loading | done
  const version = movie.versions[selected];

  const handleDownload = async () => {
    setState('loading');
    const ok = await onDownload(movie, version);
    setState(ok ? 'done' : 'idle');
  };

  return (
    <Card elevation={1} sx={{ display: 'flex', overflow: 'hidden', height: '100%' }}>
      {movie.posterPath ? (
        <Box
          component="img"
          src={movie.posterPath}
          alt={movie.title}
          sx={{ width: { xs: 90, sm: 120 }, objectFit: 'cover', flexShrink: 0, alignSelf: 'stretch' }}
        />
      ) : (
        <Box sx={{ width: { xs: 90, sm: 120 }, backgroundColor: 'grey.200', flexShrink: 0 }} />
      )}

      <Box sx={{ p: 1.5, flex: 1, display: 'flex', flexDirection: 'column', gap: 0.75, minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" fontWeight={600} sx={{ lineHeight: 1.2 }}>
              {movie.title}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.25, flexWrap: 'wrap' }}>
              <Typography variant="caption" color="text.secondary">
                {movie.year} · ★ {movie.voteAverage.toFixed(1)} ({movie.voteCount.toLocaleString()})
              </Typography>
              {movie.hasHebrewSubs && (
                <Chip label="Hebrew subs" size="small" sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700, color: '#fff', backgroundColor: ACCENT }} />
              )}
            </Box>
          </Box>
          {canDismiss && (
            <Tooltip title="Not interested">
              <IconButton
                size="small"
                onClick={() => onDismiss(movie)}
                sx={{ mt: -0.5, mr: -0.5, color: 'text.secondary', '&:hover': { color: 'error.main' } }}
              >
                <VisibilityOffIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Box>

        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', fontSize: '0.8rem' }}
        >
          {movie.overview}
        </Typography>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mt: 'auto' }}>
          {movie.versions.map((v, idx) => (
            <Tooltip key={v.infoHash} title={v.name} placement="top" enterDelay={600}>
              <Box
                onClick={() => state === 'idle' && setSelected(idx)}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                  px: 1,
                  py: 0.5,
                  borderRadius: 1,
                  cursor: state === 'idle' ? 'pointer' : 'default',
                  border: '1px solid',
                  borderColor: idx === selected ? ACCENT : 'divider',
                  backgroundColor: idx === selected ? 'rgba(0, 137, 123, 0.08)' : 'transparent',
                }}
              >
                <Typography variant="caption" fontWeight={700} sx={{ minWidth: 34 }}>
                  {resolutionLabel(v.resolution)}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap sx={{ flex: 1, minWidth: 0 }}>
                  {v.source} · {formatSize(v.sizeMB)} · {v.seeders} seeders
                </Typography>
                <SubChips subtitles={v.subtitles} />
                <Tooltip title={`Uploader: ${v.uploaderStatus}`}>
                  <VerifiedIcon sx={{ fontSize: 14, color: v.uploaderStatus === 'vip' ? '#43a047' : '#7e57c2' }} />
                </Tooltip>
              </Box>
            </Tooltip>
          ))}
        </Box>

        <Button
          variant="contained"
          size="small"
          onClick={handleDownload}
          disabled={state !== 'idle'}
          startIcon={state === 'loading' ? <CircularProgress size={14} color="inherit" /> : state === 'done' ? <CheckIcon /> : <DownloadIcon />}
          sx={{ alignSelf: 'flex-start', backgroundColor: ACCENT, '&:hover': { backgroundColor: '#00796b' } }}
        >
          {state === 'done' ? 'Sent to qBittorrent' : state === 'loading' ? 'Adding…' : 'Download'}
        </Button>
      </Box>
    </Card>
  );
}

export default RecommendationCard;
