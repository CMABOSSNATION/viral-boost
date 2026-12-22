import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from './api';
import { useMe } from './auth';
import type { Track } from './player';

export interface PlaylistBrief { id: string; name: string; isPublic: boolean; count: number; cover: string | null; updatedAt: string }

export const useLikedIds = () => {
  const me = useMe().data;
  return useQuery({ queryKey: ['liked-ids'], enabled: !!me, staleTime: 60_000, queryFn: () => api<{ ids: string[] }>('/library/likes/ids') });
};

/** The heart on a song. People without an account are sent to log in. */
export function useLike(id: string) {
  const me = useMe().data; const nav = useNavigate(); const qc = useQueryClient(); const ids = useLikedIds();
  const liked = !!ids.data?.ids.includes(id);
  const toggle = async () => {
    if (!me) { nav('/login'); return; }
    qc.setQueryData<{ ids: string[] }>(['liked-ids'], (o) => ({ ids: liked ? (o?.ids ?? []).filter((x) => x !== id) : [id, ...(o?.ids ?? [])] }));
    try { await api(`/library/likes/${id}`, { method: liked ? 'DELETE' : 'PUT', body: {} }); void qc.invalidateQueries({ queryKey: ['library-likes'] }); }
    catch { void qc.invalidateQueries({ queryKey: ['liked-ids'] }); }
  };
  return { liked, toggle };
}

export const useFollowIds = () => {
  const me = useMe().data;
  return useQuery({ queryKey: ['follow-ids'], enabled: !!me, staleTime: 60_000, queryFn: () => api<{ ids: string[] }>('/library/following/ids') });
};

/** Follow an artist. The artist key ends in the 8-character id that identifies them. */
export function useFollow(artistKey: string | null | undefined) {
  const me = useMe().data; const nav = useNavigate(); const qc = useQueryClient(); const ids = useFollowIds();
  const prefix = artistKey ? artistKey.slice(-8) : '';
  const following = !!prefix && !!ids.data?.ids.includes(prefix);
  const toggle = async () => {
    if (!me) { nav('/login'); return; }
    if (!artistKey) return;
    qc.setQueryData<{ ids: string[] }>(['follow-ids'], (o) => ({ ids: following ? (o?.ids ?? []).filter((x) => x !== prefix) : [prefix, ...(o?.ids ?? [])] }));
    try { await api(`/library/follow/${artistKey}`, { method: following ? 'DELETE' : 'PUT', body: {} }); void qc.invalidateQueries({ queryKey: ['library-following'] }); void qc.invalidateQueries({ queryKey: ['artist', artistKey] }); }
    catch { void qc.invalidateQueries({ queryKey: ['follow-ids'] }); }
  };
  return { following, toggle };
}

export const usePlaylists = () => {
  const me = useMe().data;
  return useQuery({ queryKey: ['playlists'], enabled: !!me, queryFn: () => api<{ playlists: PlaylistBrief[] }>('/library/playlists') });
};

/** A shuffled copy of a list, for "Shuffle play". */
export function shuffled(list: Track[]): Track[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

export interface AlbumBrief { id: string; title: string; kind: 'album' | 'ep' | 'single'; year: number | null; cover: string | null; artist?: string; artistKey?: string; count?: number }
export const KIND_LABEL: Record<AlbumBrief['kind'], string> = { album: 'Album', ep: 'EP', single: 'Single' };

/** Save an album to your library. People without an account are sent to log in. */
export function useSaveAlbum(id: string, saved: boolean) {
  const me = useMe().data; const nav = useNavigate(); const qc = useQueryClient();
  const toggle = async () => {
    if (!me) { nav('/login'); return; }
    try { await api(`/albums/${id}/save`, { method: saved ? 'DELETE' : 'PUT', body: {} }); void qc.invalidateQueries({ queryKey: ['album', id] }); void qc.invalidateQueries({ queryKey: ['library-albums'] }); } catch { /* the page keeps its old state */ }
  };
  return toggle;
}
