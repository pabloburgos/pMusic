import type { Track } from '@pmusic/core';
import type { SelectableCollectionItem } from '../components/TrackMarqueeSelector.tsx';

export type FreeDragPresentation = 'full-row' | 'compact';

export interface FreeDragCollectionMeta {
  kind: 'album' | 'playlist' | 'local_playlist' | 'mix';
  id: string;
  title: string;
  subtitle?: string;
  thumbnailUrl?: string;
}

export interface FreeTrackDragSnapshot {
  tracks: Track[];
  collection: FreeDragCollectionMeta | null;
  presentation: FreeDragPresentation;
  sourceIsQueue: boolean;
  fullRowWidth: number;
  fullRowHeight: number;
  anchorOffsetX: number;
  anchorOffsetY: number;
  x: number;
  y: number;
  dropPlaylistId: string | null;
  dropLiked: boolean;
  dropQueue: boolean;
  dropLabel: string | null;
}

export interface TrackDropTargetHit {
  playlistId: string | null;
  playlistName: string | null;
  liked: boolean;
  queue: boolean;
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
    return { playlistId: null, playlistName: null, liked: false, queue: false };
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
        queue: false,
      };
    }
    const likedHost = node.closest<HTMLElement>('[data-track-drop-liked="true"]');
    if (likedHost) {
      return {
        playlistId: null,
        playlistName: null,
        liked: true,
        queue: false,
      };
    }
    const queueHost = node.closest<HTMLElement>('[data-track-drop-queue="true"]');
    if (queueHost) {
      return {
        playlistId: null,
        playlistName: null,
        liked: false,
        queue: true,
      };
    }
  }
  return { playlistId: null, playlistName: null, liked: false, queue: false };
}

function formatDropLabel(
  plTarget: { playlistId: string | null; playlistName: string | null } | null,
  liked: boolean,
  queue: boolean
): string | null {
  if (plTarget?.playlistId) {
    return `+ Añadir a ${plTarget.playlistName ?? 'playlist'}`;
  }
  if (liked) return '+ Me gusta';
  if (queue) return '+ Añadir a la cola';
  return null;
}

export function startFreeTrackDrag(params: {
  tracks: Track[];
  collection?: FreeDragCollectionMeta | null;
  presentation?: FreeDragPresentation;
  sourceIsQueue?: boolean;
  fullRowWidth?: number;
  fullRowHeight?: number;
  anchorOffsetX?: number;
  anchorOffsetY?: number;
  x: number;
  y: number;
  sourcePlaylistId?: string | null;
}): void {
  if (params.tracks.length === 0 && !params.collection) return;
  const hit = hitTestTrackDropTarget(params.x, params.y);
  const validPlTarget =
    hit.playlistId && hit.playlistId !== params.sourcePlaylistId ? hit : null;
  const effectiveQueue = Boolean(hit.queue && !params.sourceIsQueue);
  const hasExternalHit = Boolean(validPlTarget?.playlistId || hit.liked || effectiveQueue);
  const presentation: FreeDragPresentation =
    hasExternalHit || params.collection
      ? 'compact'
      : (params.presentation ?? 'compact');

  activeSnapshot = {
    tracks: params.tracks,
    collection: params.collection ?? null,
    presentation,
    sourceIsQueue: Boolean(params.sourceIsQueue),
    fullRowWidth: params.fullRowWidth ?? 560,
    fullRowHeight: params.fullRowHeight ?? 64,
    anchorOffsetX: params.anchorOffsetX ?? 28,
    anchorOffsetY: params.anchorOffsetY ?? 28,
    x: params.x,
    y: params.y,
    dropPlaylistId: validPlTarget?.playlistId ?? null,
    dropLiked: hit.liked,
    dropQueue: effectiveQueue,
    dropLabel: formatDropLabel(validPlTarget, hit.liked, effectiveQueue),
  };
  emitSnapshot();
}

