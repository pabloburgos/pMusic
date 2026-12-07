import type { Track } from '@pmusic/core';

export interface FreeTrackDragSnapshot {
  tracks: Track[];
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  dropPlaylistId: string | null;
  dropLiked: boolean;
  dropLabel: string | null;
}

export interface TrackDropTargetHit {
  playlistId: string | null;
  playlistName: string | null;
  liked: boolean;
}

type DragListener = (snapshot: FreeTrackDragSnapshot | null) => void;

let activeSnapshot: FreeTrackDragSnapshot | null = null;
const listeners = new Set<DragListener>();

function emitSnapshot(): void {
  for (const listener of listeners) {
    listener(activeSnapshot);
  }
}

export function getFreeTrackDragSnapshot(): FreeTrackDragSnapshot | null {
  return activeSnapshot;
}

export function subscribeFreeTrackDrag(listener: DragListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function hitTestTrackDropTarget(clientX: number, clientY: number): TrackDropTargetHit {
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') {
    return { playlistId: null, playlistName: null, liked: false };
  }
  const stack = document.elementsFromPoint(clientX, clientY);
  for (const node of stack) {
    if (!(node instanceof HTMLElement)) continue;
    const plHost = node.closest<HTMLElement>('[data-track-drop-playlist-id]');
    if (plHost?.dataset.trackDropPlaylistId) {
      return {
        playlistId: plHost.dataset.trackDropPlaylistId,
        playlistName: plHost.dataset.trackDropPlaylistName?.trim() || null,
        liked: false,
      };
    }
    const likedHost = node.closest<HTMLElement>('[data-track-drop-liked="true"]');
    if (likedHost) {
      return {
        playlistId: null,
        playlistName: null,
        liked: true,
      };
    }
  }
  return { playlistId: null, playlistName: null, liked: false };
}

export function startFreeTrackDrag(params: {
  tracks: Track[];
  x: number;
  y: number;
  offsetX?: number;
  offsetY?: number;
  sourcePlaylistId?: string | null;
}): void {
  if (params.tracks.length === 0) return;
  const hit = hitTestTrackDropTarget(params.x, params.y);
  const validPlTarget =
    hit.playlistId && hit.playlistId !== params.sourcePlaylistId ? hit : null;

  activeSnapshot = {
    tracks: params.tracks,
    x: params.x,
    y: params.y,
    offsetX: params.offsetX ?? 24,
    offsetY: params.offsetY ?? 28,
    dropPlaylistId: validPlTarget?.playlistId ?? null,
    dropLiked: hit.liked,
    dropLabel: validPlTarget?.playlistId
      ? `+ Añadir a ${validPlTarget.playlistName ?? 'playlist'}`
      : hit.liked
        ? '+ Me gusta'
        : null,
  };
  emitSnapshot();
}

export function updateFreeTrackDrag(
  x: number,
  y: number,
  sourcePlaylistId?: string | null
): TrackDropTargetHit {
  const hit = hitTestTrackDropTarget(x, y);
  const validPlId = hit.playlistId && hit.playlistId !== sourcePlaylistId ? hit.playlistId : null;
  const validPlName = validPlId ? hit.playlistName : null;

  if (activeSnapshot) {
    activeSnapshot = {
      ...activeSnapshot,
      x,
      y,
      dropPlaylistId: validPlId,
      dropLiked: hit.liked,
      dropLabel: validPlId
        ? `+ Añadir a ${validPlName ?? 'playlist'}`
        : hit.liked
          ? '+ Me gusta'
          : null,
    };
    emitSnapshot();
  }
  return {
    playlistId: validPlId,
    playlistName: validPlName,
    liked: hit.liked,
  };
}

export function endFreeTrackDrag(): void {
  if (!activeSnapshot) return;
  activeSnapshot = null;
  emitSnapshot();
}
