export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  artwork: string;
  previewUrl?: string;
  streamUrl?: string;
  durationMs?: number;
  isDailyEpisode?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
}

export type TabId = 'home' | 'explore' | 'radio' | 'library' | 'search';