export function updateFreeTrackDrag(
  x: number,
  y: number,
  sourcePlaylistId?: string | null,
  opts?: { presentation?: FreeDragPresentation }
): TrackDropTargetHit {
  const hit = hitTestTrackDropTarget(x, y);
  const validPlId = hit.playlistId && hit.playlistId !== sourcePlaylistId ? hit.playlistId : null;
  const validPlName = validPlId ? hit.playlistName : null;
  const effectiveQueue = Boolean(hit.queue && !activeSnapshot?.sourceIsQueue);
  const hasExternalHit = Boolean(validPlId || hit.liked || effectiveQueue);

  if (activeSnapshot) {
    const nextPresentation: FreeDragPresentation =
      hasExternalHit || activeSnapshot.collection
        ? 'compact'
        : (opts?.presentation ?? activeSnapshot.presentation);

    activeSnapshot = {
      ...activeSnapshot,
      x,
      y,
      presentation: nextPresentation,
      dropPlaylistId: validPlId,
      dropLiked: hit.liked,
      dropQueue: effectiveQueue,
      dropLabel: formatDropLabel(
        validPlId ? { playlistId: validPlId, playlistName: validPlName } : null,
        hit.liked,
        effectiveQueue
      ),
    };
    emitSnapshot();
  }
  return {
    playlistId: validPlId,
    playlistName: validPlName,
    liked: hit.liked,
    queue: effectiveQueue,
  };
}

export function endFreeTrackDrag(): void {
  if (!activeSnapshot) return;
  activeSnapshot = null;
  emitSnapshot();
}

/**
 * Starts a desktop mouse free-pointer drag for an entire Album, Daily Mix, or Playlist card
 * with a compact floating Liner pill ghost, prefetching collection tracks in the background
 * so dropping onto a sidebar playlist / Likes / queue resolves immediately.
 */
export function beginCollectionFreePointerDrag(params: {
  pointerType: string;
  button: number;
  clientX: number;
  clientY: number;
  collection: SelectableCollectionItem;
  subtitle?: string;
  thumbnailUrl?: string;
  onDragActivated: () => void;
  resolveTracks: (col: SelectableCollectionItem) => Promise<Track[]>;
  onDropPlaylist: (playlistId: string, tracks: Track[]) => void;
  onDropLiked: (tracks: Track[]) => void;
  onDropQueue: (tracks: Track[]) => void;
}): void {
  if (
    params.pointerType === 'touch' ||
    (params.pointerType && params.pointerType !== 'mouse') ||
    params.button !== 0
  ) {
    return;
  }
  if (typeof window === 'undefined') return;

  const { collection } = params;
  const startX = params.clientX;
  const startY = params.clientY;
  let activated = false;
  let resolvedPromise: Promise<Track[]> | null = null;

  const beginDrag = (curX: number, curY: number) => {
    if (activated) return;
    activated = true;
    params.onDragActivated();
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
    resolvedPromise =
      collection.tracks && collection.tracks.length > 0
        ? Promise.resolve(collection.tracks)
        : params.resolveTracks(collection);

    startFreeTrackDrag({
      tracks: collection.tracks ?? [],
      collection: {
        kind: collection.kind,
        id: collection.id,
        title: collection.title,
        subtitle: params.subtitle ?? collection.artist,
        thumbnailUrl: params.thumbnailUrl ?? collection.thumbnailUrl,
      },
      presentation: 'compact',
      x: curX,
      y: curY,
      sourcePlaylistId: collection.kind === 'local_playlist' ? collection.id : null,
    });
    document.body.style.cursor = 'grabbing';
  };

  let holdTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    holdTimer = null;
    beginDrag(startX, startY);
  }, 190);

  const onMove = (ev: PointerEvent) => {
    if (!activated) {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      beginDrag(ev.clientX, ev.clientY);
    }
    ev.preventDefault();
    updateFreeTrackDrag(
      ev.clientX,
      ev.clientY,
      collection.kind === 'local_playlist' ? collection.id : null,
      { presentation: 'compact' }
    );
  };

  const cleanup = (ev?: PointerEvent | Event) => {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', cleanup);
    window.removeEventListener('pointercancel', cleanup);
    if (!activated) return;
    document.body.style.cursor = '';
    endFreeTrackDrag();

    const dropHit =
      ev && 'clientX' in ev && typeof ev.clientX === 'number' && typeof ev.clientY === 'number'
        ? hitTestTrackDropTarget(ev.clientX, ev.clientY)
        : { playlistId: null, playlistName: null, liked: false, queue: false };

    const validPl =
      dropHit.playlistId &&
      !(collection.kind === 'local_playlist' && dropHit.playlistId === collection.id)
        ? dropHit.playlistId
        : null;

    if (!validPl && !dropHit.liked && !dropHit.queue) return;

    void (resolvedPromise ?? params.resolveTracks(collection)).then((tracks) => {
      if (!tracks || tracks.length === 0) return;
      if (validPl) {
        params.onDropPlaylist(validPl, tracks);
      } else if (dropHit.liked) {
        params.onDropLiked(tracks);
      } else if (dropHit.queue) {
        params.onDropQueue(tracks);
      }
    });
  };

  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', cleanup, { once: true });
  window.addEventListener('pointercancel', cleanup, { once: true });
}

