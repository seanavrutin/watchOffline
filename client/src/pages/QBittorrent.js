import React, { useState, useEffect, useMemo } from 'react';
import {
  Box, Typography, CircularProgress, IconButton, LinearProgress, Snackbar, Alert,
  TextField, InputAdornment, Select, MenuItem, Chip, Tooltip, Collapse, Switch,
  FormControlLabel, Dialog, DialogTitle, DialogContent, DialogContentText, DialogActions, Button,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SearchIcon from '@mui/icons-material/Search';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import MovieIcon from '@mui/icons-material/Movie';
import TvIcon from '@mui/icons-material/Tv';
import InsertDriveFileIcon from '@mui/icons-material/InsertDriveFile';
import ClearIcon from '@mui/icons-material/Clear';
import StorageIcon from '@mui/icons-material/Storage';
import {
  deleteDropzoneTorrent, setDropzoneTorrentPaused, getShows, getRecommendations, getDropzoneDisk,
} from '../services/api';
import useTorrents from '../hooks/useTorrents';
import { matchTorrents, parseRelease, episodeKey, words } from '../utils/library';

const ACCENT = '#00897b';
const SORT_KEY = 'qbtSort';

function formatSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let size = bytes;
  while (size >= 1024 && i < units.length - 1) { size /= 1024; i++; }
  return `${size.toFixed(i >= 3 ? 1 : 0)} ${units[i]}`;
}

