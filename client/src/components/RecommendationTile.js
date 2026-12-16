import React from 'react';
import { Card, CardActionArea, Box, Typography, Chip, LinearProgress } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import DownloadingIcon from '@mui/icons-material/Downloading';

const ACCENT = '#00897b';

const overlayChip = {
  height: 22,
  fontSize: '0.7rem',
  fontWeight: 700,
  color: '#fff',
  backdropFilter: 'blur(4px)',
};

function RecommendationTile({ movie, libraryStatus, onClick }) {
  const have = libraryStatus?.status === 'downloaded';
  return (
    <Card
      elevation={2}
      sx={{
        overflow: 'hidden',
        transition: 'transform 0.15s, box-shadow 0.15s, opacity 0.15s',
        opacity: have ? 0.75 : 1,
        '&:hover': { transform: 'translateY(-3px)', boxShadow: 6, opacity: 1 },
      }}
    >
      <CardActionArea onClick={onClick} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
        <Box sx={{ position: 'relative', aspectRatio: '2 / 3', backgroundColor: 'grey.300' }}>
          {movie.posterPath && (
            <Box
              component="img"
              src={movie.posterPath}
              alt={movie.title}
              loading="lazy"
              sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          )}
          <Chip
            label={`★ ${movie.voteAverage.toFixed(1)}`}
            size="small"
            sx={{ ...overlayChip, position: 'absolute', top: 8, left: 8, backgroundColor: 'rgba(0,0,0,0.65)' }}
          />
          {movie.hasHebrewSubs && (
            <Chip
              label="HE"
              size="small"
              sx={{ ...overlayChip, position: 'absolute', top: 8, right: 8, backgroundColor: ACCENT }}
            />
          )}
          {libraryStatus && (
            <Chip
              icon={have
                ? <CheckIcon sx={{ color: '#fff !important', fontSize: 14 }} />
                : <DownloadingIcon sx={{ color: '#fff !important', fontSize: 14 }} />}
              label={have ? 'In library' : `${Math.floor(libraryStatus.progress * 100)}%`}
              size="small"
              sx={{
                ...overlayChip, position: 'absolute', bottom: 8, left: 8,
                backgroundColor: have ? 'rgba(46,125,50,0.9)' : 'rgba(30,136,229,0.9)',
              }}
            />
          )}
          {libraryStatus && !have && (
            <LinearProgress
              variant="determinate"
              value={Math.floor(libraryStatus.progress * 100)}
              sx={{
                position: 'absolute', left: 0, right: 0, bottom: 0, height: 4,
                backgroundColor: 'rgba(0,0,0,0.35)', '& .MuiLinearProgress-bar': { backgroundColor: '#42a5f5' },
              }}
            />
          )}
        </Box>
        <Box sx={{ px: 1.25, py: 1 }}>
          <Typography variant="subtitle2" fontWeight={600} noWrap title={movie.title}>
            {movie.title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {movie.year}
          </Typography>
        </Box>
      </CardActionArea>
    </Card>
  );
}

export default RecommendationTile;
