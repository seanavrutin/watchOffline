import React, { useState, useEffect } from 'react';
import {
  Dialog, Box, Typography, Chip, Button, IconButton, Tooltip, CircularProgress, useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import CheckIcon from '@mui/icons-material/Check';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import VerifiedIcon from '@mui/icons-material/Verified';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';

const ACCENT = '#00897b';

function formatSize(mb) {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function formatDate(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function largePoster(url) {
  return url ? url.replace('/w342/', '/w780/') : null;
}

const subChip = { height: 20, fontSize: '0.65rem', fontWeight: 700 };

function VersionRow({ version, selected, disabled, onSelect }) {
  const v = version;
  return (
    <Box
      onClick={() => !disabled && onSelect()}
      sx={{
        px: 1.5,
        py: 1,
        borderRadius: 1.5,
        cursor: disabled ? 'default' : 'pointer',
        border: '1.5px solid',
        borderColor: selected ? ACCENT : 'divider',
        backgroundColor: selected ? 'rgba(0, 137, 123, 0.08)' : 'transparent',
        transition: 'border-color 0.15s',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="body2" fontWeight={700} sx={{ minWidth: 44 }}>
          {v.resolution === 2160 ? '4K' : `${v.resolution}p`}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1, minWidth: 0 }}>
          {v.source} · {formatSize(v.sizeMB)} · {v.seeders} seeders · {v.leechers} leechers
        </Typography>
        {v.subtitles?.he && <Chip label="HE" size="small" sx={{ ...subChip, color: '#fff', backgroundColor: ACCENT }} />}
        {v.subtitles?.en && <Chip label="EN" size="small" variant="outlined" sx={subChip} />}
      </Box>
      <Typography
        variant="caption"
        color="text.secondary"
        title={v.name}
        sx={{ display: 'block', mt: 0.5, fontFamily: 'monospace', fontSize: '0.7rem', wordBreak: 'break-all' }}
      >
        {v.name}
      </Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.25 }}>
        <VerifiedIcon sx={{ fontSize: 13, color: v.uploaderStatus === 'vip' ? '#43a047' : '#7e57c2' }} />
        <Typography variant="caption" color="text.secondary">
          {v.uploaderStatus === 'vip' ? 'VIP' : 'Trusted'} uploader
          {v.added && ` · uploaded ${formatDate(v.added)}`}
        </Typography>
      </Box>
    </Box>
  );
}

function RecommendationDialog({ movie, open, libraryStatus, canDismiss, onClose, onDownload, onDismiss }) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const [selected, setSelected] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setSelected(0);
    setLoading(false);
  }, [movie?.tmdbId]);

  if (!movie) return null;
  const poster = largePoster(movie.posterPath);
  const inLibrary = !!libraryStatus;
  const busy = loading || inLibrary;
  let downloadLabel = 'Download';
  if (loading) downloadLabel = 'Adding…';
  else if (libraryStatus?.status === 'downloaded') downloadLabel = 'In your library';
  else if (libraryStatus) downloadLabel = `Downloading · ${Math.floor(libraryStatus.progress * 100)}%`;

  const handleDownload = async () => {
    setLoading(true);
    await onDownload(movie, movie.versions[selected]);
    setLoading(false);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={fullScreen}
      maxWidth="md"
      fullWidth
      PaperProps={{ sx: { overflow: 'hidden', borderRadius: fullScreen ? 0 : 3 } }}
    >
      <IconButton
        onClick={onClose}
        sx={{ position: 'absolute', top: 8, right: 8, zIndex: 2, color: '#fff', backgroundColor: 'rgba(0,0,0,0.45)', '&:hover': { backgroundColor: 'rgba(0,0,0,0.65)' } }}
      >
        <CloseIcon />
      </IconButton>

      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, maxHeight: fullScreen ? '100%' : '90vh', overflowY: { xs: 'auto', sm: 'hidden' } }}>
        {/* Whole poster, uncropped, over a blurred copy of itself */}
        <Box
          sx={{
            position: 'relative',
            flexShrink: 0,
            width: { xs: '100%', sm: 340 },
            minHeight: { xs: 300, sm: 'auto' },
            backgroundColor: '#111',
            overflow: 'hidden',
          }}
        >
          {poster && (
            <>
              <Box
                sx={{
                  position: 'absolute', inset: -20,
                  backgroundImage: `url(${poster})`, backgroundSize: 'cover', backgroundPosition: 'center',
                  filter: 'blur(18px) brightness(0.55)',
                }}
              />
              <Box
                component="img"
                src={poster}
                alt={movie.title}
                sx={{
                  position: 'relative', display: 'block', width: '100%', height: '100%',
                  maxHeight: { xs: '45vh', sm: 'none' }, objectFit: 'contain',
                }}
              />
            </>
          )}
        </Box>

        <Box sx={{ p: { xs: 2, sm: 3 }, pb: { xs: 0, sm: 3 }, flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1.5, overflowY: { sm: 'auto' } }}>
          <Box sx={{ pr: { sm: 5 } }}>
            <Typography variant="h5" fontWeight={700} sx={{ lineHeight: 1.2 }}>
              {movie.title}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.75, flexWrap: 'wrap' }}>
              <Typography variant="body2" fontWeight={700}>★ {movie.voteAverage.toFixed(1)}</Typography>
              <Typography variant="body2" color="text.secondary">
                {movie.voteCount.toLocaleString()} votes · Released {formatDate(movie.releaseDate) || movie.year}
              </Typography>
              {movie.hasHebrewSubs && (
                <Chip label="Hebrew subs" size="small" sx={{ ...subChip, color: '#fff', backgroundColor: ACCENT }} />
              )}
            </Box>
          </Box>

          {movie.overview && (
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
              {movie.overview}
            </Typography>
          )}

          <Box>
            <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700, letterSpacing: 1 }}>
              Versions
            </Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 0.5 }}>
              {movie.versions.map((v, idx) => (
                <VersionRow
                  key={v.infoHash}
                  version={v}
                  selected={idx === selected}
                  disabled={busy}
                  onSelect={() => setSelected(idx)}
                />
              ))}
            </Box>
          </Box>

          {/* On phones the actions stay pinned to the bottom while the details scroll. */}
          <Box
            sx={{
              display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 'auto', pt: 1,
              position: { xs: 'sticky', sm: 'static' },
              bottom: 0,
              mx: { xs: -2, sm: 0 },
              px: { xs: 2, sm: 0 },
              pb: { xs: 2, sm: 0 },
              backgroundColor: 'background.paper',
              borderTop: { xs: '1px solid', sm: 'none' },
              borderColor: 'divider',
            }}
          >
            <Button
              variant="contained"
              onClick={handleDownload}
              disabled={busy}
              startIcon={loading ? <CircularProgress size={16} color="inherit" /> : inLibrary ? <CheckIcon /> : <DownloadIcon />}
              sx={{ backgroundColor: ACCENT, '&:hover': { backgroundColor: '#00796b' } }}
            >
              {downloadLabel}
            </Button>
            {movie.imdbId && (
              <Button
                variant="contained"
                href={`https://www.imdb.com/title/${movie.imdbId}/`}
                target="_blank"
                rel="noopener noreferrer"
                endIcon={<OpenInNewIcon sx={{ fontSize: '16px !important' }} />}
                sx={{
                  backgroundColor: '#f5c518', color: '#000', fontWeight: 800, textTransform: 'none',
                  '&:hover': { backgroundColor: '#e2b616' },
                }}
              >
                IMDb
              </Button>
            )}
            {canDismiss && (
              <Tooltip title="Hide this movie from recommendations for good">
                <Button
                  onClick={() => onDismiss(movie)}
                  startIcon={<VisibilityOffIcon />}
                  sx={{ ml: { sm: 'auto' }, color: 'text.secondary', '&:hover': { color: 'error.main' } }}
                >
                  Not interested
                </Button>
              </Tooltip>
            )}
          </Box>
        </Box>
      </Box>
    </Dialog>
  );
}

export default RecommendationDialog;
