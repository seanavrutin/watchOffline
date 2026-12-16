import React from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import VideoLibraryIcon from '@mui/icons-material/VideoLibrary';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import DownloadingIcon from '@mui/icons-material/Downloading';

const ACCENT = '#00897b';

const ITEMS = [
  { id: 'shows', label: 'Saved Shows', hint: 'Tracked series', icon: VideoLibraryIcon },
  { id: 'recommended', label: 'Recommended', hint: 'New movies to grab', icon: AutoAwesomeIcon },
  { id: 'qbittorrent', label: 'Torrents', hint: 'Downloads in qBittorrent', icon: DownloadingIcon },
];

// Shortcuts under the search box, see-through so the background shows behind them.
function QuickNav({ onNavigate }) {
  return (
    <Box
      sx={{
        width: '100%',
        maxWidth: 720,
        mt: { xs: 2, sm: 4 },
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        gap: { xs: 1.25, sm: 2 },
      }}
    >
      {ITEMS.map(({ id, label, hint, icon: Icon }) => (
        <ButtonBase
          key={id}
          onClick={() => onNavigate(id)}
          focusRipple
          sx={{
            flexDirection: 'column',
            gap: 1,
            py: { xs: 2.25, sm: 3.5 },
            px: 1,
            borderRadius: 3,
            border: '1px solid rgba(0, 137, 123, 0.25)',
            backgroundColor: 'rgba(255, 255, 255, 0.45)',
            backdropFilter: 'blur(6px)',
            color: ACCENT,
            opacity: 0.8,
            transition: 'opacity 0.2s, background-color 0.2s, transform 0.2s, box-shadow 0.2s',
            '&:hover, &.Mui-focusVisible': {
              opacity: 1,
              backgroundColor: 'rgba(255, 255, 255, 0.75)',
              transform: 'translateY(-2px)',
              boxShadow: '0 6px 18px rgba(0, 137, 123, 0.15)',
            },
          }}
        >
          <Icon sx={{ fontSize: { xs: 30, sm: 40 } }} />
          <Typography sx={{ fontWeight: 600, fontSize: { xs: '0.85rem', sm: '1rem' }, color: 'text.primary', lineHeight: 1.2 }}>
            {label}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: { xs: 'none', sm: 'block' }, lineHeight: 1.3 }}
          >
            {hint}
          </Typography>
        </ButtonBase>
      ))}
    </Box>
  );
}

export default QuickNav;