/**
 * Starts a desktop mouse free-pointer drag for one or more concrete tracks
 * (non-reorderable views like Albums, Liked Songs, Search, and single-track cards)
 * in compact Liner pill form and handles dropping onto playlists, Likes, or queue.
 */
export function beginTracksFreePointerDrag(params: {
  pointerType: string;
  button: number;
  clientX: number;
  clientY: number;
  tracks: Track[];
  sourcePlaylistId?: string | null;
  onDragActivated: () => void;
  onDropPlaylist: (playlistId: string, tracks: Track[]) => void;
  onDropLiked: (tracks: Track[]) => void;
  onDropQueue: (tracks: Track[]) => void;
}): void {
  if (
    params.pointerType === 'touch' ||
    (params.pointerType && params.pointerType !== 'mouse') ||
    params.button !== 0
  ) {
    return;
  }
  if (typeof window === 'undefined' || params.tracks.length === 0) return;

  const startX = params.clientX;
  const startY = params.clientY;
  let activated = false;

  const beginDrag = (curX: number, curY: number) => {
    if (activated) return;
    activated = true;
    params.onDragActivated();
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
    startFreeTrackDrag({
      tracks: params.tracks,
      presentation: 'compact',
      x: curX,
      y: curY,
      sourcePlaylistId: params.sourcePlaylistId ?? null,
    });
    document.body.style.cursor = 'grabbing';
  };

  let holdTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    holdTimer = null;
    beginDrag(startX, startY);
  }, 190);

  const onMove = (ev: PointerEvent) => {
    if (!activated) {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      beginDrag(ev.clientX, ev.clientY);
    }
    ev.preventDefault();
    updateFreeTrackDrag(ev.clientX, ev.clientY, params.sourcePlaylistId ?? null, {
      presentation: 'compact',
    });
  };

  const cleanup = (ev?: PointerEvent | Event) => {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', cleanup);
    window.removeEventListener('pointercancel', cleanup);
    if (!activated) return;
    document.body.style.cursor = '';
    endFreeTrackDrag();

    const dropHit =
      ev && 'clientX' in ev && typeof ev.clientX === 'number' && typeof ev.clientY === 'number'
        ? hitTestTrackDropTarget(ev.clientX, ev.clientY)
        : { playlistId: null, playlistName: null, liked: false, queue: false };

    if (dropHit.playlistId && dropHit.playlistId !== params.sourcePlaylistId) {
      params.onDropPlaylist(dropHit.playlistId, params.tracks);
    } else if (dropHit.liked) {
      params.onDropLiked(params.tracks);
    } else if (dropHit.queue) {
      params.onDropQueue(params.tracks);
    }
  };

  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', cleanup, { once: true });
  window.addEventListener('pointercancel', cleanup, { once: true });
}
