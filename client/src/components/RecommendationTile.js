import React from 'react';
import { Card, CardActionArea, Box, Typography, Chip } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';

const ACCENT = '#00897b';

const overlayChip = {
  height: 22,
  fontSize: '0.7rem',
  fontWeight: 700,
  color: '#fff',
  backdropFilter: 'blur(4px)',
};

function RecommendationTile({ movie, downloaded, onClick }) {
  return (
    <Card
      elevation={2}
      sx={{
        overflow: 'hidden',
        transition: 'transform 0.15s, box-shadow 0.15s',
        '&:hover': { transform: 'translateY(-3px)', boxShadow: 6 },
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
          {downloaded && (
            <Chip
              icon={<CheckIcon sx={{ color: '#fff !important', fontSize: 14 }} />}
              label="Sent"
              size="small"
              sx={{ ...overlayChip, position: 'absolute', bottom: 8, left: 8, backgroundColor: 'rgba(0,137,123,0.9)' }}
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
