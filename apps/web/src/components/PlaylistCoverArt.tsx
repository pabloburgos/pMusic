import React from 'react';
import { ListMusic } from 'lucide-react';
import type { ResolvedPlaylistCover } from '../utils/playlist-artwork.ts';
import { TrackArtwork } from './TrackArtwork.tsx';

export interface PlaylistCoverArtProps {
  coverInfo: ResolvedPlaylistCover;
  title: string;
  artistName?: string;
  variant?: 'list' | 'card';
  iconClassName?: string;
  className?: string;
}

export const PlaylistCoverArt: React.FC<PlaylistCoverArtProps> = React.memo(
  ({
    coverInfo,
    title,
    artistName,
    variant = 'card',
    iconClassName = 'h-6 w-6',
    className = '',
  }) => {
    if (coverInfo.url) {
      return (
        <div
          data-testid="playlist-square-cover"
          className={`relative aspect-square h-full w-full overflow-hidden bg-[#141418] ${className}`}
        >
          <TrackArtwork
            trackId={coverInfo.fallbackTrackId}
            src={coverInfo.url}
            title={title}
            artistName={artistName}
            alt={title}
            variant={variant}
            imgClassName="h-full w-full object-cover object-center"
          />
        </div>
      );
    }

    return (
      <div
        data-testid="playlist-default-icon-cover"
        className={`pm-playlist-default-tile flex aspect-square h-full w-full items-center justify-center overflow-hidden ${className}`}
      >
        <ListMusic className={iconClassName} strokeWidth={2.1} />
      </div>
    );
  }
);
PlaylistCoverArt.displayName = 'PlaylistCoverArt';