function formatEta(seconds) {
  if (!seconds || seconds <= 0 || seconds >= 8640000) return null;
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${seconds}s`;
}

function formatAgo(unixSeconds) {
  if (!unixSeconds) return null;
  const diff = Date.now() / 1000 - unixSeconds;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(unixSeconds * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateTime(unixSeconds) {
  return unixSeconds
    ? new Date(unixSeconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : '';
}

// qBittorrent 4 uses paused*, 5 uses stopped*.
const isPaused = (t) => /^(paused|stopped)/.test(t.state);

// The progress decides first: anything fully downloaded is "Completed", whatever
// qBittorrent is doing with it now (queued for a seeding slot, stalled, stopped).
function statusOf(t) {
  const s = t.state;
  if (['error', 'missingFiles'].includes(s)) return { label: s === 'error' ? 'Error' : 'Files missing', color: '#d32f2f', filter: 'error' };
  if (s === 'moving') return { label: 'Moving', color: '#757575', filter: t.progress >= 1 ? 'done' : 'active' };
  if (t.progress >= 1) {
    if (/^checking/.test(s)) return { label: 'Checking', color: '#757575', filter: 'done' };
    if (['uploading', 'forcedUP'].includes(s) && t.upspeed > 0) return { label: 'Seeding', color: '#43a047', filter: 'done' };
    return { label: 'Completed', color: '#43a047', filter: 'done' };
  }
  if (isPaused(t)) return { label: 'Paused', color: '#f57c00', filter: 'paused' };
  if (['downloading', 'forcedDL'].includes(s)) return { label: 'Downloading', color: '#1e88e5', filter: 'active' };
  if (['metaDL', 'forcedMetaDL'].includes(s)) return { label: 'Fetching metadata', color: '#1e88e5', filter: 'active' };
  if (s === 'stalledDL') return { label: 'Stalled', color: '#8d6e63', filter: 'active' };
  if (/^queued/.test(s)) return { label: 'Queued', color: '#757575', filter: 'active' };
  if (/^checking/.test(s)) return { label: 'Checking', color: '#757575', filter: 'active' };
  return { label: s, color: '#757575', filter: 'active' };
}

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Downloading' },
  { id: 'done', label: 'Completed' },
  { id: 'paused', label: 'Paused' },
  { id: 'error', label: 'Errors' },
];

const TYPE_FILTERS = [
  { id: 'all', label: 'Everything' },
  { id: 'movie', label: 'Movies', icon: <MovieIcon /> },
  { id: 'tv', label: 'TV', icon: <TvIcon /> },
  { id: 'other', label: 'Other', icon: <InsertDriveFileIcon /> },
];

const SORTS = {
  added: { label: 'Date added', value: (x) => x.t.addedOn || 0 },
  completed: { label: 'Date completed', value: (x) => x.t.completedOn || 0 },
  name: { label: 'Name', value: (x) => x.title.toLowerCase() },
  size: { label: 'Size', value: (x) => x.t.size || 0 },
  progress: { label: 'Progress', value: (x) => x.t.progress },
};

function loadSort() {
  try {
    const saved = JSON.parse(localStorage.getItem(SORT_KEY));
    if (saved && SORTS[saved.by]) return saved;
  } catch { /* ignore */ }
  return { by: 'added', desc: true, group: true };
}

// Everything the list shows about one torrent.
function describe(t, match) {
  const parsed = parseRelease(t.name);
  let kind;
  if (match?.kind === 'show') kind = 'tv';
  else if (match?.kind === 'movie') kind = 'movie';
  else if (t.category === 'TV Shows' || parsed.season != null) kind = 'tv';
  else if (t.category === 'Movies' || parsed.year) kind = 'movie';
  else kind = 'other';

  const season = match?.kind === 'show' ? match.season : parsed.season;
  const episode = match?.kind === 'show' ? match.episode : parsed.episode;
  let episodeLabel = null;
  if (season != null) episodeLabel = episode != null ? episodeKey(season, episode) : `Season ${season}`;

  const title = match?.show?.title || match?.movie?.title || (kind === 'other' ? t.name : parsed.title);
  const year = match?.movie?.year || (kind === 'movie' ? parsed.year : null);

  let groupKey = null;
  if (kind === 'tv') groupKey = match?.kind === 'show' ? `show:${match.show.tmdbId}` : `tv:${words(title).join(' ')}`;

  return {
    t,
    match,
    kind,
    title,
    year,
    episodeLabel,
    resolution: parsed.resolution,
    poster: match?.show?.posterPath || match?.movie?.posterPath || null,
    status: statusOf(t),
    groupKey,
  };
}

const cardSx = {
  border: '1px solid',
  borderColor: 'divider',
  borderRadius: 2,
  backgroundColor: 'rgba(255,255,255,0.82)',
  backdropFilter: 'blur(6px)',
  overflow: 'hidden',
};

const smallChip = { height: 20, fontSize: '0.68rem', fontWeight: 600 };

function Thumb({ item, size = 44 }) {
  const Icon = item.kind === 'tv' ? TvIcon : item.kind === 'movie' ? MovieIcon : InsertDriveFileIcon;
  return item.poster ? (
    <Box
      component="img"
      src={item.poster}
      alt=""
      loading="lazy"
      sx={{ width: size, height: size * 1.5, objectFit: 'cover', borderRadius: 1, flexShrink: 0, display: 'block' }}
    />
  ) : (
    <Box
      sx={{
        width: size, height: size * 1.5, borderRadius: 1, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        backgroundColor: 'rgba(0,137,123,0.08)', color: ACCENT,
      }}
    >
      <Icon fontSize="small" />
    </Box>
  );
}

function Meta({ children }) {
  return <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>{children}</Typography>;
}

function ProgressLine({ progress, color }) {
  return (
    <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
      <LinearProgress
        variant="determinate"
        value={Math.round(progress * 100)}
        sx={{
          flexGrow: 1, height: 6, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.08)',
          '& .MuiLinearProgress-bar': { backgroundColor: color, borderRadius: 3 },
        }}
      />
      <Typography variant="caption" sx={{ minWidth: 34, textAlign: 'right', fontWeight: 600 }}>
        {Math.floor(progress * 100)}%
      </Typography>
    </Box>
  );
}

function TorrentRow({ item, nested, busy, onDelete, onTogglePause, onOpenShow }) {
  const [expanded, setExpanded] = useState(false);
  const { t, status } = item;
  const done = t.progress >= 1;
  const eta = formatEta(t.eta);
  const showLink = item.match?.kind === 'show' && onOpenShow;

  return (
    <Box sx={nested ? { py: 1.25, px: 1.5, borderTop: '1px solid', borderColor: 'divider' } : { ...cardSx, p: 1.5 }}>
      <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
        {!nested && <Thumb item={item} />}
        <Box sx={{ flex: 1, width: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
            {!nested && (
              <Typography
                variant="body2"
                fontWeight={600}
                onClick={showLink ? () => onOpenShow(item.match.show.tmdbId) : undefined}
                sx={{
                  cursor: showLink ? 'pointer' : 'default',
                  '&:hover': showLink ? { color: ACCENT, textDecoration: 'underline' } : undefined,
                }}
              >
                {item.title}{item.year ? ` (${item.year})` : ''}
              </Typography>
            )}
            {item.episodeLabel && (
              <Chip label={item.episodeLabel} size="small" sx={{ ...smallChip, backgroundColor: 'rgba(0,137,123,0.12)', color: ACCENT }} />
            )}
            {item.resolution && <Chip label={item.resolution} size="small" variant="outlined" sx={smallChip} />}
            {item.match?.kind === 'movie' && (
              <Chip label="Recommended" size="small" variant="outlined" sx={{ ...smallChip, borderColor: ACCENT, color: ACCENT }} />
            )}
          </Box>
          {(nested || item.title !== t.name) && (
          <Typography
            variant="caption"
            color="text.secondary"
            onClick={() => setExpanded(e => !e)}
            noWrap={!expanded}
            title={expanded ? undefined : t.name}
            sx={{
              display: 'block', mt: 0.25, cursor: 'pointer', fontFamily: 'monospace',
              fontSize: '0.68rem', wordBreak: 'break-all', opacity: 0.85,
            }}
          >
            {t.name}
          </Typography>
          )}
          <Box sx={{ display: 'flex', alignItems: 'center', columnGap: 1.5, rowGap: 0.25, mt: 0.5, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <Box sx={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: status.color }} />
              <Typography variant="caption" sx={{ color: status.color, fontWeight: 600 }}>
                {status.label}{status.label === 'Completed' && t.completedOn ? ` ${formatAgo(t.completedOn)}` : ''}
              </Typography>
            </Box>
            <Meta>{formatSize(t.size)}</Meta>
            {t.dlspeed > 0 && <Meta>↓ {formatSize(t.dlspeed)}/s</Meta>}
            {t.upspeed > 0 && <Meta>↑ {formatSize(t.upspeed)}/s</Meta>}
            {!done && eta && <Meta>ETA {eta}</Meta>}
            {!done && t.seeds != null && <Meta>{t.seeds} seeds</Meta>}
            {done && t.ratio != null && <Meta>ratio {t.ratio.toFixed(2)}</Meta>}
            {t.addedOn && (
              <Tooltip title={`Added ${formatDateTime(t.addedOn)}${t.completedOn ? ` · completed ${formatDateTime(t.completedOn)}` : ''}`}>
                <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                  Added {formatAgo(t.addedOn)}
                </Typography>
              </Tooltip>
            )}
          </Box>
        </Box>
        <Box sx={{ display: 'flex', flexShrink: 0 }}>
          {!['error', 'missingFiles'].includes(t.state) && (
            <Tooltip title={isPaused(t) ? 'Resume' : 'Pause'}>
              <span>
                <IconButton size="small" disabled={busy} onClick={() => onTogglePause(item)} sx={{ color: 'text.secondary' }}>
                  {isPaused(t) ? <PlayArrowIcon fontSize="small" /> : <PauseIcon fontSize="small" />}
                </IconButton>
              </span>
            </Tooltip>
          )}
          <Tooltip title="Delete torrent and files">
            <span>
              <IconButton
                size="small"
                disabled={busy}
                onClick={() => onDelete(item)}
                sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
              >
                {busy ? <CircularProgress size={16} /> : <DeleteIcon fontSize="small" />}
              </IconButton>
            </span>
          </Tooltip>
        </Box>
      </Box>
      {!done && <ProgressLine progress={t.progress} color={status.color} />}
    </Box>
  );
}

function ShowGroup({ group, busy, onDelete, onTogglePause, onOpenShow }) {
  const [open, setOpen] = useState(false);
  const { lead, items } = group;
  const totalSize = items.reduce((sum, x) => sum + (x.t.size || 0), 0);
  const incomplete = items.filter(x => x.t.progress < 1);
  const progress = incomplete.length
    ? incomplete.reduce((s, x) => s + x.t.progress * (x.t.size || 1), 0) / incomplete.reduce((s, x) => s + (x.t.size || 1), 0)
    : 1;
  const dl = items.reduce((s, x) => s + (x.t.dlspeed || 0), 0);
  const lastAdded = Math.max(...items.map(x => x.t.addedOn || 0));
  const errors = items.filter(x => x.status.filter === 'error').length;
  const showLink = lead.match?.kind === 'show' && onOpenShow;

  return (
    <Box sx={cardSx}>
      <Box
        onClick={() => setOpen(o => !o)}
        sx={{ display: 'flex', gap: 1.5, alignItems: 'center', p: 1.5, cursor: 'pointer', '&:hover': { backgroundColor: 'rgba(0,0,0,0.02)' } }}
      >
        <Thumb item={lead} />
        <Box sx={{ flex: 1, width: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
            <Typography
              variant="body2"
              fontWeight={600}
              onClick={showLink ? (e) => { e.stopPropagation(); onOpenShow(lead.match.show.tmdbId); } : undefined}
              sx={{ '&:hover': showLink ? { color: ACCENT, textDecoration: 'underline' } : undefined }}
            >
              {lead.title}
            </Typography>
            <Chip label={`${items.length} torrents`} size="small" sx={{ ...smallChip, backgroundColor: 'rgba(0,137,123,0.12)', color: ACCENT }} />
            {showLink && <Chip label="Saved show" size="small" variant="outlined" sx={{ ...smallChip, borderColor: ACCENT, color: ACCENT }} />}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', columnGap: 1.5, rowGap: 0.25, mt: 0.5, flexWrap: 'wrap' }}>
            {incomplete.length > 0
              ? <Typography variant="caption" sx={{ color: '#1e88e5', fontWeight: 600 }}>{incomplete.length} downloading</Typography>
              : <Typography variant="caption" sx={{ color: '#43a047', fontWeight: 600 }}>All complete</Typography>}
            {errors > 0 && <Typography variant="caption" sx={{ color: '#d32f2f', fontWeight: 600 }}>{errors} with errors</Typography>}
            <Meta>{formatSize(totalSize)}</Meta>
            {dl > 0 && <Meta>↓ {formatSize(dl)}/s</Meta>}
            {lastAdded > 0 && <Meta>Last added {formatAgo(lastAdded)}</Meta>}
          </Box>
          {incomplete.length > 0 && <ProgressLine progress={progress} color="#1e88e5" />}
        </Box>
        <ExpandMoreIcon sx={{ color: 'text.secondary', transition: 'transform 0.2s', transform: open ? 'rotate(180deg)' : 'none' }} />
      </Box>
      <Collapse in={open} unmountOnExit>
        {items.map(item => (
          <TorrentRow
            key={item.t.hash}
            item={item}
            nested
            busy={busy.has(item.t.hash)}
            onDelete={onDelete}
            onTogglePause={onTogglePause}
          />
        ))}
      </Collapse>
    </Box>
  );
}

// Free space on the media disk; the bar fills with what is used.
function DiskSpace({ disk }) {
  if (!disk) return null;
  const { free, total } = disk;
  const usedPct = total ? Math.min(100, Math.max(0, ((total - free) / total) * 100)) : null;
  const freePct = total ? (free / total) * 100 : null;
  let color = ACCENT;
  if (freePct != null && freePct < 10) color = '#d32f2f';
  else if (freePct != null && freePct < 20) color = '#f57c00';

  return (
    <Box sx={{ ...cardSx, px: 1.5, py: 1, mb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <StorageIcon sx={{ fontSize: 18, color }} />
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {formatSize(free)} free
        </Typography>
        {total && (
          <Typography variant="body2" color="text.secondary">
            of {formatSize(total)}
          </Typography>
        )}
      </Box>
      {usedPct != null && (
        <LinearProgress
          variant="determinate"
          value={usedPct}
          sx={{
            mt: 0.75, height: 6, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.08)',
            '& .MuiLinearProgress-bar': { backgroundColor: color, borderRadius: 3 },
          }}
        />
      )}
    </Box>
  );
}

function FilterChip({ label, count, icon, selected, onClick }) {
  return (
    <Chip
      icon={icon}
      label={count != null ? `${label} · ${count}` : label}
      onClick={onClick}
      size="small"
      variant={selected ? 'filled' : 'outlined'}
      sx={{
        fontWeight: selected ? 700 : 500,
        backgroundColor: selected ? ACCENT : 'rgba(255,255,255,0.7)',
        color: selected ? '#fff' : 'text.primary',
        borderColor: selected ? ACCENT : 'divider',
        '& .MuiChip-icon': { color: selected ? '#fff' : ACCENT, fontSize: 16 },
        '&:hover': { backgroundColor: selected ? '#00796b' : 'rgba(0,137,123,0.08)' },
        '&.MuiChip-clickable:hover': { backgroundColor: selected ? '#00796b' : 'rgba(0,137,123,0.08)' },
      }}
    />
  );
}

function QBittorrent({ onOpenShow }) {
  const { torrents, setTorrents, loading, error, refresh } = useTorrents(5000);
  const [shows, setShows] = useState([]);
  const [movies, setMovies] = useState([]);
  const [busy, setBusy] = useState(new Set());
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sort, setSort] = useState(loadSort);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [disk, setDisk] = useState(null);

  const notify = (message, severity = 'success') => setSnackbar({ open: true, message, severity });

  // Disk space changes slowly: once a minute is plenty.
  useEffect(() => {
    const load = () => getDropzoneDisk().then(setDisk).catch(() => {});
    load();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 60000);
    return () => clearInterval(id);
  }, []);

  // Saved shows and recommendations, to put names and posters on torrents.
  useEffect(() => {
    getShows().then(setShows).catch(() => {});
    getRecommendations().then(r => setMovies(r.movies || [])).catch(() => {});
  }, []);

  useEffect(() => {
    localStorage.setItem(SORT_KEY, JSON.stringify(sort));
  }, [sort]);

  const items = useMemo(() => {
    const matches = matchTorrents(torrents, shows, movies);
    return torrents.map(t => describe(t, matches.get(t.hash)));
  }, [torrents, shows, movies]);

  const counts = useMemo(() => {
    const c = { all: items.length, active: 0, done: 0, paused: 0, error: 0, movie: 0, tv: 0, other: 0 };
    for (const x of items) { c[x.status.filter]++; c[x.kind]++; }
    return c;
  }, [items]);

  const totals = useMemo(() => ({
    size: torrents.reduce((s, t) => s + (t.size || 0), 0),
    dl: torrents.reduce((s, t) => s + (t.dlspeed || 0), 0),
    up: torrents.reduce((s, t) => s + (t.upspeed || 0), 0),
  }), [torrents]);

  // Filter, sort, then fold episodes of the same show into one group placed
  // where its first (by the chosen order) episode would be.
  const entries = useMemo(() => {
    const q = words(query);
    const visible = items.filter(x => {
      if (statusFilter !== 'all' && x.status.filter !== statusFilter) return false;
      if (typeFilter !== 'all' && x.kind !== typeFilter) return false;
      if (q.length) {
        const hay = words(`${x.title} ${x.t.name} ${x.episodeLabel || ''}`).join(' ');
        if (!q.every(w => hay.includes(w))) return false;
      }
      return true;
    });

    const { value } = SORTS[sort.by];
    const dir = sort.desc ? -1 : 1;
    visible.sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      if (sort.by === 'completed' && (!va || !vb)) {
        if (va !== vb) return va ? -1 : 1; // not completed yet: always last
      }
      if (va < vb) return -dir;
      if (va > vb) return dir;
      return (b.t.addedOn || 0) - (a.t.addedOn || 0);
    });

    if (!sort.group) return visible.map(x => ({ type: 'row', key: x.t.hash, item: x }));

    const groups = new Map();
    for (const x of visible) {
      if (!x.groupKey) continue;
      if (!groups.has(x.groupKey)) groups.set(x.groupKey, []);
      groups.get(x.groupKey).push(x);
    }
    const out = [];
    const placed = new Set();
    for (const x of visible) {
      const members = x.groupKey && groups.get(x.groupKey);
      if (members && members.length > 1) {
        if (placed.has(x.groupKey)) continue;
        placed.add(x.groupKey);
        // Prefer a member matched to a saved show for the header (poster, link).
        const lead = members.find(m => m.match) || members[0];
        out.push({ type: 'group', key: x.groupKey, group: { lead, items: members } });
      } else {
        out.push({ type: 'row', key: x.t.hash, item: x });
      }
    }
    return out;
  }, [items, query, statusFilter, typeFilter, sort]);

  const markBusy = (hash, on) => setBusy(prev => {
    const next = new Set(prev);
    if (on) next.add(hash); else next.delete(hash);
    return next;
  });

  const handleDelete = async () => {
    const item = confirmDelete;
    setConfirmDelete(null);
    if (!item) return;
    markBusy(item.t.hash, true);
    try {
      await deleteDropzoneTorrent(item.t.hash);
      setTorrents(prev => prev.filter(t => t.hash !== item.t.hash));
      // qBittorrent removes the files in the background; check space once they're gone.
      setTimeout(() => getDropzoneDisk().then(setDisk).catch(() => {}), 3000);
      notify(`Deleted ${item.title}${item.episodeLabel ? ` ${item.episodeLabel}` : ''}`);
    } catch {
      notify('Failed to delete torrent', 'error');
    } finally {
      markBusy(item.t.hash, false);
    }
  };

  const handleTogglePause = async (item) => {
    const pause = !isPaused(item.t);
    markBusy(item.t.hash, true);
    try {
      await setDropzoneTorrentPaused(item.t.hash, pause);
      await refresh();
    } catch {
      notify(`Failed to ${pause ? 'pause' : 'resume'} torrent`, 'error');
    } finally {
      markBusy(item.t.hash, false);
    }
  };

  const filtersActive = query || statusFilter !== 'all' || typeFilter !== 'all';

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', mb: 0.5 }}>
        <Typography variant="h5" fontWeight={600}>qBittorrent</Typography>
        {torrents.length > 0 && (
          <Box sx={{ display: 'flex', gap: 1.5 }}>
            <Typography variant="body2" sx={{ color: totals.dl > 0 ? '#1e88e5' : 'text.secondary', fontWeight: 600 }}>
              ↓ {formatSize(totals.dl)}/s
            </Typography>
            <Typography variant="body2" sx={{ color: totals.up > 0 ? '#43a047' : 'text.secondary', fontWeight: 600 }}>
              ↑ {formatSize(totals.up)}/s
            </Typography>
          </Box>
        )}
      </Box>
      {torrents.length > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {torrents.length} torrent{torrents.length === 1 ? '' : 's'} · {formatSize(totals.size)}
          {counts.active > 0 && ` · ${counts.active} downloading`}
        </Typography>
      )}

      <DiskSpace disk={disk} />

      {error && !loading && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Can't reach qBittorrent right now{torrents.length ? ' — showing the last known list' : ''}.
        </Alert>
      )}

      {loading ? (
        <Box display="flex" justifyContent="center" mt={6}>
          <CircularProgress sx={{ color: ACCENT }} />
        </Box>
      ) : torrents.length === 0 ? (
        !error && (
          <Box textAlign="center" mt={6}>
            <Typography color="text.secondary" variant="h6">No torrents</Typography>
          </Box>
        )
      ) : (
        <>
          {/* Toolbar */}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 1.5 }}>
            <TextField
              size="small"
              placeholder="Search torrents"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              sx={{ flex: '1 1 220px', '& .MuiOutlinedInput-root': { backgroundColor: 'rgba(255,255,255,0.85)' } }}
              InputProps={{
                startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
                endAdornment: query ? (
                  <InputAdornment position="end">
                    <IconButton size="small" onClick={() => setQuery('')}><ClearIcon fontSize="small" /></IconButton>
                  </InputAdornment>
                ) : null,
              }}
            />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <Select
                size="small"
                value={sort.by}
                onChange={(e) => setSort(s => ({ ...s, by: e.target.value }))}
                sx={{ minWidth: 150, backgroundColor: 'rgba(255,255,255,0.85)' }}
              >
                {Object.entries(SORTS).map(([id, s]) => <MenuItem key={id} value={id}>{s.label}</MenuItem>)}
              </Select>
              <Tooltip title={sort.desc ? 'Descending' : 'Ascending'}>
                <IconButton size="small" onClick={() => setSort(s => ({ ...s, desc: !s.desc }))}>
                  {sort.desc ? <ArrowDownwardIcon fontSize="small" /> : <ArrowUpwardIcon fontSize="small" />}
                </IconButton>
              </Tooltip>
            </Box>
            <FormControlLabel
              sx={{ ml: 0, mr: 0 }}
              control={(
                <Switch
                  size="small"
                  checked={sort.group}
                  onChange={() => setSort(s => ({ ...s, group: !s.group }))}
                  sx={{
                    '& .MuiSwitch-switchBase.Mui-checked': { color: ACCENT },
                    '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: ACCENT },
                  }}
                />
              )}
              label={<Typography variant="body2">Group episodes</Typography>}
            />
          </Box>

          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 1 }}>
            {STATUS_FILTERS.filter(f => f.id === 'all' || counts[f.id] > 0 || statusFilter === f.id).map(f => (
              <FilterChip
                key={f.id}
                label={f.label}
                count={counts[f.id]}
                selected={statusFilter === f.id}
                onClick={() => setStatusFilter(f.id)}
              />
            ))}
          </Box>
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 2 }}>
            {TYPE_FILTERS.filter(f => f.id === 'all' || counts[f.id] > 0 || typeFilter === f.id).map(f => (
              <FilterChip
                key={f.id}
                label={f.label}
                icon={f.icon}
                count={f.id === 'all' ? null : counts[f.id]}
                selected={typeFilter === f.id}
                onClick={() => setTypeFilter(f.id)}
              />
            ))}
          </Box>

          {entries.length === 0 ? (
            <Box textAlign="center" mt={4}>
              <Typography color="text.secondary">Nothing matches these filters.</Typography>
              {filtersActive && (
                <Button
                  size="small"
                  sx={{ mt: 1, color: ACCENT }}
                  onClick={() => { setQuery(''); setStatusFilter('all'); setTypeFilter('all'); }}
                >
                  Clear filters
                </Button>
              )}
            </Box>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {entries.map(e => (e.type === 'group' ? (
                <ShowGroup
                  key={e.key}
                  group={e.group}
                  busy={busy}
                  onDelete={setConfirmDelete}
                  onTogglePause={handleTogglePause}
                  onOpenShow={onOpenShow}
                />
              ) : (
                <TorrentRow
                  key={e.key}
                  item={e.item}
                  busy={busy.has(e.item.t.hash)}
                  onDelete={setConfirmDelete}
                  onTogglePause={handleTogglePause}
                  onOpenShow={onOpenShow}
                />
              )))}
            </Box>
          )}
        </>
      )}

      <Dialog open={!!confirmDelete} onClose={() => setConfirmDelete(null)}>
        <DialogTitle>Delete torrent?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            <strong>
              {confirmDelete?.title}
              {confirmDelete?.episodeLabel ? ` ${confirmDelete.episodeLabel}` : ''}
            </strong>{' '}
            will be removed from qBittorrent and its files deleted from the media folder.
          </DialogContentText>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, fontFamily: 'monospace', wordBreak: 'break-all' }}>
            {confirmDelete?.t.name}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(null)}>Cancel</Button>
          <Button onClick={handleDelete} color="error" variant="contained">Delete</Button>
        </DialogActions>
      </Dialog>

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

export default QBittorrent;
