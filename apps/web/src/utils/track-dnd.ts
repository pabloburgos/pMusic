import type React from 'react';
import type { Track } from '@pmusic/core';

export interface DraggedTrackSource {
  playlistId: string;
  index: number;
}

const MIME_TYPE = 'application/x-pmusic-track';
const MULTI_MIME_TYPE = 'application/x-pmusic-tracks';
export const PLAYLIST_DRAG_MIME = 'application/x-pmusic-playlist-id';

let activeTrack: Track | null = null;
let activeTracks: Track[] = [];
let activeSource: DraggedTrackSource | null = null;
let activeDraggedPlaylistId: string | null = null;

export function setDraggedTrack(
  e: React.DragEvent,
  track: Track,
  source?: DraggedTrackSource
): void {
  setDraggedTracks(e, [track], source);
}

export function setDraggedTracks(
  e: React.DragEvent,
  tracks: Track[],
  source?: DraggedTrackSource
): void {
  const cleanList = tracks.filter((t) => Boolean(t?.id));
  if (cleanList.length === 0) return;
  activeDraggedPlaylistId = null;
  activeTracks = cleanList;
  activeTrack = cleanList[0] ?? null;
  activeSource = cleanList.length === 1 ? (source ?? null) : null;
  try {
    e.dataTransfer.effectAllowed = activeSource ? 'move' : 'copy';
    e.dataTransfer.setData(MIME_TYPE, JSON.stringify(activeTrack));
    e.dataTransfer.setData(MULTI_MIME_TYPE, JSON.stringify(cleanList));
    e.dataTransfer.setData(
      'text/plain',
      cleanList.length > 1
        ? `${cleanList.length} canciones de pMusic`
        : `${activeTrack!.title} — ${activeTrack!.artists.map((a) => a.name).join(', ')}`
    );
  } catch {
    // Ignore restricted synthetic drag events
  }
}

export function getDraggedTrack(): Track | null {
  return activeTrack;
}

export function getDraggedSource(): DraggedTrackSource | null {
  return activeSource;
}

export function readTrackFromDropEvent(e: React.DragEvent): Track | null {
  const list = readTracksFromDropEvent(e);
  return list[0] ?? null;
}

export function readTracksFromDropEvent(e: React.DragEvent): Track[] {
  if (activeTracks.length > 0) return activeTracks;
  if (activeTrack) return [activeTrack];
  try {
    const rawMulti = e.dataTransfer.getData(MULTI_MIME_TYPE);
    if (rawMulti) {
      const parsed = JSON.parse(rawMulti) as Track[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    const raw = e.dataTransfer.getData(MIME_TYPE);
    if (raw) {
      return [JSON.parse(raw) as Track];
    }
  } catch {
    // Ignore invalid JSON payloads
  }
  return [];
}

export function clearDraggedTrack(): void {
  activeTrack = null;
  activeTracks = [];
  activeSource = null;
}

export function setDraggedPlaylistId(e: React.DragEvent, playlistId: string): void {
  clearDraggedTrack();
  activeDraggedPlaylistId = playlistId;
  try {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(PLAYLIST_DRAG_MIME, playlistId);
    e.dataTransfer.setData('text/plain', playlistId);
  } catch {
    // Ignore
  }
}

export function getDraggedPlaylistId(): string | null {
  return activeDraggedPlaylistId;
}

export function readDraggedPlaylistId(e: React.DragEvent): string | null {
  if (activeDraggedPlaylistId) return activeDraggedPlaylistId;
  try {
    const raw = e.dataTransfer.getData(PLAYLIST_DRAG_MIME);
    return raw || null;
  } catch {
    return null;
  }
}

export function clearDraggedPlaylistId(): void {
  activeDraggedPlaylistId = null;
}
