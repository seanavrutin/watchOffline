import React from 'react';
import {
  Card, CardActionArea, Box, Typography, Chip, IconButton,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import SdStorageIcon from '@mui/icons-material/SdStorage';
import DownloadingIcon from '@mui/icons-material/Downloading';

const statusColors = {
  'Returning Series': '#00897b',
  'Ended': '#757575',
  'Canceled': '#d32f2f',
  'In Production': '#f57c00',
};

function seasonList(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  return `${sorted.length > 1 ? 'Seasons' : 'Season'} ${sorted.join(', ')}`;
}

// What qBittorrent has for this show. `library` is undefined while unknown,
// null when nothing of the show is there.
function LibraryLine({ library }) {
  if (library === undefined) return null;
  if (library === null) {
    return (
      <Typography variant="caption" color="text.disabled" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <SdStorageIcon sx={{ fontSize: 14 }} /> Nothing downloaded
      </Typography>
    );
  }

  const parts = [];
  if (library.packs.size > 0) parts.push(seasonList(library.packs));
  if (library.episodes.size > 0) parts.push(`${library.episodes.size} episode${library.episodes.size > 1 ? 's' : ''}`);
  // A whole-season latest is already named in the season list.
  if (library.latest && !library.latest.startsWith('Season')) parts.push(`latest ${library.latest}`);
  const dl = library.downloading;
  const avg = dl.length ? dl.reduce((s, d) => s + d.progress, 0) / dl.length : 0;

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      {(library.packs.size > 0 || library.episodes.size > 0) && (
        <Typography variant="caption" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: '#2e7d32', fontWeight: 500 }}>
          <SdStorageIcon sx={{ fontSize: 14 }} /> {parts.join(' · ')}
        </Typography>
      )}
      {dl.length > 0 && (
        <Chip
          icon={<DownloadingIcon sx={{ fontSize: '14px !important', color: '#1e88e5 !important' }} />}
          label={dl.length === 1
            ? `${dl[0].label} ${Math.floor(dl[0].progress * 100)}%`
            : `${dl.length} downloading · ${Math.floor(avg * 100)}%`}
          size="small"
          sx={{ height: 20, fontSize: '0.65rem', fontWeight: 600, color: '#1e88e5', backgroundColor: 'rgba(30,136,229,0.1)' }}
        />
      )}
    </Box>
  );
}

function ShowCard({ show, library, onClick, onDelete, canDelete }) {
  return (
    <Card
      elevation={1}
      sx={{
        display: 'flex',
        overflow: 'hidden',
        transition: 'box-shadow 0.2s',
        '&:hover': { boxShadow: 4 },
      }}
    >
      <CardActionArea onClick={onClick} sx={{ display: 'flex', alignItems: 'stretch' }}>
        {show.posterPath ? (
          <Box
            component="img"
            src={show.posterPath}
            alt={show.title}
            sx={{
              width: 60,
              minHeight: 90,
              objectFit: 'cover',
              flexShrink: 0,
            }}
          />
        ) : (
          <Box
            sx={{
              width: 60,
              minHeight: 90,
              backgroundColor: 'grey.200',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6rem' }}>No img</Typography>
          </Box>
        )}

        <Box sx={{ p: 1.5, flex: 1, display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0 }}>
          <Typography variant="subtitle1" fontWeight={600} noWrap>
            {show.title}
          </Typography>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
            {show.genres?.slice(0, 2).map((genre) => (
              <Chip
                key={genre}
                label={genre}
                size="small"
                variant="outlined"
                sx={{ fontSize: '0.65rem', height: 20 }}
              />
            ))}
            <Chip
              label={show.status}
              size="small"
              sx={{
                ml: 'auto',
                fontSize: '0.6rem',
                height: 20,
                fontWeight: 600,
                color: '#fff',
                backgroundColor: statusColors[show.status] || '#9e9e9e',
              }}
            />
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 'auto' }}>
            <Typography variant="caption" color="text.secondary">
              {show.numberOfSeasons}S · {show.firstAirDate?.split('-')[0]}
            </Typography>
            {show.voteAverage > 0 && (
              <Typography variant="caption" color="text.secondary">
                ★ {show.voteAverage.toFixed(1)}
              </Typography>
            )}
          </Box>
          <LibraryLine library={library} />
        </Box>
      </CardActionArea>

      {canDelete && (
        <Box sx={{ display: 'flex', alignItems: 'flex-start', p: 0.5 }}>
          <IconButton
            size="small"
            onClick={(e) => { e.stopPropagation(); onDelete(show); }}
            sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
          >
            <DeleteIcon fontSize="small" />
          </IconButton>
        </Box>
      )}
    </Card>
  );
}

export default ShowCard;
