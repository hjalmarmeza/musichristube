import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Compass,
  Disc,
  Heart,
  Home,
  Info,
  Library,
  ListMusic,
  Loader2,
  Mic2,
  MoreHorizontal,
  Music,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plus,
  Radio,
  Repeat,
  Repeat1,
  Search,
  Share,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { Playlist, TabId, Track } from './types';
import TvRadioView, { TvGeoFav } from './TvRadioView';

const detectTvMode = (): boolean => {
  try {
    if (new URLSearchParams(window.location.search).get('tv') === '1') {
      sessionStorage.setItem('mct_tv_mode', '1');
      return true;
    }
    if (sessionStorage.getItem('mct_tv_mode') === '1') return true;
  } catch {}
  return /Tizen|SMART-TV|SmartTV|Web0S|AFT|Android TV|GoogleTV/i.test(
    navigator.userAgent
  );
};

type LibrarySection = 'menu' | 'playlists' | 'favorites' | 'artists' | 'albums' | 'songs';
type PinnedItem = { kind: 'playlist' | 'radio'; id: string };
type GeoRadioFav = {
  stationuuid: string;
  name?: string;
  url?: string;
  url_resolved?: string;
  favicon?: string;
  tags?: string;
};

const readGeoRadioFavorites = (): GeoRadioFav[] => {
  try {
    const raw = localStorage.getItem('neon_fav_stations');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is GeoRadioFav =>
        Boolean(s && typeof s.stationuuid === 'string' && (s.url_resolved || s.url))
    );
  } catch {
    return [];
  }
};

const geoFavToTrack = (s: GeoRadioFav): Track => {
  const tags = (s.tags || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' · ');
  const safeArtwork =
    s.favicon && s.favicon.startsWith('https://') ? s.favicon : './icon.svg';
  return {
    id: `geo-${s.stationuuid}`,
    title: s.name?.trim() || 'Emisora GeoRadio',
    artist: tags || 'GeoRadio',
    album: 'GeoRadio en vivo',
    artwork: safeArtwork,
    streamUrl: s.url_resolved || s.url || '',
  };
};

const FEATURED_POOLS = [
  'latin pop 2025',
  'pop hits 2025',
  'reggaeton 2025',
  'salsa hits',
  'baladas en espanol',
  'worship music',
  'acoustic chill',
  'rock en espanol',
  'dance pop hits',
  'r&b soul',
  'indie pop',
  'jazz relax',
  'cumbia hits',
  'musica cristiana',
];

const EDITORIAL_COLORS = [
  'linear-gradient(160deg, #d9538f 0%, #a83268 100%)',
  'linear-gradient(160deg, #e86a2c 0%, #b84214 100%)',
  'linear-gradient(160deg, #6b4ce6 0%, #4328b8 100%)',
  'linear-gradient(160deg, #1b8a5a 0%, #0e5938 100%)',
];

const GENRES = [
  { name: 'Emisoras Cristianas', query: '__christian_radios__', color: 'linear-gradient(135deg, #6b1d4a, #b82147)', isRadioList: true },
  { name: 'Pop Latino', query: 'pop latino hits', color: 'linear-gradient(135deg, #fa243c, #ff758c)' },
  { name: 'Salsa', query: 'salsa clasica hits', color: 'linear-gradient(135deg, #e85d04, #f48c06)' },
  { name: 'Adoración', query: 'worship spanish', color: 'linear-gradient(135deg, #5856d6, #af52de)' },
  { name: 'Reggaetón', query: 'reggaeton hits', color: 'linear-gradient(135deg, #d90429, #ef233c)' },
  { name: 'Rock', query: 'rock en espanol', color: 'linear-gradient(135deg, #2b2d42, #6c757d)' },
  { name: 'Baladas', query: 'baladas romanticas', color: 'linear-gradient(135deg, #ff2d55, #ff6482)' },
  { name: 'Cumbia', query: 'cumbia hits', color: 'linear-gradient(135deg, #0096c7, #48cae4)' },
  { name: 'Clásicos 80/90', query: '80s 90s hits', color: 'linear-gradient(135deg, #ff9500, #ffb703)' },
  { name: 'Acústico', query: 'acoustic chill', color: 'linear-gradient(135deg, #007aff, #5ac8fa)' },
  { name: 'Jazz & Soul', query: 'jazz soul chill', color: 'linear-gradient(135deg, #7209b7, #b5179e)' },
  { name: 'Instrumental', query: 'piano instrumental', color: 'linear-gradient(135deg, #34c759, #2b9348)' },
];

const EN_CONTACTO_RSS_URL =
  'https://www.omnycontent.com/d/playlist/7237c071-cd56-4495-998a-b23d00f69e8d/1cb79382-cef3-4954-9d99-b26701579b3b/c69d90a4-30b9-49b8-b6b2-b26701579b6e/podcast.rss';
const DAILY_DEVOTIONAL_CACHE_KEY = 'mct_daily_devotional_v1';

const isLiveRadioTrack = (t?: Track | null): boolean =>
  Boolean(t?.streamUrl && !t.isDailyEpisode);

const getLocalDateStamp = (): string => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const formatSpanishShortDate = (pubDate?: string | null): string => {
  const d = pubDate ? new Date(pubDate) : new Date();
  if (Number.isNaN(d.getTime())) return 'Hoy';
  try {
    return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  } catch {
    return 'Hoy';
  }
};

const toMediumOmnyArt = (url?: string | null): string => {
  if (!url) return './rcec-logo.png';
  return url.replace(/size=Large/gi, 'size=Medium');
};

const SYNC_PROFILE_KEY = 'mct_sync_profile';

const normalizeSyncKey = (raw: string): string =>
  (raw || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);

const formatSyncTime = (ts?: number): string => {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

const readCachedDailyDevotional = (): { date: string; track: Track } | null => {
  try {
    const raw = localStorage.getItem(DAILY_DEVOTIONAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.track?.streamUrl && typeof parsed?.date === 'string') {
      return parsed;
    }
  } catch {}
  return null;
};

const CHRISTIAN_RADIOS: Track[] = [
  {
    id: 'rad-musichris',
    title: 'MusiChris Studio Radio',
    artist: 'Música cristiana',
    album: 'Emisora en vivo',
    artwork: 'https://hjalmarmeza.github.io/Musichristudio_radio/assets/cover.png',
    streamUrl: 'https://161-153-197-23.sslip.io/listen/musichris_studio_radio/radio.mp3',
  },
  {
    id: 'rad-bethel-pe',
    title: 'Bethel Radio',
    artist: 'Perú · Alabanza y palabra',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2025-07/Bethel%20Radio-Peru-v2.png',
    streamUrl: 'https://alfa.betheltv.tv/radiobethel/1/icecast.audio',
  },
  {
    id: 'rad-bbn-pe',
    title: 'BBN Perú',
    artist: 'Perú · Música y reflexión',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2022-07/bbn-peru.png',
    streamUrl: 'https://audio-edge-es6pf.mia.g.radiomast.io/475ebed1-595e-4717-b888-64fe8fc6b09f',
  },
  {
    id: 'rad-rcp-pe',
    title: 'Radio Cristiana Perú',
    artist: 'Perú · Cantos que inspiran gratitud',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-12/Radio%20Cristiana%20Peruana-peru.png',
    streamUrl: 'https://stream.zeno.fm/z434e35xcfhvv',
  },
  {
    id: 'rad-esp-pe',
    title: 'Radio Esperanza Perú',
    artist: 'Perú · Emisora cristiana en vivo',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2023-08/esperanza_0.png',
    streamUrl: 'https://conectperu.com/8588/stream',
  },
  {
    id: 'rad-presencia-pe',
    title: 'Presencia Digital Radio',
    artist: 'Perú · Desde Pangoa',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2023-05/Presencia%252520Radio%252520Online.png',
    streamUrl: 'https://stream.zeno.fm/0p5vktwgq8quv',
  },
  {
    id: 'rad-en-contacto',
    title: 'Radio Cadena En Contacto',
    artist: 'EE. UU. · Enseñanzas bíblicas 24/7',
    album: 'Emisora en vivo',
    artwork: './rcec-logo.png',
    streamUrl: 'https://playerservices.streamtheworld.com/api/livestream-redirect/RCEC_SC',
  },
  {
    id: 'rad-alabanza',
    title: 'Alabanza Radio',
    artist: 'Rep. Dominicana · Adoración',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2024-03/Alabanza%20Radio-Republica-Dominicana.png',
    streamUrl: 'https://radiohdstreaming.com/listen/alabanza/radio',
  },
  {
    id: 'rad-777',
    title: '777 Radio Cristiana',
    artist: 'Internacional · Alabanza 24/7',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2022-07/al-fin-rock-mexico.png',
    streamUrl: 'https://stream.zeno.fm/xyrde5hmvy8uv',
  },
  {
    id: 'rad-891',
    title: '89.1 Genesis',
    artist: 'Internacional · Música contemporánea',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2024-06/alas-del-viento-fm-colombia.png',
    streamUrl: 'https://stream.zeno.fm/15bt7pz5708uv',
  },
  {
    id: 'rad-alfin',
    title: 'Al Fin Rock',
    artist: 'México · Rock cristiano',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2022-07/al-fin-rock-mexico.png',
    streamUrl: 'https://stream.zeno.fm/xygvbwnn2nhvv',
  },
  {
    id: 'rad-armonia',
    title: 'Radio Armonía',
    artist: 'Chile · Música y reflexión',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-07/logo-armonia_0.png',
    streamUrl: 'https://audio.armonia.cl/1.mp3',
  },
  {
    id: 'rad-faro',
    title: 'Radio Faro de Gracia',
    artist: 'Internacional · Sana doctrina',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2023-11/11390020_1592531301011188_6669332889114195484_n-compressor-compressor_0.png',
    streamUrl: 'https://radiorfg.com/listen/radio_faro_de_gracia/radio.mp3',
  },
  {
    id: 'rad-hrvc',
    title: 'HRVC',
    artist: 'Honduras · La voz evangélica',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2022-07/logo-hrvc_0.png',
    streamUrl: 'https://stream.playerlive.info:8021/HRVC.aac',
  },
  {
    id: 'rad-salvacion',
    title: 'Radio la Salvación',
    artist: 'Argentina · Alabanza en vivo',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-11/radio-la-salvacion-argentina.png',
    streamUrl: 'https://stream.zeno.fm/z4uks4umcc9uv',
  },
  {
    id: 'rad-getsemani',
    title: 'Estéreo Getsemaní',
    artist: 'Internacional · Alabanza y palabra',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2023-10/estereo-getsemani.png',
    streamUrl: 'https://stream.zeno.fm/0x5qd65g09duv',
  },
  {
    id: 'rad-guate',
    title: 'Radio Cristiana Guatemala',
    artist: 'Guatemala · Alabanza y oración',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-12/Radio%20Cristiana%20Guatemalteca-Guatemala.png',
    streamUrl: 'https://stream.zeno.fm/ee11acwxcfhvv',
  },
  {
    id: 'rad-eternidad',
    title: 'Radio Eternidad',
    artist: 'Internacional · Sana doctrina',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2025-11/Radio-Eternidad.png',
    streamUrl: 'https://cast5.my-control-panel.com/proxy/radioete/stream?type=.mp3',
  },
  {
    id: 'rad-rhema',
    title: 'Rhema',
    artist: 'Internacional · Música cristiana',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2022-07/Rhema.png',
    streamUrl: 'https://rhema-radio.streamguys1.com/rhema.mp3',
  },
  {
    id: 'rad-fcn',
    title: 'FCN Radio Latinoamérica',
    artist: 'Costa Rica · Alabanza en vivo',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2025-07/FCN%20Radio%20Latinoam%25C3%25A9rica-Costa-Rica.png',
    streamUrl: 'https://radio.hitmedios.com/listen/fcn_radio_latam/radio.mp3',
  },
  {
    id: 'rad-cristo-viene',
    title: 'Radio Cristo Viene',
    artist: 'Nicaragua · Alabanza y palabra',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-01/Radio%20Cristo%20Viene-Nicaragua.png',
    streamUrl: 'https://stream.zeno.fm/kk23a58nzhhvv',
  },
  {
    id: 'rad-enlace-juv',
    title: 'Enlace Juvenil C.R.',
    artist: 'Costa Rica · Música juvenil',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2022-09/enlace-juvenil-c.r.png',
    streamUrl: 'https://stream.zeno.fm/52hf40q405quv',
  },
  {
    id: 'rad-alfa-omega',
    title: 'Radio Alfa y Omega',
    artist: 'Nicaragua · Emisora cristiana 24/7',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-11/Radio%20Alfa%20y%20Omega%20Nicaragua.png',
    streamUrl: 'https://stream.zeno.fm/gs8vd2epdfhvv',
  },
  {
    id: 'rad-gospel-jm',
    title: 'Gospel FM Jamaica',
    artist: 'Jamaica · Gospel internacional',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2024-05/Gospel%252520FM%252520Jamaica.png',
    streamUrl: 'https://stream.zeno.fm/zpksre88rm0uv',
  },
  {
    id: 'rad-nueva-jerusalem',
    title: 'Estéreo Nueva Jerusalem',
    artist: 'Guatemala · Huehuetenango',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2024-05/Estereo%252520Nueva%252520Jerusalem%252520Guatemala.png',
    streamUrl: 'https://stream.zeno.fm/15eret36vhruv',
  },
  {
    id: 'rad-dominicana',
    title: 'Radio Cristiana Dominicana',
    artist: 'Rep. Dominicana · Bendición para tu vida',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-12/Radio%252520cristiana%252520dominicana.png',
    streamUrl: 'https://stream.zeno.fm/vu371ck22rhvv',
  },
  {
    id: 'rad-familia-tv',
    title: 'Familia Radio TV',
    artist: 'Internacional · Un lugar para todos',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-09/Familia%252520Radio%252520TV.png',
    streamUrl: 'https://stream.zeno.fm/rf65gb2xk18uv',
  },
  {
    id: 'rad-adoracion-int',
    title: 'Radio Adoración INT',
    artist: 'Internacional · La señal que bendice',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-08/Casa%252520De%252520Adoracio%2525CC%252581n%252520Int.png',
    streamUrl: 'https://studio20.radiolize.com/radio/8050/radio.mp3',
  },
  {
    id: 'rad-senal-nv',
    title: 'Radio Señal de la Nueva Vida',
    artist: 'Internacional · Alcanzando al mundo',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2022-07/Radio%252520Sen%2525CC%252583al%252520de%252520la%252520Nueva%252520Vida.png',
    streamUrl: 'https://stream.zeno.fm/um8cy3pqxmzuv',
  },
  {
    id: 'rad-nuevo-tiempo-gt',
    title: 'Nuevo Tiempo Guatemala',
    artist: 'Guatemala · La voz de la esperanza',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2024-05/Nuevo%252520Tiempo%252520Guatemala.png',
    streamUrl: 'https://stream.zeno.fm/dq8xhrgtrhruv',
  },
  {
    id: 'rad-voz-dios',
    title: 'Radio TV La Voz De Dios',
    artist: 'Internacional · Emisora cristiana',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2022-07/Radio%252520Tv%252520La%252520Voz%252520De%252520Dios%252520Internacional.png',
    streamUrl: 'https://stream.zenolive.com/pvke6d8shtzuv.aac',
  },
  {
    id: 'rad-rc-int',
    title: 'Radio Cristiana Internacional',
    artist: 'Honduras · Edificando tu vida',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2024-06/Radio%20Cristiana%20Internacional-Honduras.png',
    streamUrl: 'https://stream.zeno.fm/scembcfs1f8uv',
  },
  {
    id: 'rad-onda-esp',
    title: 'Radio Onda Espiritual',
    artist: 'Rep. Dominicana · Conexión que bendice',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-03/radio-onda-espiritual-republica-dominicana.png',
    streamUrl: 'https://stream.zeno.fm/4k7pvkwnrwzuv',
  },
  {
    id: 'rad-uncion',
    title: 'Radio Unción',
    artist: 'Costa Rica · La radio de la familia',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2024-01/radio-uncion-106.7-fm-costa-rica.png',
    streamUrl: 'https://centova.hostingtico.com:7016/;stream.mp3',
  },
  {
    id: 'rad-emanuel',
    title: 'Ministerio Radial Emanuel',
    artist: 'Nicaragua · Alabanza en vivo',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2026-12/ministerio-radial-emanuel-nicaragua.png',
    streamUrl: 'https://stream.zeno.fm/cflnz9hkyllvv',
  },
  {
    id: 'rad-filipenses',
    title: 'Filipenses Radio El Salvador',
    artist: 'El Salvador · Música y evangelio',
    album: 'Emisora en vivo',
    artwork: 'https://radioscristianasdelmundo.com/sites/default/files/2022-07/filipenses-radio-el-salvador.png',
    streamUrl: 'https://stream.zeno.fm/4d8tqkhwe5zuv',
  },
];

const FALLBACK_TRACKS: Track[] = [
  {
    id: 'fb-1',
    title: 'MusiChris Mix',
    artist: 'Éxitos del Momento',
    album: 'Selección Diaria',
    artwork: './icon.svg',
  },
  {
    id: 'fb-2',
    title: 'Top Latino',
    artist: 'Tendencias 2025',
    album: 'Selección Diaria',
    artwork: './icon.svg',
  },
];

const ORACLE_AUDIO_BRIDGE = 'https://audio.butaca7.duckdns.org:8085';

const SILENT_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function isAppleTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { signal: controller.signal }).finally(() =>
    clearTimeout(timer)
  );
}

async function searchItunes(query: string): Promise<Track[]> {
  const mapResults = (results: any[]): Track[] =>
    (results || []).map((item: any) => ({
      id: String(item.trackId),
      title: item.trackName,
      artist: item.artistName,
      album: item.collectionName || 'Sencillo',
      artwork: (item.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
      previewUrl: item.previewUrl,
      durationMs: item.trackTimeMillis,
    }));

  const path = `/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=20`;

  // 1. Try local Vite proxy only in local dev
  if (
    window.location.hostname === 'localhost' ||
    window.location.hostname.startsWith('192.168.')
  ) {
    try {
      const res = await fetchWithTimeout(`/api/itunes${path}`, 5000);
      if (res.ok) {
        const data = await res.json();
        return mapResults(data.results);
      }
    } catch {
      // fallback below
    }
  }

  // 2. Try direct HTTPS fetch
  try {
    const direct = await fetchWithTimeout(`https://itunes.apple.com${path}`, 6000);
    if (direct.ok) {
      const data = await direct.json();
      return mapResults(data.results);
    }
  } catch {
    // fallback below
  }

  // 3. Fallback via Oracle search proxy (solves iOS Safari blockers)
  const viaOracle = await fetchWithTimeout(
    `${ORACLE_AUDIO_BRIDGE}/search-music?q=${encodeURIComponent(query)}`,
    8000
  );
  if (!viaOracle.ok) throw new Error('No se pudo conectar con el buscador');
  const data = await viaOracle.json();
  return mapResults(data.results);
}

function BrandBadge() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '5px 12px 5px 6px',
        borderRadius: 999,
        background: 'rgba(28, 28, 30, 0.85)',
        border: '0.5px solid rgba(255, 255, 255, 0.16)',
        backdropFilter: 'blur(12px)',
      }}
    >
      <img
        src="./icon.svg"
        alt="MusiChris"
        style={{ width: 24, height: 24, borderRadius: 6 }}
      />
      <span
        style={{
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: '-0.01em',
          background: 'linear-gradient(90deg, #ffffff 0%, #ffb3c1 100%)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
        }}
      >
        MusiChris
      </span>
    </div>
  );
}

// Toggle to true when future user/password accounts are enabled
const AUTH_REQUIRED = false;

function EntryScreen({
  leaving,
  onAuthComplete,
}: {
  leaving: boolean;
  onAuthComplete?: () => void;
}) {
  const [tapped, setTapped] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const handleLogoTap = () => {
    setTapped(true);
    window.setTimeout(() => setTapped(false), 620);
  };

  return (
    <div
      className={`entry-screen ${leaving ? 'is-leaving' : ''}`}
      role="dialog"
      aria-label="Bienvenida a MusiChris"
    >
      <div className={`entry-logo-wrap ${tapped ? 'is-tapped' : ''}`}>
        <div className="entry-bass-halo" aria-hidden="true" />
        <button
          type="button"
          className={`entry-logo-btn ${tapped ? 'is-tapped' : ''}`}
          onClick={handleLogoTap}
          aria-label="MusiChris"
        >
          <div className="entry-ring-outer" aria-hidden="true" />
          <div className="entry-ring-inner" aria-hidden="true" />
          <div className="entry-eq-bar entry-eq-1" aria-hidden="true" />
          <div className="entry-eq-bar entry-eq-2" aria-hidden="true" />
          <div className="entry-eq-bar entry-eq-3" aria-hidden="true" />
          <div className="entry-eq-bar entry-eq-4" aria-hidden="true" />
          <div className="entry-prism-wrap" aria-hidden="true">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 512 512"
              style={{ width: '100%', height: '100%', display: 'block' }}
            >
              <defs>
                <linearGradient id="entryCrimson" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#ff3b6b" />
                  <stop offset="50%" stopColor="#fa243c" />
                  <stop offset="100%" stopColor="#ff7a59" />
                </linearGradient>
                <linearGradient id="entryPearl" x1="0" y1="0" x2="0.8" y2="1">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="68%" stopColor="#f6e9ed" />
                  <stop offset="100%" stopColor="#ffd0da" />
                </linearGradient>
                <linearGradient id="entryFacet" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="rgba(255,45,85,0.10)" />
                  <stop offset="100%" stopColor="rgba(255,45,85,0.28)" />
                </linearGradient>
              </defs>
              <path
                d="M214 158 C214 141 233 131 248 140 L348 200 C366 211 366 239 348 250 L248 310 C233 319 214 309 214 292 Z"
                fill="url(#entryPearl)"
              />
              <path d="M235 175 L326 225 L235 275 Z" fill="url(#entryFacet)" />
              <circle cx="218" cy="304" r="26" fill="url(#entryCrimson)" />
              <circle cx="211" cy="297" r="7.5" fill="rgba(255,255,255,0.48)" />
            </svg>
          </div>
        </button>
      </div>

      <h1 className="entry-title">MusiChris</h1>
      <p className="entry-subtitle">Tu universo musical</p>

      {AUTH_REQUIRED ? (
        <form
          className="entry-auth-slot"
          onSubmit={(e) => {
            e.preventDefault();
            onAuthComplete?.();
          }}
        >
          <input
            type="text"
            className="modal-input"
            style={{ marginBottom: 10 }}
            placeholder="Usuario"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
          />
          <input
            type="password"
            className="modal-input"
            placeholder="Contraseña"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          <button
            type="submit"
            className="modal-btn confirm"
            style={{ width: '100%', marginTop: 12 }}
          >
            Entrar
          </button>
        </form>
      ) : (
        <div className="quiet-orb-wrap" aria-label="Cargando">
          <div className="quiet-orb-halo" />
          <div className="quiet-orb-ring" />
          <div className="quiet-orb-core">
            <div className="quiet-orb-arc" />
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [entryVisible, setEntryVisible] = useState(true);
  const [entryLeaving, setEntryLeaving] = useState(false);
  const [tab, setTab] = useState<TabId>('home');
  const [christianRadioView, setChristianRadioView] = useState(false);
  const [radioFilter, setRadioFilter] = useState('');
  const [libSection, setLibSection] = useState<LibrarySection>('menu');
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null);
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [playlistFilter, setPlaylistFilter] = useState('');
  const [playlistTrackFilter, setPlaylistTrackFilter] = useState('');
  const [editingPlaylist, setEditingPlaylist] = useState(false);
  const [reorderingPlaylists, setReorderingPlaylists] = useState(false);
  const [playlistsMenuOpen, setPlaylistsMenuOpen] = useState(false);
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [playlistDialog, setPlaylistDialog] = useState<
    | { mode: 'create'; value: string }
    | { mode: 'create-with-track'; value: string; track: Track }
    | { mode: 'rename'; playlistId: string; value: string }
    | { mode: 'import-apple'; value: string }
    | { mode: 'delete'; playlistId: string; name: string }
    | { mode: 'restore-backup'; playlists?: Playlist[]; favorites?: Track[]; fileName: string }
    | null
  >(null);
  const [songMenuTrack, setSongMenuTrack] = useState<Track | null>(null);
  const [songMenuMode, setSongMenuMode] = useState<'actions' | 'playlists' | 'credits'>('actions');
  const [importingApple, setImportingApple] = useState(false);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [featuredTracks, setFeaturedTracks] = useState<Track[]>(FALLBACK_TRACKS);
  const [homeTracks, setHomeTracks] = useState<Track[]>([]);
  const [homeLoading, setHomeLoading] = useState(false);
  const [homeError, setHomeError] = useState(false);

  const [favorites, setFavorites] = useState<Track[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('mct_favorites') || '[]');
    } catch {
      return [];
    }
  });

  const [recent, setRecent] = useState<Track[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('mct_recent') || '[]');
    } catch {
      return [];
    }
  });

  const [playlists, setPlaylists] = useState<Playlist[]>(() => {
    try {
      const parsed: Playlist[] = JSON.parse(
        localStorage.getItem('mct_playlists') || '[]'
      );
      return parsed.filter(
        (p) => !(p.name.startsWith('http') && p.tracks.length === 0)
      );
    } catch {
      return [];
    }
  });
  const [pinnedItems, setPinnedItems] = useState<PinnedItem[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('mct_pinned_items') || '[]');
      return Array.isArray(saved) ? saved.slice(0, 6) : [];
    } catch {
      return [];
    }
  });
  const [geoFavStations, setGeoFavStations] = useState<GeoRadioFav[]>(() =>
    readGeoRadioFavorites()
  );
  const [dailyDevotional, setDailyDevotional] = useState<Track | null>(
    () => readCachedDailyDevotional()?.track || null
  );
  const [isTvMode] = useState<boolean>(() => detectTvMode());
  const [tvHeroIdx, setTvHeroIdx] = useState(0);
  const [syncProfile, setSyncProfile] = useState<string>(() => {
    try {
      return localStorage.getItem(SYNC_PROFILE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [syncInput, setSyncInput] = useState<string>(() => {
    try {
      return localStorage.getItem(SYNC_PROFILE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [syncStatus, setSyncStatus] = useState<string>('');
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const syncReadyRef = useRef(false);
  const skipNextAutoPushRef = useRef(false);

  const updateGeoFavStations = (next: TvGeoFav[]) => {
    setGeoFavStations(next);
    try {
      localStorage.setItem('neon_fav_stations', JSON.stringify(next));
    } catch {}
  };

  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [playNonce, setPlayNonce] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [slowBuffer, setSlowBuffer] = useState(false);
  const [playerNotice, setPlayerNotice] = useState<string | null>(null);
  const [fullPlayerOpen, setFullPlayerOpen] = useState(false);
  const [fullPlayerDragY, setFullPlayerDragY] = useState(0);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [shuffleOn, setShuffleOn] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('all');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);

  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  const activeDeckRef = useRef<'A' | 'B'>('A');
  const crossfadingRef = useRef<boolean>(false);
  const crossfadeTimerRef = useRef<number | null>(null);
  const alreadyPlayingIdRef = useRef<string | null>(null);
  const expectedStreamUrlRef = useRef<string | null>(null);
  const autoAdvanceRef = useRef<boolean>(false);
  const consecutiveErrorsRef = useRef<number>(0);
  const saveQueueRef = useRef<boolean>(false);
  const playingPlaylistIdRef = useRef<string | null>(null);
  const warmedNextKeyRef = useRef<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const skipSearchDebounceRef = useRef<boolean>(false);
  const searchReqIdRef = useRef<number>(0);
  const fullPlayerTouchStartYRef = useRef<number | null>(null);
  const shuffleRef = useRef<boolean>(false);
  shuffleRef.current = shuffleOn;
  const repeatModeRef = useRef<'off' | 'all' | 'one'>('all');
  repeatModeRef.current = repeatMode;
  const queueStateRef = useRef<{ queue: Track[]; currentIndex: number }>({
    queue: [],
    currentIndex: -1,
  });
  queueStateRef.current = { queue, currentIndex };
  const playPrevRef = useRef<() => void>(() => {});
  const playNextRef = useRef<() => void>(() => {});
  const togglePlayRef = useRef<() => void>(() => {});
  const currentTrack = currentIndex >= 0 ? queue[currentIndex] : null;

  const getActiveAudio = () =>
    activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
  const getStandbyAudio = () =>
    activeDeckRef.current === 'A' ? deckBRef.current : deckARef.current;

  const ensurePlaybackAudioSession = () => {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {}
  };

  const syncMediaPositionState = (audio: HTMLAudioElement, rateOverride?: number) => {
    const { queue: q, currentIndex: idx } = queueStateRef.current;
    const curTrack = idx >= 0 ? q[idx] : null;
    if (
      !curTrack ||
      curTrack.streamUrl ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }
    const dur = audio.duration;
    const pos = audio.currentTime;
    if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(pos) || pos < 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: dur,
        playbackRate:
          typeof rateOverride === 'number'
            ? rateOverride
            : audio.paused
              ? 0
              : audio.playbackRate || 1,
        position: Math.min(pos, dur),
      });
    } catch {}
  };

  const handleArtError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.dataset.fallbackApplied) return;
    img.dataset.fallbackApplied = '1';
    img.src = './icon.svg';
  };

  const pushRecent = (track: Track) => {
    if (track.streamUrl) return;
    setRecent((prev) =>
      [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 15)
    );
  };

  const showNotice = (msg: string, ms = 4000) => {
    if (noticeTimerRef.current !== null) {
      clearTimeout(noticeTimerRef.current);
    }
    setPlayerNotice(msg);
    noticeTimerRef.current = window.setTimeout(() => {
      setPlayerNotice(null);
      noticeTimerRef.current = null;
    }, ms);
  };

  const updatePlaylists = (updater: (prev: Playlist[]) => Playlist[]) => {
    setPlaylists((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem('mct_playlists', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const isPinned = (kind: 'playlist' | 'radio', id: string) =>
    pinnedItems.some((item) => item.kind === kind && item.id === id);

  const removeGeoFavStation = (stationuuid: string, label: string) => {
    setGeoFavStations((prev) => {
      const next = prev.filter((s) => s.stationuuid !== stationuuid);
      try {
        localStorage.setItem('neon_fav_stations', JSON.stringify(next));
      } catch {}
      showNotice(`"${label}" quitada de favoritas de GeoRadio`);
      return next;
    });
  };

  const togglePinItem = (kind: 'playlist' | 'radio', id: string, label: string) => {
    setPinnedItems((prev) => {
      const exists = prev.some((item) => item.kind === kind && item.id === id);
      let next: PinnedItem[];
      if (exists) {
        next = prev.filter((item) => !(item.kind === kind && item.id === id));
        showNotice(`"${label}" desfijada de Biblioteca`);
      } else if (prev.length >= 6) {
        showNotice('Puedes fijar hasta 6 elementos. Desfija uno primero.');
        return prev;
      } else {
        next = [...prev, { kind, id }];
        showNotice(`"${label}" fijada en Biblioteca`);
      }
      try {
        localStorage.setItem('mct_pinned_items', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    try {
      localStorage.setItem('mct_favorites', JSON.stringify(favorites));
    } catch {}
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem('mct_recent', JSON.stringify(recent));
    } catch {}
  }, [recent]);

  useEffect(() => {
    try {
      localStorage.setItem('mct_playlists', JSON.stringify(playlists));
    } catch {}
  }, [playlists]);

  useEffect(() => {
    if (!selectedPlaylistId) return;
    const pl = playlists.find((p) => p.id === selectedPlaylistId);
    if (!pl || pl.tracks.length === 0) return;
    fetch(`${ORACLE_AUDIO_BRIDGE}/warm-playlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        queries: pl.tracks.slice(0, 4).map((t) => `${t.title} ${t.artist} audio`),
      }),
    }).catch(() => {});
  }, [selectedPlaylistId]);

  useEffect(() => {
    ensurePlaybackAudioSession();
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      return;
    }
    const getCurrentBundle = () => {
      const el = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]');
      return el?.getAttribute('src')?.match(/index-[^"']+\.js/)?.[0] || null;
    };
    const checkForUpdate = () => {
      const current = getCurrentBundle();
      if (!current) return;
      fetch(`./index.html?t=${Date.now()}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.text() : ''))
        .then((html) => {
          const latest = html.match(/index-[^"']+\.js/)?.[0] || null;
          if (latest && latest !== current) {
            setUpdateAvailable(true);
          }
        })
        .catch(() => {});
    };
    const onVis = () => {
      if (!document.hidden) checkForUpdate();
    };
    const initialTimer = window.setTimeout(checkForUpdate, 3500);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearTimeout(initialTimer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (playlistDialog) {
          setPlaylistDialog(null);
        } else if (songMenuTrack) {
          setSongMenuTrack(null);
        } else if (queueOpen) {
          setQueueOpen(false);
        } else if (playlistMenuOpen) {
          setPlaylistMenuOpen(false);
        } else if (playlistsMenuOpen) {
          setPlaylistsMenuOpen(false);
        } else if (fullPlayerOpen) {
          setFullPlayerOpen(false);
        }
        return;
      }

      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          tag === 'button' ||
          target?.isContentEditable
        ) {
          return;
        }
        if (queueStateRef.current.currentIndex >= 0) {
          e.preventDefault();
          togglePlayRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    playlistDialog,
    songMenuTrack,
    queueOpen,
    playlistMenuOpen,
    playlistsMenuOpen,
    fullPlayerOpen,
  ]);

  useEffect(() => {
    if (AUTH_REQUIRED) return;
    const leaveTimer = window.setTimeout(() => {
      setEntryLeaving(true);
    }, 2200);
    const hideTimer = window.setTimeout(() => {
      setEntryVisible(false);
    }, 2620);
    return () => {
      clearTimeout(leaveTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  const loadHomeSuggestions = (forceFeatured = false) => {
    setHomeLoading(true);
    setHomeError(false);

    const TWO_HOURS = 2 * 60 * 60 * 1000;
    let featuredPromise: Promise<boolean> = Promise.resolve(true);
    try {
      const saved = JSON.parse(localStorage.getItem('mct_featured_cache') || 'null');
      if (
        !forceFeatured &&
        saved &&
        Date.now() - saved.ts < TWO_HOURS &&
        Array.isArray(saved.tracks) &&
        saved.tracks.length > 0
      ) {
        setFeaturedTracks(saved.tracks);
      } else {
        const prevPool = saved?.pool || '';
        const candidates = FEATURED_POOLS.filter((p) => p !== prevPool);
        const pick1 = candidates[Math.floor(Math.random() * candidates.length)];
        featuredPromise = searchItunes(pick1)
          .then((tracks) => {
            if (tracks.length > 0) {
              const shuffled = [...tracks].sort(() => Math.random() - 0.5).slice(0, 6);
              setFeaturedTracks(shuffled);
              localStorage.setItem(
                'mct_featured_cache',
                JSON.stringify({ ts: Date.now(), pool: pick1, tracks: shuffled })
              );
            }
            return true;
          })
          .catch(() => false);
      }
    } catch {}

    const pick2 = FEATURED_POOLS[Math.floor(Math.random() * FEATURED_POOLS.length)];
    const homePromise = searchItunes(pick2)
      .then((tracks) => {
        setHomeTracks([...tracks].sort(() => Math.random() - 0.5).slice(0, 10));
        return true;
      })
      .catch(() => false);

    Promise.all([featuredPromise, homePromise]).then(([okFeatured, okHome]) => {
      setHomeLoading(false);
      if (!okFeatured && !okHome) setHomeError(true);
    });
  };

  useEffect(() => {
    const shareId = new URLSearchParams(window.location.search).get('playlist');
    if (shareId) {
      fetch(`${ORACLE_AUDIO_BRIDGE}/share-playlist?id=${encodeURIComponent(shareId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.name && Array.isArray(data.tracks)) {
            const newId = `shared-${shareId}-${Date.now()}`;
            setPlaylists((prev) => [
              { id: newId, name: data.name, tracks: data.tracks },
              ...prev,
            ]);
            setTab('library');
            setLibSection('playlists');
            setSelectedPlaylistId(newId);
            window.history.replaceState({}, '', window.location.pathname);
          }
        })
        .catch(() => {});
    }

    loadHomeSuggestions(false);
  }, []);

  useEffect(() => {
    if (tab !== 'search') return;
    if (skipSearchDebounceRef.current) {
      skipSearchDebounceRef.current = false;
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      runSearch(trimmed);
    }, 450);
    return () => clearTimeout(timer);
  }, [query, tab]);

  const clearCrossfade = () => {
    if (crossfadeTimerRef.current !== null) {
      clearInterval(crossfadeTimerRef.current);
      crossfadeTimerRef.current = null;
    }
    crossfadingRef.current = false;
  };

  const buildStreamUrl = (track: Track, save = saveQueueRef.current) => {
    if (track.streamUrl) return track.streamUrl;
    const queryStr = `${track.title} ${track.artist} audio`;
    const durSec = track.durationMs ? Math.round(track.durationMs / 1000) : 0;
    return `${ORACLE_AUDIO_BRIDGE}/stream?q=${encodeURIComponent(queryStr)}${
      durSec > 0 ? `&dur=${durSec}` : ''
    }&fmt=lc${save ? '&save=1' : ''}`;
  };

  const pinTrackOnOracle = (track: Track) => {
    const q = `${track.title} ${track.artist} audio`;
    fetch(`${ORACLE_AUDIO_BRIDGE}/pin-track?q=${encodeURIComponent(q)}`).catch(
      () => {}
    );
  };

  useEffect(() => {
    const activeAudio = getActiveAudio();
    if (!currentTrack || !activeAudio) return;
    let cancelled = false;
    const streamUrl = buildStreamUrl(currentTrack);
    const trackKey = `${currentTrack.id}:${currentIndex}`;

    let loadTimeout: number | null = null;

    if (
      alreadyPlayingIdRef.current === trackKey ||
      alreadyPlayingIdRef.current === currentTrack.id
    ) {
      alreadyPlayingIdRef.current = null;
      const alreadyReady =
        expectedStreamUrlRef.current === streamUrl &&
        activeAudio.readyState >= 3 &&
        !activeAudio.paused;
      if (activeAudio.paused && !activeAudio.error) {
        activeAudio.play().catch(() => {});
      }
      setIsBuffering(!alreadyReady && activeAudio.readyState < 3);
      if (alreadyReady) {
        setIsPlaying(true);
      }
    } else {
      clearCrossfade();
      const standby = getStandbyAudio();
      if (standby) {
        standby.pause();
        standby.volume = 0;
      }
      activeAudio.volume = 1;
      setIsBuffering(true);
      if (!autoAdvanceRef.current) {
        setIsPlaying(false);
      }
      setCurrentTime(0);
      setDuration(0);

      if (activeAudio.src !== streamUrl) {
        activeAudio.src = streamUrl;
      }
      expectedStreamUrlRef.current = streamUrl;
      activeAudio
        .play()
        .then(() => {
          if (!cancelled) {
            setIsPlaying(true);
            setIsBuffering(false);
          }
        })
        .catch(() => {
          if (!cancelled) setIsBuffering(false);
        });
    }

    loadTimeout = window.setTimeout(() => {
      if (!cancelled) setIsBuffering(false);
    }, 25000);

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork: [{ src: currentTrack.artwork, sizes: '512x512', type: 'image/jpeg' }],
      });
      navigator.mediaSession.setActionHandler('play', () => {
        ensurePlaybackAudioSession();
        const audio = getActiveAudio();
        if (!audio) return;
        const { queue: q, currentIndex: idx } = queueStateRef.current;
        const track = idx >= 0 ? q[idx] : null;
        const resumeAt = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
        audio.muted = false;
        audio.volume = 1;
        if (
          track &&
          (audio.error || !audio.src || audio.src.startsWith('data:') || audio.networkState === 3)
        ) {
          const url = buildStreamUrl(track);
          expectedStreamUrlRef.current = url;
          audio.src = url;
          audio.load();
          if (resumeAt > 0 && !track.streamUrl) {
            audio.addEventListener(
              'loadedmetadata',
              () => {
                try {
                  audio.currentTime = resumeAt;
                } catch {}
              },
              { once: true }
            );
          }
        }
        audio
          .play()
          .then(() => {
            setIsPlaying(true);
            setIsBuffering(false);
            if ('mediaSession' in navigator) {
              navigator.mediaSession.playbackState = 'playing';
            }
            syncMediaPositionState(audio, audio.playbackRate || 1);
          })
          .catch(() => {
            setIsBuffering(false);
          });
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        autoAdvanceRef.current = false;
        const audio = getActiveAudio();
        if (audio) {
          audio.pause();
          syncMediaPositionState(audio, 0);
        }
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'paused';
        }
        setIsPlaying(false);
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => playPrevRef.current());
      navigator.mediaSession.setActionHandler('nexttrack', () => playNextRef.current());
      try {
        navigator.mediaSession.setActionHandler('seekbackward', null);
        navigator.mediaSession.setActionHandler('seekforward', null);
        navigator.mediaSession.setActionHandler('seekto', null);
      } catch {}
    }

    return () => {
      cancelled = true;
      if (loadTimeout !== null) clearTimeout(loadTimeout);
    };
  }, [currentTrack?.id, currentIndex, playNonce]);

  useEffect(() => {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState =
        isPlaying || (isBuffering && autoAdvanceRef.current)
          ? 'playing'
          : 'paused';
    }
  }, [isPlaying, isBuffering]);

  useEffect(() => {
    if (!isBuffering || !currentTrack || currentTrack.streamUrl) {
      setSlowBuffer(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowBuffer(true), 2500);
    return () => clearTimeout(timer);
  }, [isBuffering, currentTrack?.id, currentTrack?.streamUrl]);

  // Always start from the very top when switching tabs or opening any sub-view
  useEffect(() => {
    const resetScroll = () => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    resetScroll();
    const raf = window.requestAnimationFrame(resetScroll);
    return () => window.cancelAnimationFrame(raf);
  }, [tab, libSection, christianRadioView, selectedPlaylistId, selectedArtist, selectedAlbum]);

  useEffect(() => {
    if (tab === 'library') {
      setGeoFavStations(readGeoRadioFavorites());
    }
    // On mobile/non-TV, entering Radio opens the external GeoRadio iframe so pause MusiChris audio.
    // On TV mode, Radio is native inside MusiChris and shares the same audio player.
    if (tab !== 'radio' || isTvMode) return;
    clearCrossfade();
    autoAdvanceRef.current = false;
    deckARef.current?.pause();
    deckBRef.current?.pause();
    setIsPlaying(false);
    setIsBuffering(false);
  }, [tab, isTvMode]);

  useEffect(() => {
    const today = getLocalDateStamp();
    const cached = readCachedDailyDevotional();
    if (cached && cached.date === today) {
      setDailyDevotional(cached.track);
      return;
    }

    let cancelled = false;
    fetch(EN_CONTACTO_RSS_URL)
      .then((res) => (res.ok ? res.text() : ''))
      .then((xml) => {
        if (!xml || cancelled) return;
        const doc = new DOMParser().parseFromString(xml, 'text/xml');
        const channel = doc.querySelector('channel');
        const item = channel?.querySelector('item');
        if (!item) return;
        const mp3Url = item.querySelector('enclosure')?.getAttribute('url') || '';
        if (!mp3Url) return;
        const rawTitle = (item.querySelector('title')?.textContent || '').trim();
        const pubDate = item.querySelector('pubDate')?.textContent || '';
        const durSec = Number(
          item.getElementsByTagName('itunes:duration')[0]?.textContent || 0
        );
        const itemImg =
          item.getElementsByTagName('itunes:image')[0]?.getAttribute('href') ||
          channel?.getElementsByTagName('itunes:image')[0]?.getAttribute('href') ||
          '';
        const shortDate = formatSpanishShortDate(pubDate);
        const track: Track = {
          id: 'devocional-en-contacto-hoy',
          title: 'Devocional del día',
          artist: rawTitle
            ? `${rawTitle} · En Contacto (${shortDate})`
            : `Ministerios En Contacto (${shortDate})`,
          album: 'En Contacto · Hoy',
          artwork: toMediumOmnyArt(itemImg),
          streamUrl: mp3Url,
          durationMs: durSec > 0 ? durSec * 1000 : undefined,
          isDailyEpisode: true,
        };
        try {
          localStorage.setItem(
            DAILY_DEVOTIONAL_CACHE_KEY,
            JSON.stringify({ date: today, track })
          );
        } catch {}
        if (!cancelled) setDailyDevotional(track);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const applyCloudSnapshot = (snap: {
    playlists?: Playlist[];
    favorites?: Track[];
    pinnedItems?: PinnedItem[];
    geoFavs?: GeoRadioFav[];
    updatedAt?: number;
  }) => {
    skipNextAutoPushRef.current = true;
    const nextPlaylists = Array.isArray(snap.playlists) ? snap.playlists : [];
    const nextFavorites = Array.isArray(snap.favorites) ? snap.favorites : [];
    const nextPinned = Array.isArray(snap.pinnedItems) ? snap.pinnedItems.slice(0, 6) : [];
    const nextGeo = Array.isArray(snap.geoFavs) ? snap.geoFavs : [];
    setPlaylists(nextPlaylists);
    setFavorites(nextFavorites);
    setPinnedItems(nextPinned);
    setGeoFavStations(nextGeo);
    try {
      localStorage.setItem('mct_playlists', JSON.stringify(nextPlaylists));
      localStorage.setItem('mct_favorites', JSON.stringify(nextFavorites));
      localStorage.setItem('mct_pinned_items', JSON.stringify(nextPinned));
      localStorage.setItem('neon_fav_stations', JSON.stringify(nextGeo));
    } catch {}
    setSyncStatus(
      `Restaurado · ${nextPlaylists.length} playlists${snap.updatedAt ? ` (${formatSyncTime(snap.updatedAt)})` : ''}`
    );
  };

  const pushCloudBackup = async (rawKey?: string, silent = false) => {
    const key = normalizeSyncKey(rawKey ?? syncProfile);
    if (key.length < 2) {
      if (!silent) showNotice('Escribe un nombre de al menos 2 letras o números.');
      return false;
    }
    if (!silent) setSyncBusy(true);
    try {
      const res = await fetch(
        `${ORACLE_AUDIO_BRIDGE}/user-backup?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            playlists,
            favorites,
            pinnedItems,
            geoFavs: geoFavStations,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        if (!silent) showNotice(data?.error || 'No se pudo guardar en la nube.');
        setSyncStatus('Error al guardar en la nube');
        return false;
      }
      setSyncProfile(key);
      setSyncInput(key);
      try {
        localStorage.setItem(SYNC_PROFILE_KEY, key);
      } catch {}
      syncReadyRef.current = true;
      setSyncStatus(`Sincronizado · ${formatSyncTime(data.updatedAt || Date.now())}`);
      if (!silent) {
        showNotice(`Respaldo guardado en "${key}" (${playlists.length} playlists).`);
      }
      return true;
    } catch {
      setSyncStatus('Sin conexión con Oracle');
      if (!silent) showNotice('No se pudo conectar con Oracle.');
      return false;
    } finally {
      if (!silent) setSyncBusy(false);
    }
  };

  const pullCloudBackup = async (
    rawKey?: string,
    mode: 'connect' | 'restore' = 'restore'
  ) => {
    const key = normalizeSyncKey(rawKey ?? syncInput ?? syncProfile);
    if (key.length < 2) {
      showNotice('Escribe un nombre de al menos 2 letras o números.');
      return;
    }
    setSyncBusy(true);
    try {
      const res = await fetch(
        `${ORACLE_AUDIO_BRIDGE}/user-backup?key=${encodeURIComponent(key)}`
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.ok) {
        showNotice(payload?.error || 'No se pudo consultar la nube.');
        return;
      }

      setSyncProfile(key);
      setSyncInput(key);
      try {
        localStorage.setItem(SYNC_PROFILE_KEY, key);
      } catch {}

      const localHasData = playlists.length > 0 || favorites.length > 0;
      if (payload.exists && payload.data) {
        const cloudPls = Array.isArray(payload.data.playlists)
          ? payload.data.playlists.length
          : 0;
        const cloudFavs = Array.isArray(payload.data.favorites)
          ? payload.data.favorites.length
          : 0;

        if (mode === 'restore' || !localHasData) {
          applyCloudSnapshot(payload.data);
          syncReadyRef.current = true;
          showNotice(`¡Restaurado desde "${key}" (${cloudPls} playlists)!`);
        } else {
          syncReadyRef.current = true;
          setSyncStatus(`Conectado · nube tiene ${cloudPls} playlists y ${cloudFavs} favoritas`);
          showNotice(
            `Perfil "${key}" conectado. Pulsa "Restaurar" o "Guardar ahora".`,
            4000
          );
        }
      } else {
        // No cloud backup yet for this key -> upload local snapshot right away
        await pushCloudBackup(key, true);
        showNotice(`Perfil "${key}" activado y respaldado automáticamente.`);
      }
    } catch {
      showNotice('No se pudo conectar con Oracle.');
    } finally {
      setSyncBusy(false);
    }
  };

  const disconnectCloudSync = () => {
    setSyncProfile('');
    setSyncStatus('');
    syncReadyRef.current = false;
    try {
      localStorage.removeItem(SYNC_PROFILE_KEY);
    } catch {}
    showNotice('Sincronización en la nube desactivada en este dispositivo.');
  };

  // Safe initial sync check on startup if user already linked a profile
  useEffect(() => {
    if (!syncProfile) return;
    const localEmpty =
      playlists.length === 0 &&
      favorites.length === 0 &&
      geoFavStations.length === 0;
    if (!localEmpty) {
      syncReadyRef.current = true;
      setSyncStatus(`Respaldo activo (${syncProfile})`);
      return;
    }
    let cancelled = false;
    fetch(
      `${ORACLE_AUDIO_BRIDGE}/user-backup?key=${encodeURIComponent(syncProfile)}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((payload) => {
        if (cancelled) return;
        if (payload?.ok && payload.exists && payload.data) {
          applyCloudSnapshot(payload.data);
          syncReadyRef.current = true;
        } else if (payload?.ok) {
          syncReadyRef.current = true;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-backup changes silently to Oracle whenever profile is connected & ready
  useEffect(() => {
    if (!syncProfile || !syncReadyRef.current) return;
    if (skipNextAutoPushRef.current) {
      skipNextAutoPushRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      pushCloudBackup(syncProfile, true);
    }, 2500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlists, favorites, pinnedItems, geoFavStations, syncProfile]);

  useEffect(() => {
    const syncGeoFavs = () => setGeoFavStations(readGeoRadioFavorites());
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'neon_fav_stations' || e.key === null) syncGeoFavs();
    };
    const onVis = () => {
      if (!document.hidden) syncGeoFavs();
    };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const canRunCrossfade = () => {
    if (typeof document !== 'undefined' && document.hidden) return false;
    if (isAppleTouchDevice()) return false;
    return queueStateRef.current.queue.length > 1;
  };

  const advanceQueue = (delta: 1 | -1, isAuto = false) => {
    const { queue: q, currentIndex: idx } = queueStateRef.current;
    if (q.length === 0) return;

    clearCrossfade();

    const baseIdx = idx >= 0 ? idx : 0;
    const active = getActiveAudio();
    const standby = getStandbyAudio();

    if (
      isAuto &&
      delta === 1 &&
      repeatModeRef.current === 'one' &&
      !q[baseIdx]?.streamUrl &&
      active
    ) {
      autoAdvanceRef.current = true;
      setCurrentTime(0);
      active.currentTime = 0;
      active.volume = 1;
      active
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsBuffering(false);
        })
        .catch(() => {});
      return;
    }

    if (
      isAuto &&
      delta === 1 &&
      repeatModeRef.current === 'off' &&
      !shuffleRef.current &&
      baseIdx === q.length - 1
    ) {
      autoAdvanceRef.current = false;
      setIsPlaying(false);
      setIsBuffering(false);
      return;
    }

    let nextIdx = (baseIdx + delta + q.length) % q.length;
    if (delta === 1 && shuffleRef.current && q.length > 1) {
      let rand = baseIdx;
      while (rand === baseIdx) {
        rand = Math.floor(Math.random() * q.length);
      }
      nextIdx = rand;
    }
    const nextTrack = q[nextIdx];
    if (!nextTrack) return;

    if (standby && !standby.paused) {
      standby.pause();
      standby.volume = 0;
    }

    const streamUrl = buildStreamUrl(nextTrack);
    autoAdvanceRef.current = isAuto;
    expectedStreamUrlRef.current = streamUrl;
    alreadyPlayingIdRef.current = `${nextTrack.id}:${nextIdx}`;

    setCurrentTime(0);
    setDuration(0);
    setIsBuffering(true);
    if (!isAuto) setIsPlaying(false);

    if (active) {
      active.src = streamUrl;
      active.volume = 1;
      active.play().catch(() => {});
    }

    setCurrentIndex(nextIdx);
    setPlayNonce((n) => n + 1);
    pushRecent(nextTrack);
  };

  const jumpToQueueIndex = (targetIdx: number) => {
    const { queue: q } = queueStateRef.current;
    const nextTrack = q[targetIdx];
    if (!nextTrack) return;

    clearCrossfade();
    const active = getActiveAudio();
    const standby = getStandbyAudio();
    if (standby && !standby.paused) {
      standby.pause();
      standby.volume = 0;
    }

    const streamUrl = buildStreamUrl(nextTrack);
    autoAdvanceRef.current = false;
    expectedStreamUrlRef.current = streamUrl;
    alreadyPlayingIdRef.current = `${nextTrack.id}:${targetIdx}`;
    setCurrentTime(0);
    setDuration(0);
    setIsBuffering(true);
    setIsPlaying(false);
    if (active) {
      active.src = streamUrl;
      active.volume = 1;
      active.play().catch(() => {});
    }
    setCurrentIndex(targetIdx);
    setPlayNonce((n) => n + 1);
    setQueueOpen(false);
    pushRecent(nextTrack);
  };

  const startCrossfadeToNext = () => {
    if (crossfadingRef.current || !canRunCrossfade()) return;
    const { queue: q, currentIndex: idx } = queueStateRef.current;
    if (q.length <= 1) return;
    const active = getActiveAudio();
    const standby = getStandbyAudio();
    if (!active || !standby) return;

    const nextIdx = (idx + 1) % q.length;
    const nextTrack = q[nextIdx];
    if (!nextTrack) return;

    crossfadingRef.current = true;
    const nextUrl = buildStreamUrl(nextTrack);
    standby.src = nextUrl;
    standby.volume = 0;
    standby.play().catch(() => {});

    const steps = 35; // 7 seconds at 200ms per step
    let step = 0;
    crossfadeTimerRef.current = window.setInterval(() => {
      if (document.hidden) {
        clearCrossfade();
        active.volume = 1;
        standby.pause();
        standby.volume = 0;
        return;
      }

      step += 1;
      const ratio = Math.min(1, step / steps);
      try {
        standby.volume = ratio;
        active.volume = Math.max(0, 1 - ratio);
      } catch {}

      if (step >= steps) {
        clearCrossfade();
        if (standby.paused || standby.readyState < 2) {
          active.volume = 1;
          standby.pause();
          standby.volume = 0;
          return;
        }
        active.pause();
        active.volume = 1;
        standby.volume = 1;
        activeDeckRef.current = activeDeckRef.current === 'A' ? 'B' : 'A';
        expectedStreamUrlRef.current = nextUrl;
        alreadyPlayingIdRef.current = `${nextTrack.id}:${nextIdx}`;
        setCurrentIndex(nextIdx);
        pushRecent(nextTrack);
      }
    }, 200);
  };

  const stopPlaybackCompletely = () => {
    clearCrossfade();
    autoAdvanceRef.current = false;
    expectedStreamUrlRef.current = null;
    alreadyPlayingIdRef.current = null;
    playingPlaylistIdRef.current = null;
    warmedNextKeyRef.current = null;
    const active = getActiveAudio();
    const standby = getStandbyAudio();
    [active, standby].forEach((el) => {
      if (!el) return;
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {}
    });
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setIsBuffering(false);
    setQueue([]);
    setCurrentIndex(-1);
    setFullPlayerOpen(false);
    setQueueOpen(false);
  };

  const playTrack = (
    track: Track,
    list: Track[],
    permanent = false,
    playlistId: string | null = null
  ) => {
    ensurePlaybackAudioSession();
    clearCrossfade();
    consecutiveErrorsRef.current = 0;
    autoAdvanceRef.current = false;
    saveQueueRef.current = permanent;
    playingPlaylistIdRef.current = playlistId;
    warmedNextKeyRef.current = null;

    const idx = list.findIndex((t) => t.id === track.id);
    const resolvedIdx = idx >= 0 ? idx : 0;
    const streamUrl = buildStreamUrl(track, permanent);
    const active = getActiveAudio();
    const standby = getStandbyAudio();
    if (standby && !isAppleTouchDevice() && !document.hidden) {
      standby.src = SILENT_WAV;
      standby.play().catch(() => {});
    }
    if (active) {
      active.src = streamUrl;
      active.volume = 1;
      active.play().catch(() => {});
    }
    expectedStreamUrlRef.current = streamUrl;
    alreadyPlayingIdRef.current = `${track.id}:${resolvedIdx}`;
    setCurrentTime(0);
    setDuration(0);
    setIsBuffering(true);
    setQueue(list);
    setCurrentIndex(resolvedIdx);
    setPlayNonce((n) => n + 1);
    pushRecent(track);
  };

  const togglePlay = () => {
    const audio = getActiveAudio();
    if (!audio || !currentTrack) return;
    if (isPlaying) {
      autoAdvanceRef.current = false;
      audio.pause();
      syncMediaPositionState(audio, 0);
      setIsPlaying(false);
    } else {
      ensurePlaybackAudioSession();
      audio.muted = false;
      audio.volume = 1;
      if (
        audio.error ||
        !audio.src ||
        audio.src.startsWith('data:') ||
        audio.networkState === 3
      ) {
        const url = buildStreamUrl(currentTrack);
        expectedStreamUrlRef.current = url;
        setIsBuffering(true);
        audio.src = url;
        audio.load();
      }
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsBuffering(false);
          syncMediaPositionState(audio, audio.playbackRate || 1);
        })
        .catch(() => setIsBuffering(false));
    }
  };

  const playNext = () => advanceQueue(1, false);

  const playPrev = () => {
    const { queue: q, currentIndex: idx } = queueStateRef.current;
    const active = getActiveAudio();
    const current = q[idx];
    if (active && current && !current.streamUrl && active.currentTime > 3) {
      active.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    advanceQueue(-1, false);
  };

  playPrevRef.current = playPrev;
  playNextRef.current = playNext;
  togglePlayRef.current = togglePlay;

  const isLiked = (id: string) => favorites.some((t) => t.id === id);

  const toggleLike = (track: Track) => {
    setFavorites((prev) =>
      prev.some((t) => t.id === track.id)
        ? prev.filter((t) => t.id !== track.id)
        : [track, ...prev]
    );
  };

  const runSearch = async (term: string) => {
    const cleaned = term.trim();
    if (!cleaned) return;
    const reqId = ++searchReqIdRef.current;
    setSearching(true);
    setSearchError(null);
    try {
      const results = await searchItunes(cleaned);
      if (reqId !== searchReqIdRef.current) return;
      setSearchResults(results);
    } catch (err: any) {
      if (reqId !== searchReqIdRef.current) return;
      setSearchError(err?.message || 'No se pudo conectar');
    } finally {
      if (reqId === searchReqIdRef.current) {
        setSearching(false);
      }
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  const openGenre = (genreQuery: string, genreName: string) => {
    skipSearchDebounceRef.current = true;
    setQuery(genreName);
    setTab('search');
    runSearch(genreQuery);
  };

  const startArtistStation = async (artist: string) => {
    showNotice(`Creando estación de ${artist}...`, 8000);
    try {
      const results = await searchItunes(artist);
      if (results.length === 0) {
        showNotice(`No se encontraron canciones de ${artist}.`);
        return;
      }
      const shuffled = [...results].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled, false);
      showNotice(`Estación de ${artist} iniciada`, 3000);
    } catch {
      showNotice('No se pudo crear la estación ahora mismo.');
    }
  };

  const createPlaylist = () => {
    setPlaylistDialog({ mode: 'create', value: '' });
  };

  const importApplePlaylistUrl = async (rawInput: string) => {
    const urlMatch = rawInput.match(/https:\/\/music\.apple\.com\/[^\s]+/i);
    const cleanUrl = urlMatch ? urlMatch[0] : rawInput.trim();
    setImportingApple(true);
    showNotice('Importando playlist de Apple Music...', 15000);
    try {
      const res = await fetch(
        `${ORACLE_AUDIO_BRIDGE}/import-apple?url=${encodeURIComponent(cleanUrl)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo importar');
      const name = data.name || 'Playlist de Apple Music';
      const tracks = data.tracks || [];
      updatePlaylists((prev) => [
        { id: Date.now().toString(), name, tracks },
        ...prev,
      ]);
      setPlaylistFilter('');
      showNotice(`¡Lista "${name}" importada con ${tracks.length} canciones!`, 4500);
    } catch (err: any) {
      showNotice(err?.message || 'Error al importar la playlist', 4500);
    } finally {
      setImportingApple(false);
    }
  };

  const importApplePlaylist = () => {
    setPlaylistDialog({ mode: 'import-apple', value: '' });
  };

  const sharePlaylist = async (pl: Playlist) => {
    try {
      const res = await fetch(`${ORACLE_AUDIO_BRIDGE}/share-playlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: pl.name, tracks: pl.tracks }),
      });
      const data = await res.json();
      if (!res.ok || !data.id) throw new Error('No se pudo generar el enlace');
      const shareUrl = `https://hjalmarmeza.github.io/musichristube/?playlist=${data.id}`;

      if (navigator.share) {
        await navigator.share({
          title: `${pl.name} · MusiChris`,
          text: `Escucha mi playlist "${pl.name}" en MusiChris`,
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showNotice('Enlace de playlist copiado');
      } else {
        showNotice(`Comparte este enlace: ${shareUrl}`, 6000);
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showNotice(err?.message || 'No se pudo compartir la playlist');
      }
    }
  };

  const renamePlaylist = (playlistId: string, currentName: string) => {
    setPlaylistDialog({ mode: 'rename', playlistId, value: currentName });
  };

  const deletePlaylist = (playlistId: string, name: string) => {
    setPlaylistDialog({ mode: 'delete', playlistId, name });
  };

  const submitPlaylistDialog = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!playlistDialog) return;

    if (playlistDialog.mode === 'restore-backup') {
      if (Array.isArray(playlistDialog.playlists)) {
        updatePlaylists(() => playlistDialog.playlists as Playlist[]);
      }
      if (Array.isArray(playlistDialog.favorites)) {
        setFavorites(playlistDialog.favorites);
      }
      setPlaylistDialog(null);
      showNotice('¡Copia de seguridad restaurada correctamente!');
      return;
    }

    if (playlistDialog.mode === 'delete') {
      const { playlistId, name } = playlistDialog;
      if (playingPlaylistIdRef.current === playlistId) {
        stopPlaybackCompletely();
      }
      updatePlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      setPinnedItems((prev) => {
        const next = prev.filter(
          (item) => !(item.kind === 'playlist' && item.id === playlistId)
        );
        try {
          localStorage.setItem('mct_pinned_items', JSON.stringify(next));
        } catch {}
        return next;
      });
      setSelectedPlaylistId(null);
      setEditingPlaylist(false);
      setPlaylistMenuOpen(false);
      setPlaylistDialog(null);
      showNotice(`Playlist "${name}" eliminada`);
      return;
    }

    const trimmed = playlistDialog.value.trim();
    if (!trimmed) return;

    if (playlistDialog.mode === 'import-apple') {
      setPlaylistDialog(null);
      importApplePlaylistUrl(trimmed);
      return;
    }

    if (playlistDialog.mode === 'create') {
      setPlaylistDialog(null);
      if (trimmed.includes('music.apple.com')) {
        importApplePlaylistUrl(trimmed);
        return;
      }
      const newPl: Playlist = {
        id: Date.now().toString(),
        name: trimmed,
        tracks: [],
      };
      updatePlaylists((prev) => [newPl, ...prev]);
      setPlaylistFilter('');
      showNotice(`Playlist "${trimmed}" guardada`);
      return;
    }

    if (playlistDialog.mode === 'create-with-track') {
      const { track } = playlistDialog;
      pinTrackOnOracle(track);
      const newPl: Playlist = {
        id: Date.now().toString(),
        name: trimmed,
        tracks: [track],
      };
      updatePlaylists((prev) => [newPl, ...prev]);
      setPlaylistFilter('');
      setPlaylistDialog(null);
      setSongMenuTrack(null);
      showNotice(`Playlist "${trimmed}" creada con "${track.title}"`);
      return;
    }

    if (playlistDialog.mode === 'rename') {
      const { playlistId } = playlistDialog;
      updatePlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, name: trimmed } : p))
      );
      setPlaylistDialog(null);
      showNotice(`Renombrada a "${trimmed}"`);
    }
  };

  const removeTrackFromPlaylist = (
    playlistId: string,
    trackId: string,
    trackIdx?: number
  ) => {
    updatePlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        if (
          typeof trackIdx === 'number' &&
          p.tracks[trackIdx] &&
          p.tracks[trackIdx].id === trackId
        ) {
          return {
            ...p,
            tracks: p.tracks.filter((_, i) => i !== trackIdx),
          };
        }
        return { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) };
      })
    );

    const { queue: q, currentIndex: curIdx } = queueStateRef.current;
    if (q.length === 0) return;

    const isSamePlaylist = playingPlaylistIdRef.current === playlistId;
    const isPlayingThisTrack = curIdx >= 0 && q[curIdx]?.id === trackId;
    if (!isSamePlaylist && !isPlayingThisTrack) return;

    const removeIdx =
      typeof trackIdx === 'number' && q[trackIdx]?.id === trackId
        ? trackIdx
        : q.findIndex((t) => t.id === trackId);
    if (removeIdx < 0) return;

    const nextQueue = q.filter((_, i) => i !== removeIdx);

    if (removeIdx !== curIdx) {
      setQueue(nextQueue);
      if (removeIdx < curIdx) {
        setCurrentIndex(curIdx - 1);
      }
      return;
    }

    // Deleted the currently playing song
    clearCrossfade();
    const active = getActiveAudio();
    const standby = getStandbyAudio();
    if (standby) {
      try {
        standby.pause();
        standby.removeAttribute('src');
        standby.volume = 0;
      } catch {}
    }

    // If there is no next song after it, stop cleanly without freezing the app
    if (nextQueue.length === 0 || curIdx >= nextQueue.length) {
      stopPlaybackCompletely();
      return;
    }

    const nextTrack = nextQueue[curIdx];
    const streamUrl = buildStreamUrl(nextTrack, saveQueueRef.current);
    autoAdvanceRef.current = false;
    consecutiveErrorsRef.current = 0;
    expectedStreamUrlRef.current = streamUrl;
    alreadyPlayingIdRef.current = `${nextTrack.id}:${curIdx}`;
    setCurrentTime(0);
    setDuration(0);
    setIsBuffering(true);
    setQueue(nextQueue);
    setCurrentIndex(curIdx);
    setPlayNonce((n) => n + 1);
    if (active) {
      active.src = streamUrl;
      active.volume = 1;
      active.play().catch(() => {});
    }
    pushRecent(nextTrack);
  };

  const movePlaylistOrder = (index: number, direction: -1 | 1) => {
    updatePlaylists((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const exportBackup = () => {
    const payload = JSON.stringify(
      { playlists, favorites, exportedAt: new Date().toISOString() },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'musichris-backup.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const importBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const hasPlaylists = Array.isArray(parsed.playlists);
        const hasFavorites = Array.isArray(parsed.favorites);
        if (!hasPlaylists && !hasFavorites) {
          showNotice('El archivo de respaldo no tiene playlists ni favoritas válidas.');
          return;
        }
        setPlaylistDialog({
          mode: 'restore-backup',
          playlists: hasPlaylists ? parsed.playlists : undefined,
          favorites: hasFavorites ? parsed.favorites : undefined,
          fileName: file.name,
        });
      } catch {
        showNotice('El archivo de respaldo no es válido.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const moveTrackInPlaylist = (
    playlistId: string,
    index: number,
    direction: -1 | 1
  ) => {
    updatePlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        const target = index + direction;
        if (target < 0 || target >= p.tracks.length) return p;
        const copy = [...p.tracks];
        const [item] = copy.splice(index, 1);
        copy.splice(target, 0, item);
        return { ...p, tracks: copy };
      })
    );
  };

  const openSongMenu = (track: Track) => {
    setSongMenuTrack(track);
    setSongMenuMode('actions');
  };

  const addTrackToPlaylistById = (playlistId: string, track: Track) => {
    pinTrackOnOracle(track);
    let targetName = '';
    let alreadyIn = false;
    updatePlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        targetName = p.name;
        if (p.tracks.some((t) => t.id === track.id)) {
          alreadyIn = true;
          return p;
        }
        return { ...p, tracks: [...p.tracks, track] };
      })
    );
    setSongMenuTrack(null);
    if (targetName) {
      showNotice(
        alreadyIn
          ? `"${track.title}" ya estaba en "${targetName}"`
          : `Agregada a "${targetName}"`
      );
    }
  };

  const addTrackToPlaylist = (track: Track) => {
    openSongMenu(track);
  };

  const allLibraryTracksMap = new Map<string, Track>();
  [...playlists.flatMap((p) => p.tracks), ...favorites, ...recent].forEach((t) => {
    if (!allLibraryTracksMap.has(t.id)) {
      allLibraryTracksMap.set(t.id, t);
    }
  });
  const allSavedSongs = Array.from(allLibraryTracksMap.values()).sort((a, b) =>
    a.title.localeCompare(b.title)
  );
  const uniqueArtists = Array.from(
    new Set(allSavedSongs.map((t) => t.artist).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));
  const uniqueAlbums = Array.from(
    new Set(allSavedSongs.map((t) => t.album).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  return (
    <div className="app-shell">
      {entryVisible && (
        <EntryScreen
          leaving={entryLeaving}
          onAuthComplete={() => {
            setEntryLeaving(true);
            window.setTimeout(() => setEntryVisible(false), 420);
          }}
        />
      )}
      {(['A', 'B'] as const).map((slot) => (
        <audio
          key={slot}
          ref={slot === 'A' ? deckARef : deckBRef}
          playsInline
          preload="auto"
          onTimeUpdate={(e) => {
            if (activeDeckRef.current !== slot) return;
            const cur = e.currentTarget.currentTime;
            const dur = e.currentTarget.duration;
            setCurrentTime(cur);

            // Only pre-warm next track after user actually listens past 40s (avoids downloading skipped trials)
            const { queue: q, currentIndex: idx } = queueStateRef.current;
            const curTrack = idx >= 0 ? q[idx] : null;
            const curKey = curTrack ? `${curTrack.id}:${idx}` : '';
            if (
              q.length > 1 &&
              curTrack &&
              !curTrack.streamUrl &&
              warmedNextKeyRef.current !== curKey &&
              Number.isFinite(dur) &&
              dur > 10 &&
              cur >= Math.min(40, dur * 0.5)
            ) {
              warmedNextKeyRef.current = curKey;
              const nextTrack = q[(idx + 1) % q.length];
              if (nextTrack && !nextTrack.streamUrl) {
                const nextQ = `${nextTrack.title} ${nextTrack.artist} audio`;
                const nextDur = nextTrack.durationMs
                  ? Math.round(nextTrack.durationMs / 1000)
                  : 0;
                fetchWithTimeout(
                  `${ORACLE_AUDIO_BRIDGE}/prepare-sync?q=${encodeURIComponent(nextQ)}${
                    nextDur > 0 ? `&dur=${nextDur}` : ''
                  }${saveQueueRef.current ? '&save=1' : ''}`,
                  54000
                ).catch(() => {});
              }
            }

            if (
              canRunCrossfade() &&
              curTrack &&
              !curTrack.streamUrl &&
              !crossfadingRef.current &&
              Number.isFinite(dur) &&
              dur > 15 &&
              dur - cur <= 7
            ) {
              startCrossfadeToNext();
            }
          }}
          onLoadedMetadata={(e) => {
            if (activeDeckRef.current === slot) {
              setDuration(e.currentTarget.duration);
              syncMediaPositionState(e.currentTarget);
            }
          }}
          onPlay={(e) => {
            if (activeDeckRef.current === slot) {
              e.currentTarget.muted = false;
              setIsPlaying(true);
              if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'playing';
              }
              syncMediaPositionState(e.currentTarget, e.currentTarget.playbackRate || 1);
            }
          }}
          onPause={(e) => {
            if (activeDeckRef.current === slot && !crossfadingRef.current) {
              setIsPlaying(false);
              if ('mediaSession' in navigator && !autoAdvanceRef.current) {
                navigator.mediaSession.playbackState = 'paused';
              }
              syncMediaPositionState(e.currentTarget, 0);
            }
          }}
          onSeeked={(e) => {
            if (activeDeckRef.current === slot) {
              syncMediaPositionState(e.currentTarget);
            }
          }}
          onWaiting={() => {
            if (activeDeckRef.current === slot) setIsBuffering(true);
          }}
          onCanPlay={() => {
            if (activeDeckRef.current === slot) setIsBuffering(false);
          }}
          onPlaying={(e) => {
            if (activeDeckRef.current === slot) {
              consecutiveErrorsRef.current = 0;
              autoAdvanceRef.current = false;
              setIsBuffering(false);
              setIsPlaying(true);
              syncMediaPositionState(e.currentTarget, e.currentTarget.playbackRate || 1);
            }
          }}
          onEnded={() => {
            if (activeDeckRef.current !== slot) return;
            const standby = getStandbyAudio();
            if (crossfadingRef.current) {
              if (standby && !standby.paused && standby.readyState >= 2) {
                return;
              }
              clearCrossfade();
              if (standby) {
                standby.pause();
                standby.volume = 0;
              }
            }
            advanceQueue(1, true);
          }}
          onError={(e) => {
            if (activeDeckRef.current !== slot) return;
            const src = e.currentTarget.currentSrc || e.currentTarget.src || '';
            if (!src || src.startsWith('data:')) return;

            const { queue: q, currentIndex: idx } = queueStateRef.current;
            const isLiveRadio = Boolean(q[idx]?.streamUrl);
            if (q.length > 1 && consecutiveErrorsRef.current < 5) {
              consecutiveErrorsRef.current += 1;
              showNotice(
                isLiveRadio
                  ? 'Emisora no disponible, probando la siguiente...'
                  : 'Canción no disponible, pasando a la siguiente...',
                3000
              );
              advanceQueue(1, true);
              return;
            }

            autoAdvanceRef.current = false;
            setIsBuffering(false);
            setIsPlaying(false);
            showNotice(
              isLiveRadio
                ? 'Emisora no disponible en este momento.'
                : 'Canción no guardada aún. Enciende "mct" en tu Android para añadirla.',
              4500
            );
          }}
        />
      ))}

      {tab === 'home' &&
        (isTvMode ? (
          <div className="tv-section-page">
            <div className="tv-radio-header" style={{ marginBottom: 22 }}>
              <div className="tv-radio-header-left">
                <h1 className="tv-radio-title">Inicio</h1>
              </div>
              <BrandBadge />
            </div>

            {featuredTracks.length > 0 && (() => {
              const heroTrack = featuredTracks[tvHeroIdx % featuredTracks.length];
              const heroCurrent = currentTrack?.id === heroTrack.id;
              const heroPlaying = heroCurrent && isPlaying;
              return (
                <section className="tv-home-hero tv-hero-cinema">
                  <div className="tv-hero-backdrop" aria-hidden="true">
                    <img
                      src={heroTrack.artwork}
                      alt=""
                      onError={handleArtError}
                    />
                    <div className="tv-hero-scrim" />
                  </div>
                  <div className="tv-hero-content">
                    <div className="tv-radio-hero-badge">
                      <span className="tv-radio-live-dot" />
                      <span>DESTACADA PARA TI</span>
                    </div>
                    <h2 className="tv-hero-cinema-title">{heroTrack.title}</h2>
                    <p className="tv-hero-cinema-sub">
                      {heroTrack.artist} · {heroTrack.album}
                    </p>
                    <div className="tv-radio-hero-actions">
                      <button
                        className="tv-radio-hero-play"
                        onClick={() => {
                          if (heroCurrent) togglePlay();
                          else playTrack(heroTrack, featuredTracks);
                        }}
                      >
                        {heroPlaying ? (
                          <Pause size={20} fill="currentColor" />
                        ) : (
                          <Play size={20} fill="currentColor" />
                        )}
                        <span>{heroPlaying ? 'Pausar' : 'Escuchar'}</span>
                      </button>
                      {featuredTracks.length > 1 && (
                        <button
                          className="tv-radio-hero-fav"
                          onClick={() =>
                            setTvHeroIdx((i) => (i + 1) % featuredTracks.length)
                          }
                        >
                          <SkipForward size={18} />
                          <span>Siguiente</span>
                        </button>
                      )}
                    </div>
                    {featuredTracks.length > 1 && (
                      <div className="tv-hero-dots" aria-hidden="true">
                        {featuredTracks.slice(0, 8).map((ft, di) => (
                          <span
                            key={ft.id}
                            className={`tv-hero-dot ${
                              di === tvHeroIdx % featuredTracks.length ? 'active' : ''
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              );
            })()}

            {featuredTracks.length > 0 && (
              <div className="tv-block">
                <h2 className="tv-block-title">Sugerencias destacadas</h2>
                <div className="tv-media-grid cols-4">
                  {featuredTracks.slice(0, 4).map((track) => (
                    <div
                      key={track.id}
                      className={`tv-media-card ${currentTrack?.id === track.id ? 'is-playing' : ''}`}
                      tabIndex={0}
                      onClick={() => playTrack(track, featuredTracks)}
                    >
                      <div className="tv-media-art">
                        <img src={track.artwork} alt={track.title} onError={handleArtError} />
                      </div>
                      <div className="tv-media-name">{track.title}</div>
                      <div className="tv-media-sub">{track.artist}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {recent.length > 0 && (
              <div className="tv-block">
                <h2 className="tv-block-title">Escuchado recientemente</h2>
                <div className="tv-media-grid cols-5">
                  {recent.slice(0, 10).map((track) => (
                    <div
                      key={track.id}
                      className={`tv-media-card ${currentTrack?.id === track.id ? 'is-playing' : ''}`}
                      tabIndex={0}
                      onClick={() => playTrack(track, recent)}
                    >
                      <div className="tv-media-art">
                        <img src={track.artwork} alt={track.title} onError={handleArtError} />
                      </div>
                      <div className="tv-media-name">{track.title}</div>
                      <div className="tv-media-sub">{track.artist}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {homeLoading && homeTracks.length === 0 && (
              <div className="tv-radio-state">
                <Loader2 size={28} className="spin" />
                <span>Cargando recomendaciones...</span>
              </div>
            )}

            {!homeLoading && homeError && homeTracks.length === 0 && (
              <div className="tv-radio-state">
                <span>No se pudieron cargar recomendaciones. Revisa tu conexión.</span>
                <button
                  type="button"
                  className="tv-radio-pill"
                  onClick={() => loadHomeSuggestions(true)}
                >
                  Reintentar
                </button>
              </div>
            )}

            {homeTracks.length > 0 && (
              <div className="tv-block">
                <h2 className="tv-block-title">Para ti</h2>
                <div className="tv-media-grid cols-5">
                  {homeTracks
                    .slice(0, Math.max(5, Math.floor(Math.min(homeTracks.length, 15) / 5) * 5))
                    .map((track) => (
                    <div
                      key={track.id}
                      className={`tv-media-card ${currentTrack?.id === track.id ? 'is-playing' : ''}`}
                      tabIndex={0}
                      onClick={() => playTrack(track, homeTracks)}
                    >
                      <div className="tv-media-art">
                        <img src={track.artwork} alt={track.title} onError={handleArtError} />
                      </div>
                      <div className="tv-media-name">{track.title}</div>
                      <div className="tv-media-sub">{track.artist}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
        <>
          <div className="page-header">
            <h1 className="page-title">Inicio</h1>
            <BrandBadge />
          </div>

          <div className="section">
            <h2 className="section-title">
              Sugerencias destacadas{' '}
              <br />
              para ti
            </h2>
            <div className="horizontal-scroll">
              {featuredTracks.map((track, idx) => (
                <div
                  key={track.id}
                  className="card-editorial"
                  style={{
                    background:
                      EDITORIAL_COLORS[idx % EDITORIAL_COLORS.length],
                  }}
                  onClick={() => playTrack(track, featuredTracks)}
                >
                  <div className="card-editorial-art-wrap">
                    <img src={track.artwork} alt={track.title} onError={handleArtError} />
                    <span className="card-editorial-badge">MusiChris</span>
                  </div>
                  <div className="card-editorial-meta">
                    <p className="card-editorial-kicker">
                      Tenemos esta canción para ti
                    </p>
                    <p className="card-editorial-title">{track.title}</p>
                    <p className="card-editorial-desc">
                      {track.artist} · {track.album}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {recent.length > 0 && (
            <div className="section">
              <h2 className="section-title">Escuchado recientemente</h2>
              <div className="horizontal-scroll">
                {recent.map((track) => (
                  <div
                    key={track.id}
                    className="card-square"
                    onClick={() => playTrack(track, recent)}
                  >
                    <img src={track.artwork} alt={track.title} onError={handleArtError} />
                    <p className="card-title">{track.title}</p>
                    <p className="card-subtitle">{track.artist}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {homeLoading && homeTracks.length === 0 && (
            <div className="section">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  color: 'var(--text-secondary)',
                  fontSize: 14,
                  padding: '8px 0',
                }}
              >
                <Loader2 size={16} className="spin" /> Cargando recomendaciones...
              </div>
            </div>
          )}

          {!homeLoading && homeError && homeTracks.length === 0 && (
            <div className="section">
              <div className="empty-state" style={{ padding: '16px 0', textAlign: 'left' }}>
                <p style={{ margin: '0 0 10px' }}>
                  No se pudieron cargar recomendaciones. Revisa tu conexión.
                </p>
                <button
                  type="button"
                  className="pill-btn"
                  onClick={() => loadHomeSuggestions(true)}
                >
                  Reintentar
                </button>
              </div>
            </div>
          )}

          {homeTracks.length > 0 && (
            <div className="section">
              <h2 className="section-title">Para ti</h2>
              <div className="horizontal-scroll">
                {homeTracks.map((track) => (
                  <div
                    key={track.id}
                    className="card-square"
                    onClick={() => playTrack(track, homeTracks)}
                  >
                    <img src={track.artwork} alt={track.title} onError={handleArtError} />
                    <p className="card-title">{track.title}</p>
                    <p className="card-subtitle">{track.artist}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ))}

      {tab === 'explore' && (
        <>
          {!christianRadioView ? (
            isTvMode ? (
              <div className="tv-section-page">
                <div className="tv-radio-header" style={{ marginBottom: 22 }}>
                  <div className="tv-radio-header-left">
                    <h1 className="tv-radio-title">Explorar</h1>
                  </div>
                  <BrandBadge />
                </div>

                {/* Featured Christian Radios Banner inside Explorar (Apple TV style) */}
                <section
                  className="tv-explore-banner"
                  tabIndex={0}
                  onClick={() => {
                    setChristianRadioView(true);
                    setRadioFilter('');
                  }}
                >
                  <div className="tv-explore-banner-art">
                    <img
                      src={CHRISTIAN_RADIOS[0].artwork}
                      alt="Emisoras Cristianas"
                      onError={handleArtError}
                    />
                  </div>
                  <div className="tv-radio-hero-info">
                    <div className="tv-radio-hero-badge">
                      <Radio size={14} />
                      <span>EN VIVO · {CHRISTIAN_RADIOS.length} EMISORAS DEL MUNDO</span>
                    </div>
                    <h2 className="tv-radio-hero-title">Emisoras Cristianas</h2>
                    <p className="tv-radio-hero-sub">
                      MusiChris Studio Radio, Bethel, BBN y estaciones de alabanza 24/7
                    </p>
                    <div className="tv-radio-hero-actions">
                      <span className="tv-radio-hero-play">
                        <Play size={19} fill="currentColor" />
                        <span>Abrir emisoras</span>
                      </span>
                    </div>
                  </div>
                </section>

                <div className="tv-block">
                  <h2 className="tv-block-title">Explorar por género</h2>
                  <div className="tv-genre-grid">
                    {GENRES.filter((g) => !g.isRadioList).map((g) => (
                      <div
                        key={g.name}
                        className="genre-card tv-genre-card"
                        style={{ background: g.color }}
                        tabIndex={0}
                        onClick={() => openGenre(g.query, g.name)}
                      >
                        <span>{g.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
            <>
              <div className="page-header">
                <h1 className="page-title">Explorar</h1>
                <BrandBadge />
              </div>

              <div className="section">
                <h2 className="section-title">Explorar por género</h2>
                <div className="genre-grid">
                  {GENRES.map((g) => (
                    <div
                      key={g.name}
                      className="genre-card"
                      style={{
                        background: g.color,
                        justifyContent: g.isRadioList ? 'space-between' : 'flex-end',
                        flexDirection: g.isRadioList ? 'column' : 'row',
                        alignItems: g.isRadioList ? 'flex-start' : 'flex-end',
                      }}
                      onClick={() => {
                        if (g.isRadioList) {
                          setChristianRadioView(true);
                          setRadioFilter('');
                        } else {
                          openGenre(g.query, g.name);
                        }
                      }}
                    >
                      {g.isRadioList && (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            opacity: 0.9,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Radio size={14} /> En vivo
                        </span>
                      )}
                      <span>{g.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
            )
          ) : (() => {
            const christianItems: Track[] = dailyDevotional
              ? [dailyDevotional, ...CHRISTIAN_RADIOS]
              : CHRISTIAN_RADIOS;
            const filteredRadios = christianItems.filter(
              (r) =>
                r.title.toLowerCase().includes(radioFilter.trim().toLowerCase()) ||
                r.artist.toLowerCase().includes(radioFilter.trim().toLowerCase())
            );
            const activeRadio = christianItems.find(
              (r) => r.id === currentTrack?.id
            );
            if (isTvMode) {
              return (
                <div className="tv-section-page">
                  <div className="tv-radio-header" style={{ marginBottom: 18 }}>
                    <div className="tv-radio-header-left">
                      <button
                        className="tv-radio-pill"
                        onClick={() => setChristianRadioView(false)}
                      >
                        <ChevronLeft size={18} />
                        <span>Explorar</span>
                      </button>
                      <h1 className="tv-radio-title" style={{ marginLeft: 4 }}>
                        Emisoras Cristianas
                      </h1>
                    </div>
                    <BrandBadge />
                  </div>

                  <div className="tv-radio-search-bar">
                    <Search size={20} color="rgba(255,255,255,0.6)" />
                    <input
                      type="text"
                      placeholder="Buscar emisora o país..."
                      value={radioFilter}
                      onChange={(e) => setRadioFilter(e.target.value)}
                    />
                    {radioFilter && (
                      <button
                        type="button"
                        className="tv-radio-clear-btn"
                        onClick={() => setRadioFilter('')}
                        aria-label="Limpiar búsqueda"
                      >
                        <X size={18} />
                      </button>
                    )}
                  </div>

                  <div className="tv-radio-section-head">
                    <h3>
                      {activeRadio
                        ? `Sonando: ${activeRadio.title}`
                        : dailyDevotional
                          ? `Devocional del día + ${CHRISTIAN_RADIOS.length} emisoras en vivo`
                          : `${CHRISTIAN_RADIOS.length} emisoras en vivo del mundo`}
                    </h3>
                    <span>{filteredRadios.length} en lista</span>
                  </div>

                  {filteredRadios.length === 0 ? (
                    <div className="tv-radio-state">
                      <span>No se encontraron emisoras para “{radioFilter.trim()}”.</span>
                    </div>
                  ) : (
                    <div className="tv-radio-grid">
                      {filteredRadios.map((station) => {
                        const num =
                          christianItems.findIndex((r) => r.id === station.id) + 1;
                        const active = currentTrack?.id === station.id;
                        const pinned = isPinned('radio', station.id);
                        return (
                          <div
                            key={station.id}
                            className={`tv-radio-card ${active ? 'is-playing' : ''}`}
                            tabIndex={0}
                            onClick={() => playTrack(station, christianItems, false)}
                          >
                            <div className="tv-radio-card-art-wrap">
                              <div className="tv-radio-card-art">
                                <img
                                  src={station.artwork}
                                  alt={station.title}
                                  loading="lazy"
                                  className="tv-radio-art-img card"
                                  onError={handleArtError}
                                />
                              </div>
                              <span
                                className={`tv-radio-freq ${
                                  active && isPlaying ? 'live' : station.isDailyEpisode ? 'live' : ''
                                }`}
                              >
                                {active && isPlaying
                                  ? 'SONANDO'
                                  : station.isDailyEpisode
                                    ? 'HOY'
                                    : `#${num}`}
                              </span>
                              {!station.isDailyEpisode && (
                                <button
                                  className={`tv-radio-card-fav ${pinned ? 'is-fav' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    togglePinItem('radio', station.id, station.title);
                                  }}
                                  aria-label={pinned ? 'Desfijar de Biblioteca' : 'Fijar en Biblioteca'}
                                >
                                  {pinned ? <PinOff size={16} /> : <Pin size={16} />}
                                </button>
                              )}
                            </div>
                            <div className="tv-radio-card-body">
                              <div className="tv-radio-card-name">{station.title}</div>
                              <div className="tv-radio-card-meta">{station.artist}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }
            return (
              <div className="section">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 14,
                  }}
                >
                  <button
                    className="back-btn"
                    onClick={() => setChristianRadioView(false)}
                  >
                    <ChevronLeft size={20} /> Explorar
                  </button>
                  <BrandBadge />
                </div>

                <div className="playlist-hero">
                  <div
                    className="hero-ambient-bg"
                    style={{
                      backgroundImage: `url(${
                        activeRadio?.artwork || CHRISTIAN_RADIOS[0].artwork
                      })`,
                    }}
                    aria-hidden="true"
                  />
                  <div
                    className="collage-lg"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background:
                        'linear-gradient(135deg, #6b1d4a 0%, #b82147 55%, #371b58 100%)',
                    }}
                  >
                    {activeRadio ? (
                      <img
                        src={activeRadio.artwork}
                        alt={activeRadio.title}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                        }} onError={handleArtError} />
                    ) : (
                      <Radio size={68} color="#ffffff" />
                    )}
                  </div>
                  <h2
                    className="section-title"
                    style={{ fontSize: 24, marginBottom: 4 }}
                  >
                    Emisoras Cristianas
                  </h2>
                  <div style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
                    {dailyDevotional
                      ? `Devocional del día + ${CHRISTIAN_RADIOS.length} emisoras en vivo`
                      : `${CHRISTIAN_RADIOS.length} emisoras en vivo del mundo`}
                  </div>
                  {activeRadio && (
                    <div
                      style={{
                        color: '#ff6b81',
                        fontSize: 13,
                        fontWeight: 600,
                        marginTop: 6,
                      }}
                    >
                      Sonando: {activeRadio.title}
                    </div>
                  )}
                </div>

                <div className="search-box" style={{ margin: '0 0 12px' }}>
                  <Search size={18} color="#98989f" />
                  <input
                    type="text"
                    placeholder="Buscar emisora o país"
                    value={radioFilter}
                    onChange={(e) => setRadioFilter(e.target.value)}
                  />
                  {radioFilter && (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ padding: 2 }}
                      onClick={() => setRadioFilter('')}
                      aria-label="Limpiar búsqueda"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>

                <div className="track-list" style={{ margin: '0 -20px' }}>
                  {filteredRadios.length === 0 ? (
                    <div className="empty-state">
                      No se encontraron emisoras para "{radioFilter.trim()}".
                    </div>
                  ) : filteredRadios.map((station) => {
                    const num =
                      christianItems.findIndex((r) => r.id === station.id) + 1;
                    const active = currentTrack?.id === station.id;
                    return (
                      <div
                        key={station.id}
                        className="track-row"
                        style={{ gap: 10 }}
                        onClick={() =>
                          playTrack(station, christianItems, false)
                        }
                      >
                        <span
                          style={{
                            width: station.isDailyEpisode ? 34 : 18,
                            textAlign: 'center',
                            fontSize: station.isDailyEpisode ? 10 : 13,
                            fontWeight: 700,
                            padding: station.isDailyEpisode ? '2px 5px' : undefined,
                            borderRadius: station.isDailyEpisode ? 6 : undefined,
                            background: station.isDailyEpisode ? 'rgba(250, 36, 60, 0.2)' : undefined,
                            color: station.isDailyEpisode
                              ? '#ff6b81'
                              : active
                                ? 'var(--accent)'
                                : 'var(--text-secondary)',
                            flexShrink: 0,
                          }}
                        >
                          {station.isDailyEpisode ? 'HOY' : num}
                        </span>
                        <img
                          className="track-art"
                          src={station.artwork}
                          alt={station.title} onError={handleArtError} />
                        <div className="track-info">
                          <div
                            className={`track-title ${active ? 'active' : ''}`}
                          >
                            {station.title}
                          </div>
                          <div className="track-artist">
                            {active ? (
                              <span style={{ color: '#ff6b81', fontWeight: 600 }}>
                                ● En vivo ·{' '}
                              </span>
                            ) : null}
                            {station.artist}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                          <button
                            className={`icon-btn ${isPinned('radio', station.id) ? 'liked' : ''}`}
                            style={{ padding: 5 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePinItem('radio', station.id, station.title);
                            }}
                            aria-label={isPinned('radio', station.id) ? 'Desfijar de Biblioteca' : 'Fijar en Biblioteca'}
                          >
                            {isPinned('radio', station.id) ? (
                              <PinOff size={16} />
                            ) : (
                              <Pin size={16} />
                            )}
                          </button>
                          <button
                            className={`icon-btn ${isLiked(station.id) ? 'liked' : ''}`}
                            style={{ padding: 5 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLike(station);
                            }}
                            aria-label={isLiked(station.id) ? 'Quitar de favoritas' : 'Agregar a favoritas'}
                          >
                            <Heart
                              size={17}
                              fill={isLiked(station.id) ? 'currentColor' : 'none'}
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </>
      )}

      {tab === 'radio' &&
        (isTvMode ? (
          <TvRadioView
            geoFavs={geoFavStations}
            onUpdateGeoFavs={updateGeoFavStations}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayStation={(track, list) => playTrack(track, list, false, null)}
            onTogglePlay={togglePlay}
            onNotify={(msg) => showNotice(msg, 2800)}
          />
        ) : (
          <div className="georadio-overlay">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 16px',
                borderBottom: '0.5px solid var(--border)',
                background: '#0a0a0c',
              }}
            >
              <button className="back-btn" onClick={() => setTab('home')}>
                <ChevronLeft size={20} /> Volver a MusiChris
              </button>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#98989f' }}>
                GeoRadio
              </span>
            </div>
            <iframe
              src="https://hjalmarmeza.github.io/GeoRadio/"
              title="GeoRadio"
              style={{
                flex: 1,
                width: '100%',
                border: 'none',
                background: '#000000',
              }}
              allow="autoplay; geolocation"
            />
          </div>
        ))}

      {tab === 'library' && (
        <>
          {libSection === 'menu' ? (
            isTvMode ? (
              <div className="tv-section-page">
                <div className="tv-radio-header" style={{ marginBottom: 22 }}>
                  <div className="tv-radio-header-left">
                    <h1 className="tv-radio-title">Biblioteca</h1>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <button
                      className="tv-radio-pill"
                      onClick={() => {
                        setSyncInput(syncProfile);
                        setSyncModalOpen(true);
                      }}
                    >
                      <Cloud size={18} />
                      <span>{syncProfile ? `Nube: ${syncProfile}` : 'Nube'}</span>
                    </button>
                    <BrandBadge />
                  </div>
                </div>

                {/* Apple TV 5-tile quick category grid */}
                <div className="tv-lib-tiles">
                  <button className="tv-lib-tile" onClick={() => setLibSection('playlists')}>
                    <span className="tv-lib-tile-icon"><ListMusic size={28} /></span>
                    <span className="tv-lib-tile-name">Playlists</span>
                    <span className="tv-lib-tile-count">{playlists.length} listas</span>
                  </button>
                  <button className="tv-lib-tile" onClick={() => setLibSection('favorites')}>
                    <span className="tv-lib-tile-icon"><Heart size={28} /></span>
                    <span className="tv-lib-tile-name">Favoritas</span>
                    <span className="tv-lib-tile-count">{favorites.length} canciones</span>
                  </button>
                  <button className="tv-lib-tile" onClick={() => setLibSection('artists')}>
                    <span className="tv-lib-tile-icon"><Mic2 size={28} /></span>
                    <span className="tv-lib-tile-name">Artistas</span>
                    <span className="tv-lib-tile-count">{uniqueArtists.length} artistas</span>
                  </button>
                  <button className="tv-lib-tile" onClick={() => setLibSection('albums')}>
                    <span className="tv-lib-tile-icon"><Disc size={28} /></span>
                    <span className="tv-lib-tile-name">Álbumes</span>
                    <span className="tv-lib-tile-count">{uniqueAlbums.length} álbumes</span>
                  </button>
                  <button className="tv-lib-tile" onClick={() => setLibSection('songs')}>
                    <span className="tv-lib-tile-icon"><Music size={28} /></span>
                    <span className="tv-lib-tile-name">Canciones</span>
                    <span className="tv-lib-tile-count">Tu música</span>
                  </button>
                </div>

                {(() => {
                  const pinnedPlaylists = pinnedItems
                    .filter((item) => item.kind === 'playlist')
                    .map((item) => playlists.find((p) => p.id === item.id))
                    .filter((pl): pl is Playlist => Boolean(pl));

                  const pinnedChristianRadios = pinnedItems
                    .filter((item) => item.kind === 'radio')
                    .map((item) => CHRISTIAN_RADIOS.find((r) => r.id === item.id))
                    .filter((r): r is Track => Boolean(r));

                  const seenUrls = new Set<string>();
                  const combinedRadios: {
                    track: Track;
                    source: 'christian' | 'geo';
                    removeId: string;
                  }[] = [];

                  pinnedChristianRadios.forEach((track) => {
                    const key = (track.streamUrl || track.id).toLowerCase();
                    if (!seenUrls.has(key)) {
                      seenUrls.add(key);
                      combinedRadios.push({ track, source: 'christian', removeId: track.id });
                    }
                  });
                  geoFavStations.forEach((station) => {
                    const track = geoFavToTrack(station);
                    const key = (track.streamUrl || track.id).toLowerCase();
                    if (!seenUrls.has(key)) {
                      seenUrls.add(key);
                      combinedRadios.push({ track, source: 'geo', removeId: station.stationuuid });
                    }
                  });
                  const combinedTracks = combinedRadios.map((r) => r.track);

                  return (
                    <>
                      {pinnedPlaylists.length > 0 && (
                        <div className="tv-block">
                          <h2 className="tv-block-title">Playlists fijadas ({pinnedPlaylists.length})</h2>
                          <div className="tv-media-grid cols-4">
                            {pinnedPlaylists.map((playlist) => {
                              const covers = playlist.tracks.slice(0, 4);
                              return (
                                <div
                                  key={playlist.id}
                                  className="tv-media-card"
                                  tabIndex={0}
                                  onClick={() => {
                                    setPlaylistTrackFilter('');
                                    setLibSection('playlists');
                                    setSelectedPlaylistId(playlist.id);
                                  }}
                                >
                                  <div className="tv-media-art">
                                    {covers.length === 0 ? (
                                      <div className="tv-media-art-empty"><ListMusic size={44} /></div>
                                    ) : (
                                      <img src={covers[0].artwork} alt={playlist.name} onError={handleArtError} />
                                    )}
                                  </div>
                                  <div className="tv-media-name">{playlist.name}</div>
                                  <div className="tv-media-sub">{playlist.tracks.length} canciones</div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {combinedRadios.length > 0 && (
                        <div className="tv-block">
                          <h2 className="tv-block-title">Radios favoritas ({combinedRadios.length})</h2>
                          <div className="tv-radio-grid">
                            {combinedRadios.map(({ track, source, removeId }) => {
                              const active = currentTrack?.id === track.id;
                              return (
                                <div
                                  key={`${source}-${removeId}`}
                                  className={`tv-radio-card ${active ? 'is-playing' : ''}`}
                                  tabIndex={0}
                                  onClick={() => playTrack(track, combinedTracks, false)}
                                >
                                  <div className="tv-radio-card-art-wrap">
                                    <div className="tv-radio-card-art">
                                      <img
                                        src={track.artwork}
                                        alt={track.title}
                                        className="tv-radio-art-img card"
                                        onError={handleArtError}
                                      />
                                    </div>
                                    <span className={`tv-radio-freq ${active && isPlaying ? 'live' : ''}`}>
                                      {active && isPlaying ? 'SONANDO' : 'EN VIVO'}
                                    </span>
                                    <button
                                      className="tv-radio-card-fav is-fav"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (source === 'christian') {
                                          togglePinItem('radio', removeId, track.title);
                                        } else {
                                          removeGeoFavStation(removeId, track.title);
                                        }
                                      }}
                                      aria-label={`Quitar ${track.title} de radios favoritas`}
                                    >
                                      <X size={16} />
                                    </button>
                                  </div>
                                  <div className="tv-radio-card-body">
                                    <div className="tv-radio-card-name">{track.title}</div>
                                    <div className="tv-radio-card-meta">
                                      {active ? 'Sonando ahora' : 'Radio en vivo'}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}

                <div className="tv-block">
                  <h2 className="tv-block-title">Recientes</h2>
                  {recent.length === 0 ? (
                    <div className="tv-radio-state">
                      <span>Tus canciones reproducidas aparecerán aquí.</span>
                    </div>
                  ) : (
                    <div className="tv-media-grid cols-4">
                      {recent.slice(0, 12).map((track) => (
                        <div
                          key={track.id}
                          className={`tv-media-card ${currentTrack?.id === track.id ? 'is-playing' : ''}`}
                          tabIndex={0}
                          onClick={() => playTrack(track, recent)}
                        >
                          <div className="tv-media-art">
                            <img src={track.artwork} alt={track.title} onError={handleArtError} />
                          </div>
                          <div className="tv-media-name">{track.title}</div>
                          <div className="tv-media-sub">{track.artist}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
            <>
              <div className="page-header">
                <h1 className="page-title">Biblioteca</h1>
                <BrandBadge />
              </div>

              {(() => {
                const pinnedPlaylists = pinnedItems
                  .filter((item) => item.kind === 'playlist')
                  .map((item) => playlists.find((p) => p.id === item.id))
                  .filter((pl): pl is Playlist => Boolean(pl));

                const pinnedChristianRadios = pinnedItems
                  .filter((item) => item.kind === 'radio')
                  .map((item) => CHRISTIAN_RADIOS.find((r) => r.id === item.id))
                  .filter((r): r is Track => Boolean(r));

                const seenUrls = new Set<string>();
                const combinedRadios: {
                  track: Track;
                  source: 'christian' | 'geo';
                  removeId: string;
                }[] = [];

                pinnedChristianRadios.forEach((track) => {
                  const key = (track.streamUrl || track.id).toLowerCase();
                  if (!seenUrls.has(key)) {
                    seenUrls.add(key);
                    combinedRadios.push({
                      track,
                      source: 'christian',
                      removeId: track.id,
                    });
                  }
                });

                geoFavStations.forEach((station) => {
                  const track = geoFavToTrack(station);
                  const key = (track.streamUrl || track.id).toLowerCase();
                  if (!seenUrls.has(key)) {
                    seenUrls.add(key);
                    combinedRadios.push({
                      track,
                      source: 'geo',
                      removeId: station.stationuuid,
                    });
                  }
                });

                const combinedTracks = combinedRadios.map((r) => r.track);

                return (
                  <>
                    {pinnedPlaylists.length > 0 && (
                      <div className="section" style={{ paddingTop: 0 }}>
                        <h2 className="section-title" style={{ fontSize: 18, marginBottom: 12 }}>
                          Fijados ({pinnedPlaylists.length})
                        </h2>
                        <div className="horizontal-scroll" style={{ gap: 12 }}>
                          {pinnedPlaylists.map((playlist) => {
                            const covers = playlist.tracks.slice(0, 4);
                            return (
                              <div
                                key={playlist.id}
                                className="pinned-card"
                                style={{ flex: '0 0 104px', width: 104 }}
                                onClick={() => {
                                  setPlaylistTrackFilter('');
                                  setLibSection('playlists');
                                  setSelectedPlaylistId(playlist.id);
                                }}
                              >
                                <div
                                  className="pinned-art"
                                  style={{
                                    display: covers.length === 4 ? 'grid' : 'flex',
                                    gridTemplateColumns:
                                      covers.length === 4 ? 'repeat(2, 1fr)' : undefined,
                                    gridTemplateRows:
                                      covers.length === 4 ? 'repeat(2, 1fr)' : undefined,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                >
                                  {covers.length === 0 ? (
                                    <ListMusic size={28} color="#8e8e93" />
                                  ) : covers.length < 4 ? (
                                    <img
                                      src={covers[0].artwork}
                                      alt={playlist.name}
                                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                      onError={handleArtError}
                                    />
                                  ) : (
                                    covers.map((t, i) => (
                                      <img
                                        key={`${t.id}-${i}`}
                                        src={t.artwork}
                                        alt=""
                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                        onError={handleArtError}
                                      />
                                    ))
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="pinned-unpin-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    togglePinItem('playlist', playlist.id, playlist.name);
                                  }}
                                  aria-label={`Desfijar ${playlist.name}`}
                                >
                                  <X size={12} />
                                </button>
                                <p
                                  className="card-title"
                                  style={{
                                    marginTop: 6,
                                    fontSize: 12,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {playlist.name}
                                </p>
                                <p className="card-subtitle" style={{ fontSize: 11 }}>
                                  {playlist.tracks.length} canciones
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {combinedRadios.length > 0 && (
                      <div className="section" style={{ paddingTop: 0 }}>
                        <h2 className="section-title" style={{ fontSize: 18, marginBottom: 12 }}>
                          Radios favoritas ({combinedRadios.length})
                        </h2>
                        <div className="horizontal-scroll" style={{ gap: 12 }}>
                          {combinedRadios.map(({ track, source, removeId }) => {
                            const active = currentTrack?.id === track.id;
                            return (
                              <div
                                key={`${source}-${removeId}`}
                                className="pinned-card"
                                style={{ flex: '0 0 104px', width: 104 }}
                                onClick={() => playTrack(track, combinedTracks, false)}
                              >
                                <div
                                  className="pinned-art"
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    background: '#16161a',
                                  }}
                                >
                                  <img
                                    src={track.artwork}
                                    alt={track.title}
                                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                                    onError={handleArtError}
                                  />
                                </div>
                                <button
                                  type="button"
                                  className="pinned-unpin-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (source === 'christian') {
                                      togglePinItem('radio', removeId, track.title);
                                    } else {
                                      removeGeoFavStation(removeId, track.title);
                                    }
                                  }}
                                  aria-label={`Quitar ${track.title} de radios favoritas`}
                                >
                                  <X size={12} />
                                </button>
                                <p
                                  className="card-title"
                                  style={{
                                    marginTop: 6,
                                    fontSize: 12,
                                    color: active ? 'var(--accent)' : undefined,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {track.title}
                                </p>
                                <p
                                  className="card-subtitle"
                                  style={{
                                    fontSize: 11,
                                    color: active ? '#ff6b81' : 'var(--text-secondary)',
                                  }}
                                >
                                  {active ? '● Sonando' : '● En vivo'}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              <div className="library-menu">
                <div
                  className="library-menu-row"
                  onClick={() => setLibSection('playlists')}
                >
                  <div className="library-menu-left">
                    <span className="library-menu-icon">
                      <ListMusic size={22} />
                    </span>
                    <span>Playlists</span>
                  </div>
                  <ChevronRight size={18} color="#636366" />
                </div>

                <div
                  className="library-menu-row"
                  onClick={() => setLibSection('favorites')}
                >
                  <div className="library-menu-left">
                    <span className="library-menu-icon">
                      <Heart size={22} />
                    </span>
                    <span>Favoritas</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {favorites.length > 0 && (
                      <span style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
                        {favorites.length}
                      </span>
                    )}
                    <ChevronRight size={18} color="#636366" />
                  </div>
                </div>

                <div
                  className="library-menu-row"
                  onClick={() => setLibSection('artists')}
                >
                  <div className="library-menu-left">
                    <span className="library-menu-icon">
                      <Mic2 size={22} />
                    </span>
                    <span>Artistas</span>
                  </div>
                  <ChevronRight size={18} color="#636366" />
                </div>

                <div
                  className="library-menu-row"
                  onClick={() => setLibSection('albums')}
                >
                  <div className="library-menu-left">
                    <span className="library-menu-icon">
                      <Disc size={22} />
                    </span>
                    <span>Álbumes</span>
                  </div>
                  <ChevronRight size={18} color="#636366" />
                </div>

                <div
                  className="library-menu-row"
                  onClick={() => setLibSection('songs')}
                >
                  <div className="library-menu-left">
                    <span className="library-menu-icon">
                      <Music size={22} />
                    </span>
                    <span>Canciones</span>
                  </div>
                  <ChevronRight size={18} color="#636366" />
                </div>
              </div>

              <div className="section">
                <h2 className="section-title">Recientes</h2>
                {recent.length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
                    Tus canciones reproducidas aparecerán aquí.
                  </p>
                ) : (
                  <div className="recent-grid">
                    {recent.slice(0, 6).map((track) => (
                      <div
                        key={track.id}
                        className="recent-grid-card"
                        onClick={() => playTrack(track, recent)}
                      >
                        <img src={track.artwork} alt={track.title} onError={handleArtError} />
                        <p className="card-title">{track.title}</p>
                        <p className="card-subtitle">{track.artist}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="section" style={{ paddingTop: 4 }}>
                <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Cloud size={20} color="#ff6b81" /> Respaldo en la nube
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 0 }}>
                  Guarda automáticamente tus playlists, favoritas y radios en Oracle para recuperarlas si restauras tu celular o las abres en tu TV.
                </p>
                <div className="search-box" style={{ margin: '0 0 10px' }}>
                  <input
                    type="text"
                    placeholder="Tu nombre o código (ej: hjalmar)"
                    value={syncInput}
                    onChange={(e) => setSyncInput(e.target.value)}
                    autoCapitalize="none"
                    autoCorrect="off"
                  />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                  {!syncProfile || normalizeSyncKey(syncInput) !== syncProfile ? (
                    <button
                      className="pill-btn"
                      style={{ background: '#fa243c', color: '#fff', borderColor: '#fa243c' }}
                      disabled={syncBusy}
                      onClick={() => pullCloudBackup(syncInput, 'connect')}
                    >
                      {syncBusy ? 'Conectando...' : 'Activar respaldo'}
                    </button>
                  ) : (
                    <>
                      <button
                        className="pill-btn"
                        disabled={syncBusy}
                        onClick={() => pushCloudBackup(syncProfile, false)}
                      >
                        Guardar ahora
                      </button>
                      <button
                        className="pill-btn"
                        disabled={syncBusy}
                        onClick={() => pullCloudBackup(syncProfile, 'restore')}
                      >
                        Restaurar
                      </button>
                      <button
                        className="pill-btn"
                        disabled={syncBusy}
                        onClick={disconnectCloudSync}
                      >
                        Desconectar
                      </button>
                    </>
                  )}
                </div>
                {syncStatus && (
                  <p style={{ color: '#ff6b81', fontSize: 12, margin: '2px 0 16px', fontWeight: 600 }}>
                    {syncStatus}
                  </p>
                )}

                <h2 className="section-title" style={{ marginTop: 14 }}>Copia local</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 0 }}>
                  También puedes guardar un archivo JSON en tu dispositivo.
                </p>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button className="pill-btn" onClick={exportBackup}>
                    Exportar copia
                  </button>
                  <label className="pill-btn" style={{ display: 'inline-flex', alignItems: 'center' }}>
                    Importar copia
                    <input
                      type="file"
                      accept="application/json,.json"
                      onChange={importBackup}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>
              </div>
            </>
            )
          ) : (
            <div className="section">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 14,
                }}
              >
                <button
                  className="back-btn"
                  onClick={() => {
                    if (selectedPlaylistId) {
                      setSelectedPlaylistId(null);
                      setPlaylistTrackFilter('');
                      setEditingPlaylist(false);
                      setPlaylistMenuOpen(false);
                    } else if (selectedArtist) {
                      setSelectedArtist(null);
                    } else if (selectedAlbum) {
                      setSelectedAlbum(null);
                    } else {
                      setLibSection('menu');
                    }
                  }}
                >
                  <ChevronLeft size={20} />{' '}
                  {selectedPlaylistId
                    ? 'Playlists'
                    : selectedArtist
                      ? 'Artistas'
                      : selectedAlbum
                        ? 'Álbumes'
                        : 'Biblioteca'}
                </button>
                {libSection === 'playlists' && !selectedPlaylistId && (
                  reorderingPlaylists ? (
                    <button
                      className="pill-btn"
                      onClick={() => setReorderingPlaylists(false)}
                    >
                      Listo
                    </button>
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        background: 'var(--bg-secondary)',
                        borderRadius: 999,
                        padding: '3px 6px',
                      }}
                    >
                      <button
                        className="icon-btn"
                        style={{ color: '#ffffff', padding: 6 }}
                        onClick={createPlaylist}
                        aria-label="Nueva playlist"
                      >
                        <Plus size={19} />
                      </button>
                      <button
                        className="icon-btn"
                        style={{ color: '#ffffff', padding: 6 }}
                        onClick={() => setPlaylistsMenuOpen(true)}
                        aria-label="Opciones de playlists"
                      >
                        <MoreHorizontal size={19} />
                      </button>
                    </div>
                  )
                )}
                {libSection === 'playlists' && selectedPlaylistId && (
                  editingPlaylist ? (
                    <button
                      className="pill-btn"
                      onClick={() => setEditingPlaylist(false)}
                    >
                      Listo
                    </button>
                  ) : (
                    <button
                      className="pill-btn"
                      onClick={() => setPlaylistMenuOpen(true)}
                      aria-label="Opciones de playlist"
                      style={{ width: 34, height: 34, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <MoreHorizontal size={18} />
                    </button>
                  )
                )}
              </div>

              {libSection === 'playlists' && (() => {
                const renderCollage = (tracks: Track[], cls: string) => {
                  const covers = tracks.slice(0, 4);
                  if (covers.length === 0) {
                    return (
                      <div className={cls} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <ListMusic size={cls === 'collage-lg' ? 56 : 24} color="#8e8e93" />
                      </div>
                    );
                  }
                  if (covers.length < 4) {
                    return (
                      <div className={cls} style={{ display: 'block' }}>
                        <img src={covers[0].artwork} alt="" onError={handleArtError} />
                      </div>
                    );
                  }
                  return (
                    <div className={cls}>
                      {covers.map((t, i) => (
                        <img key={`${t.id}-${i}`} src={t.artwork} alt="" onError={handleArtError} />
                      ))}
                    </div>
                  );
                };

                const activePlaylist = playlists.find(
                  (p) => p.id === selectedPlaylistId
                );
                if (activePlaylist) {
                  const playShuffled = () => {
                    if (activePlaylist.tracks.length === 0) return;
                    const shuffled = [...activePlaylist.tracks].sort(
                      () => Math.random() - 0.5
                    );
                    playTrack(shuffled[0], shuffled, true, activePlaylist.id);
                  };

                  return (
                    <>
                      <div className="playlist-hero">
                        {activePlaylist.tracks[0]?.artwork && (
                          <div
                            className="hero-ambient-bg"
                            style={{
                              backgroundImage: `url(${activePlaylist.tracks[0].artwork})`,
                            }}
                            aria-hidden="true"
                          />
                        )}
                        {renderCollage(activePlaylist.tracks, 'collage-lg')}
                        <h2 className="section-title" style={{ fontSize: 24, marginBottom: 4 }}>
                          {activePlaylist.name}
                        </h2>
                        <div style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
                          {activePlaylist.tracks.length} canciones
                        </div>
                        {activePlaylist.tracks.length > 0 && (
                          <div className="playlist-actions">
                            <button
                              className="btn-play-pill"
                              onClick={() =>
                                playTrack(
                                  activePlaylist.tracks[0],
                                  activePlaylist.tracks,
                                  true,
                                  activePlaylist.id
                                )
                              }
                            >
                              <Play size={18} fill="currentColor" /> Reproducir
                            </button>
                            <button
                              className="btn-shuffle-pill"
                              onClick={playShuffled}
                            >
                              <Shuffle size={17} /> Aleatorio
                            </button>
                          </div>
                        )}
                      </div>

                      {activePlaylist.tracks.length >= 6 && !editingPlaylist && (
                        <div className="search-box" style={{ margin: '0 0 12px' }}>
                          <Search size={18} color="#98989f" />
                          <input
                            type="text"
                            placeholder="Buscar en esta playlist"
                            value={playlistTrackFilter}
                            onChange={(e) => setPlaylistTrackFilter(e.target.value)}
                          />
                          {playlistTrackFilter && (
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ padding: 2 }}
                              onClick={() => setPlaylistTrackFilter('')}
                              aria-label="Limpiar búsqueda"
                            >
                              <X size={16} />
                            </button>
                          )}
                        </div>
                      )}

                      {activePlaylist.tracks.length === 0 ? (
                        <p style={{ color: 'var(--text-secondary)', textAlign: 'center' }}>
                          Esta playlist está vacía. Usa el botón + en Buscar para añadir canciones.
                        </p>
                      ) : (() => {
                        const filteredTracks =
                          !editingPlaylist && playlistTrackFilter.trim()
                            ? activePlaylist.tracks.filter(
                                (t) =>
                                  t.title
                                    .toLowerCase()
                                    .includes(playlistTrackFilter.trim().toLowerCase()) ||
                                  t.artist
                                    .toLowerCase()
                                    .includes(playlistTrackFilter.trim().toLowerCase())
                              )
                            : activePlaylist.tracks;

                        if (filteredTracks.length === 0) {
                          return (
                            <div className="empty-state">
                              No se encontraron canciones con "{playlistTrackFilter.trim()}".
                            </div>
                          );
                        }

                        return (
                        <div className="track-list" style={{ margin: '0 -20px' }}>
                          {filteredTracks.map((track, idx) => (
                            <div
                              key={`${track.id}-${idx}`}
                              className="track-row"
                              onClick={() => {
                                if (!editingPlaylist) {
                                  playTrack(
                                    track,
                                    activePlaylist.tracks,
                                    true,
                                    activePlaylist.id
                                  );
                                }
                              }}
                            >
                              <img
                                className="track-art"
                                src={track.artwork}
                                alt={track.title}
                                onError={handleArtError}
                              />
                              <div className="track-info">
                                <div
                                  className={`track-title ${
                                    currentTrack?.id === track.id ? 'active' : ''
                                  }`}
                                >
                                  {track.title}
                                </div>
                                <div className="track-artist">
                                  {track.artist}
                                </div>
                              </div>
                              {editingPlaylist ? (
                                <div style={{ display: 'flex', gap: 2 }}>
                                  <button
                                    className="icon-btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      moveTrackInPlaylist(activePlaylist.id, idx, -1);
                                    }}
                                    aria-label="Subir"
                                  >
                                    <ArrowUp size={16} />
                                  </button>
                                  <button
                                    className="icon-btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      moveTrackInPlaylist(activePlaylist.id, idx, 1);
                                    }}
                                    aria-label="Bajar"
                                  >
                                    <ArrowDown size={16} />
                                  </button>
                                  <button
                                    className="icon-btn"
                                    style={{ color: '#ff453a' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      removeTrackFromPlaylist(activePlaylist.id, track.id, idx);
                                    }}
                                    aria-label="Eliminar canción"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  className={`icon-btn ${isLiked(track.id) ? 'liked' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleLike(track);
                                  }}
                                  aria-label={isLiked(track.id) ? 'Quitar de favoritas' : 'Agregar a favoritas'}
                                >
                                  <Heart
                                    size={18}
                                    fill={isLiked(track.id) ? 'currentColor' : 'none'}
                                  />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                        );
                      })()}

                      {playlistMenuOpen && (
                        <div
                          className="menu-overlay"
                          onClick={() => setPlaylistMenuOpen(false)}
                        >
                          <div
                            className="menu-sheet"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              className="menu-item"
                              onClick={() => {
                                setPlaylistMenuOpen(false);
                                togglePinItem('playlist', activePlaylist.id, activePlaylist.name);
                              }}
                            >
                              {isPinned('playlist', activePlaylist.id) ? (
                                <>
                                  <PinOff size={20} /> Desfijar de Biblioteca
                                </>
                              ) : (
                                <>
                                  <Pin size={20} /> Fijar en Biblioteca
                                </>
                              )}
                            </button>
                            <button
                              className="menu-item"
                              onClick={() => {
                                setPlaylistMenuOpen(false);
                                sharePlaylist(activePlaylist);
                              }}
                            >
                              <Share size={20} /> Compartir playlist
                            </button>
                            <button
                              className="menu-item"
                              onClick={() => {
                                setPlaylistMenuOpen(false);
                                setEditingPlaylist(true);
                              }}
                            >
                              <Pencil size={20} /> Editar canciones y orden
                            </button>
                            <button
                              className="menu-item"
                              onClick={() => {
                                setPlaylistMenuOpen(false);
                                renamePlaylist(activePlaylist.id, activePlaylist.name);
                              }}
                            >
                              <ListMusic size={20} /> Renombrar playlist
                            </button>
                            <button
                              className="menu-item danger"
                              style={{ borderBottom: 'none' }}
                              onClick={() =>
                                deletePlaylist(activePlaylist.id, activePlaylist.name)
                              }
                            >
                              <Trash2 size={20} /> Eliminar playlist
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  );
                }

                const filteredPlaylists = reorderingPlaylists
                  ? playlists
                  : playlists.filter((p) =>
                      p.name.toLowerCase().includes(playlistFilter.trim().toLowerCase())
                    );

                return (
                  <>
                    <h2 className="page-title" style={{ marginBottom: 14 }}>Playlists</h2>
                    {importingApple && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '10px 14px',
                          marginBottom: 14,
                          borderRadius: 12,
                          background: 'rgba(250, 36, 60, 0.14)',
                          border: '1px solid rgba(250, 36, 60, 0.35)',
                          color: '#ff8a9c',
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        <Loader2 size={16} className="spin" />
                        Importando playlist de Apple Music...
                      </div>
                    )}
                    {playlists.length > 0 && !reorderingPlaylists && (
                      <div className="search-box" style={{ margin: '0 0 14px' }}>
                        <Search size={18} color="#98989f" />
                        <input
                          type="text"
                          placeholder="Buscar playlist"
                          value={playlistFilter}
                          onChange={(e) => setPlaylistFilter(e.target.value)}
                        />
                        {playlistFilter && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ padding: 2 }}
                            onClick={() => setPlaylistFilter('')}
                            aria-label="Limpiar búsqueda"
                          >
                            <X size={16} />
                          </button>
                        )}
                      </div>
                    )}
                    {playlists.length === 0 ? (
                      <div style={{ paddingTop: 12 }}>
                        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
                          Aún no tienes playlists guardadas. Crea la primera o importa una de Apple Music.
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <button
                            className="btn-play-pill"
                            style={{ maxWidth: 'none', width: '100%' }}
                            onClick={createPlaylist}
                          >
                            <Plus size={18} /> Crear nueva playlist
                          </button>
                          <button
                            className="btn-shuffle-pill"
                            style={{ maxWidth: 'none', width: '100%' }}
                            onClick={importApplePlaylist}
                          >
                            <Music size={17} /> Importar de Apple Music
                          </button>
                        </div>
                      </div>
                    ) : filteredPlaylists.length === 0 ? (
                      <div>
                        <p style={{ color: 'var(--text-secondary)', marginBottom: 12 }}>
                          No hay playlists con "{playlistFilter}".
                        </p>
                        <button
                          className="pill-btn"
                          onClick={() => setPlaylistFilter('')}
                        >
                          Mostrar todas
                        </button>
                      </div>
                    ) : (
                      filteredPlaylists.map((pl, idx) => (
                        <div
                          key={pl.id}
                          className="playlist-row"
                          onClick={() => {
                            if (!reorderingPlaylists) {
                              setPlaylistTrackFilter('');
                              setSelectedPlaylistId(pl.id);
                            }
                          }}
                        >
                          {renderCollage(pl.tracks, 'collage-sm')}
                          <div className="track-info">
                            <div style={{ fontSize: 16, fontWeight: 600 }}>
                              {pl.name}
                            </div>
                            <div className="track-artist">
                              {pl.tracks.length} canciones
                            </div>
                          </div>
                          {reorderingPlaylists ? (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                className="icon-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  movePlaylistOrder(idx, -1);
                                }}
                                aria-label="Subir playlist"
                              >
                                <ArrowUp size={18} />
                              </button>
                              <button
                                className="icon-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  movePlaylistOrder(idx, 1);
                                }}
                                aria-label="Bajar playlist"
                              >
                                <ArrowDown size={18} />
                              </button>
                            </div>
                          ) : (
                            <ChevronRight size={18} color="#636366" />
                          )}
                        </div>
                      ))
                    )}

                    {playlistsMenuOpen && (
                      <div
                        className="menu-overlay"
                        onClick={() => setPlaylistsMenuOpen(false)}
                      >
                        <div
                          className="menu-sheet"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            className="menu-item"
                            onClick={() => {
                              setPlaylistsMenuOpen(false);
                              importApplePlaylist();
                            }}
                          >
                            <Music size={20} />{' '}
                            {importingApple
                              ? 'Importando...'
                              : 'Importar de Apple Music'}
                          </button>
                          <button
                            className="menu-item"
                            style={{ borderBottom: 'none' }}
                            onClick={() => {
                              setPlaylistsMenuOpen(false);
                              setPlaylistFilter('');
                              setReorderingPlaylists(true);
                            }}
                          >
                            <ListMusic size={20} /> Ordenar playlists
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              {libSection === 'artists' && (
                selectedArtist ? (
                  <>
                    <h2 className="section-title">{selectedArtist}</h2>
                    <div className="track-list" style={{ margin: '0 -20px' }}>
                      {allSavedSongs
                        .filter((t) => t.artist === selectedArtist)
                        .map((track) => (
                          <div
                            key={track.id}
                            className="track-row"
                            onClick={() =>
                              playTrack(
                                track,
                                allSavedSongs.filter((t) => t.artist === selectedArtist),
                                playlists.some((p) => p.tracks.some((pt) => pt.id === track.id))
                              )
                            }
                          >
                            <img className="track-art" src={track.artwork} alt={track.title} onError={handleArtError} />
                            <div className="track-info">
                              <div className={`track-title ${currentTrack?.id === track.id ? 'active' : ''}`}>
                                {track.title}
                              </div>
                              <div className="track-artist">{track.album}</div>
                            </div>
                            {!track.streamUrl && (
                              <button
                                className="icon-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  addTrackToPlaylist(track);
                                }}
                                aria-label="Añadir a playlist"
                              >
                                <Plus size={18} />
                              </button>
                            )}
                            <button
                              className={`icon-btn ${isLiked(track.id) ? 'liked' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleLike(track);
                              }}
                              aria-label={isLiked(track.id) ? 'Quitar de favoritas' : 'Agregar a favoritas'}
                            >
                              <Heart
                                size={18}
                                fill={isLiked(track.id) ? 'currentColor' : 'none'}
                              />
                            </button>
                          </div>
                        ))}
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="section-title">Artistas ({uniqueArtists.length})</h2>
                    {uniqueArtists.length === 0 ? (
                      <p style={{ color: 'var(--text-secondary)' }}>
                        Guarda o importa playlists para ver todos tus artistas aquí.
                      </p>
                    ) : (
                      uniqueArtists.map((artist) => {
                        const count = allSavedSongs.filter((t) => t.artist === artist).length;
                        return (
                          <div
                            key={artist}
                            onClick={() => setSelectedArtist(artist)}
                            style={{
                              padding: '14px 0',
                              borderBottom: '0.5px solid var(--border)',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <span>{artist}</span>
                            <span style={{ color: 'var(--text-secondary)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                              {count} <ChevronRight size={16} />
                            </span>
                          </div>
                        );
                      })
                    )}
                  </>
                )
              )}

              {libSection === 'albums' && (
                selectedAlbum ? (
                  <>
                    <h2 className="section-title">{selectedAlbum}</h2>
                    <div className="track-list" style={{ margin: '0 -20px' }}>
                      {allSavedSongs
                        .filter((t) => t.album === selectedAlbum)
                        .map((track) => (
                          <div
                            key={track.id}
                            className="track-row"
                            onClick={() =>
                              playTrack(
                                track,
                                allSavedSongs.filter((t) => t.album === selectedAlbum),
                                playlists.some((p) => p.tracks.some((pt) => pt.id === track.id))
                              )
                            }
                          >
                            <img className="track-art" src={track.artwork} alt={track.title} onError={handleArtError} />
                            <div className="track-info">
                              <div className={`track-title ${currentTrack?.id === track.id ? 'active' : ''}`}>
                                {track.title}
                              </div>
                              <div className="track-artist">{track.artist}</div>
                            </div>
                            {!track.streamUrl && (
                              <button
                                className="icon-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  addTrackToPlaylist(track);
                                }}
                                aria-label="Añadir a playlist"
                              >
                                <Plus size={18} />
                              </button>
                            )}
                            <button
                              className={`icon-btn ${isLiked(track.id) ? 'liked' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleLike(track);
                              }}
                              aria-label={isLiked(track.id) ? 'Quitar de favoritas' : 'Agregar a favoritas'}
                            >
                              <Heart
                                size={18}
                                fill={isLiked(track.id) ? 'currentColor' : 'none'}
                              />
                            </button>
                          </div>
                        ))}
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="section-title">Álbumes ({uniqueAlbums.length})</h2>
                    {uniqueAlbums.length === 0 ? (
                      <p style={{ color: 'var(--text-secondary)' }}>
                        Guarda o importa playlists para ver todos tus álbumes aquí.
                      </p>
                    ) : (
                      uniqueAlbums.map((album) => {
                        const sample = allSavedSongs.find((t) => t.album === album);
                        return (
                          <div
                            key={album}
                            onClick={() => setSelectedAlbum(album)}
                            style={{
                              padding: '10px 0',
                              borderBottom: '0.5px solid var(--border)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 12,
                              cursor: 'pointer',
                            }}
                          >
                            {sample && (
                              <img
                                src={sample.artwork}
                                alt={album}
                                style={{ width: 46, height: 46, borderRadius: 6, objectFit: 'cover' }} onError={handleArtError} />
                            )}
                            <div className="track-info">
                              <div className="track-title">{album}</div>
                              <div className="track-artist">{sample?.artist}</div>
                            </div>
                            <ChevronRight size={16} color="#636366" />
                          </div>
                        );
                      })
                    )}
                  </>
                )
              )}

              {libSection === 'favorites' && (
                <>
                  <h2 className="section-title">Favoritas ({favorites.length})</h2>
                  {favorites.length === 0 ? (
                    <div className="empty-state">
                      Aún no tienes canciones favoritas. Toca el corazón en cualquier canción para guardarla aquí.
                    </div>
                  ) : (
                    <div className="track-list" style={{ margin: '0 -20px' }}>
                      {favorites.map((track) => (
                        <div
                          key={track.id}
                          className="track-row"
                          onClick={() =>
                            playTrack(
                              track,
                              favorites,
                              playlists.some((p) => p.tracks.some((pt) => pt.id === track.id))
                            )
                          }
                        >
                          <img
                            className="track-art"
                            src={track.artwork}
                            alt={track.title} onError={handleArtError} />
                          <div className="track-info">
                            <div
                              className={`track-title ${
                                currentTrack?.id === track.id ? 'active' : ''
                              }`}
                            >
                              {track.title}
                            </div>
                            <div className="track-artist">{track.artist}</div>
                          </div>
                          {!track.streamUrl && (
                            <button
                              className="icon-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                addTrackToPlaylist(track);
                              }}
                              aria-label="Añadir a playlist"
                            >
                              <Plus size={18} />
                            </button>
                          )}
                          <button
                            className={`icon-btn ${isLiked(track.id) ? 'liked' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLike(track);
                            }}
                            aria-label="Quitar de favoritas"
                          >
                            <Heart
                              size={18}
                              fill={isLiked(track.id) ? 'currentColor' : 'none'}
                            />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {libSection === 'songs' && (
                <>
                  <h2 className="section-title">Canciones ({allSavedSongs.length})</h2>
                  <div className="track-list" style={{ margin: '0 -20px' }}>
                    {allSavedSongs.map((track) => (
                      <div
                        key={track.id}
                        className="track-row"
                        onClick={() =>
                          playTrack(
                            track,
                            allSavedSongs,
                            playlists.some((p) => p.tracks.some((pt) => pt.id === track.id))
                          )
                        }
                      >
                        <img
                          className="track-art"
                          src={track.artwork}
                          alt={track.title} onError={handleArtError} />
                        <div className="track-info">
                          <div
                            className={`track-title ${
                              currentTrack?.id === track.id ? 'active' : ''
                            }`}
                          >
                            {track.title}
                          </div>
                          <div className="track-artist">{track.artist}</div>
                        </div>
                        {!track.streamUrl && (
                          <button
                            className="icon-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              addTrackToPlaylist(track);
                            }}
                            aria-label="Añadir a playlist"
                          >
                            <Plus size={18} />
                          </button>
                        )}
                        <button
                          className={`icon-btn ${isLiked(track.id) ? 'liked' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLike(track);
                          }}
                          aria-label={isLiked(track.id) ? 'Quitar de favoritas' : 'Agregar a favoritas'}
                        >
                          <Heart
                            size={18}
                            fill={isLiked(track.id) ? 'currentColor' : 'none'}
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {tab === 'search' && (
        <>
          <div className="page-header">
            <h1 className="page-title">Buscar</h1>
          </div>

          <form className="search-box" onSubmit={handleSearch}>
            <Search size={18} color="#98989f" />
            <input
              type="text"
              enterKeyHint="search"
              placeholder="Artistas, canciones o álbumes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="icon-btn"
                style={{ padding: 2 }}
                onClick={() => {
                  searchReqIdRef.current += 1;
                  setQuery('');
                  setSearchResults([]);
                  setSearchError(null);
                  setSearching(false);
                }}
                aria-label="Limpiar búsqueda"
              >
                <X size={16} />
              </button>
            )}
            {query.trim() && (
              <button
                type="submit"
                className="pill-btn"
                style={{ padding: '5px 12px', fontSize: 12 }}
              >
                Buscar
              </button>
            )}
          </form>

          {searching && <div className="empty-state">Buscando...</div>}
          {searchError && (
            <div className="empty-state" style={{ color: '#fa243c' }}>
              {searchError}
            </div>
          )}

          {!searching && !searchError && searchResults.length === 0 && (
            <div className="empty-state">
              {query.trim()
                ? `No se encontraron resultados para "${query.trim()}".`
                : 'Busca cualquier canción o artista para empezar a escuchar.'}
            </div>
          )}

          <div className="track-list">
            {searchResults.map((track) => (
              <div
                key={track.id}
                className="track-row"
                onClick={() => playTrack(track, searchResults)}
              >
                <img
                  className="track-art"
                  src={track.artwork}
                  alt={track.title} onError={handleArtError} />
                <div className="track-info">
                  <div
                    className={`track-title ${
                      currentTrack?.id === track.id ? 'active' : ''
                    }`}
                  >
                    {track.title}
                  </div>
                  <div className="track-artist">
                    {track.artist} · {track.album}
                  </div>
                </div>
                <button
                  className="icon-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    addTrackToPlaylist(track);
                  }}
                  aria-label="Añadir a playlist"
                >
                  <Plus size={18} />
                </button>
                <button
                  className={`icon-btn ${isLiked(track.id) ? 'liked' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleLike(track);
                  }}
                  aria-label="Me gusta"
                >
                  <Heart
                    size={18}
                    fill={isLiked(track.id) ? 'currentColor' : 'none'}
                  />
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {updateAvailable && !isOffline && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            position: 'fixed',
            top: 'calc(10px + var(--safe-top))',
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#fa243c',
            color: '#ffffff',
            border: 'none',
            padding: '8px 14px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 700,
            zIndex: 96,
            boxShadow: '0 6px 20px rgba(250, 36, 60, 0.45)',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Nueva versión lista · Toca para actualizar
        </button>
      )}

      {isOffline && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            top: 'calc(8px + var(--safe-top))',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(255, 69, 58, 0.94)',
            color: '#ffffff',
            padding: '6px 14px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            zIndex: 95,
            boxShadow: '0 4px 14px rgba(0,0,0,0.4)',
          }}
        >
          Sin conexión a internet
        </div>
      )}

      {playerNotice && (
        <div
          role="status"
          title="Tocar para cerrar"
          onClick={() => {
            if (noticeTimerRef.current !== null) {
              clearTimeout(noticeTimerRef.current);
              noticeTimerRef.current = null;
            }
            setPlayerNotice(null);
          }}
          style={{
            position: 'fixed',
            top: 'calc(16px + var(--safe-top))',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(28, 28, 30, 0.94)',
            color: '#ffffff',
            border: '0.5px solid rgba(255, 255, 255, 0.2)',
            padding: '10px 16px',
            borderRadius: 14,
            fontSize: 13,
            maxWidth: 340,
            textAlign: 'center',
            zIndex: 90,
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            cursor: 'pointer',
          }}
        >
          {playerNotice}
        </div>
      )}

      {currentTrack && !fullPlayerOpen && (tab !== 'radio' || isTvMode) && (
        <div className="mini-player" onClick={() => setFullPlayerOpen(true)}>
          <img src={currentTrack.artwork} alt={currentTrack.title} onError={handleArtError} />
          <div className="track-info">
            <div className="track-title">{currentTrack.title}</div>
            <div className="track-artist">
              {currentTrack.streamUrl && isBuffering
                ? 'Conectando...'
                : slowBuffer
                  ? 'Preparando audio...'
                  : currentTrack.artist}
            </div>
          </div>
          <button
            className="icon-btn"
            style={{ color: '#ffffff' }}
            onClick={(e) => {
              e.stopPropagation();
              togglePlay();
            }}
            aria-label="Reproducir o pausar"
          >
            {isBuffering ? (
              <Loader2 size={20} className="spin" />
            ) : isPlaying ? (
              <Pause size={20} />
            ) : (
              <Play size={20} />
            )}
          </button>
          <button
            className="icon-btn"
            style={{ color: '#ffffff' }}
            onClick={(e) => {
              e.stopPropagation();
              playNext();
            }}
            aria-label="Siguiente"
          >
            <SkipForward size={20} />
          </button>
          {!isLiveRadioTrack(currentTrack) && duration > 0 && (
            <div className="mini-player-progress" aria-hidden="true">
              <div
                className="mini-player-progress-fill"
                style={{
                  width: `${Math.min(100, Math.max(0, (currentTime / duration) * 100))}%`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {currentTrack && fullPlayerOpen && (
        <div
          className="full-player"
          style={{
            transform: fullPlayerDragY > 0 ? `translateY(${fullPlayerDragY}px)` : undefined,
            transition:
              fullPlayerTouchStartYRef.current !== null
                ? 'none'
                : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <div
            className="full-player-backdrop"
            style={{ backgroundImage: `url(${currentTrack.artwork})` }}
          />
          <div
            onTouchStart={(e) => {
              fullPlayerTouchStartYRef.current = e.touches[0].clientY;
            }}
            onTouchMove={(e) => {
              if (fullPlayerTouchStartYRef.current === null) return;
              const delta = e.touches[0].clientY - fullPlayerTouchStartYRef.current;
              if (delta > 0) setFullPlayerDragY(delta);
            }}
            onTouchEnd={() => {
              const shouldClose = fullPlayerDragY > 90;
              fullPlayerTouchStartYRef.current = null;
              setFullPlayerDragY(0);
              if (shouldClose) {
                setQueueOpen(false);
                setFullPlayerOpen(false);
              }
            }}
            style={{ display: 'flex', flexDirection: 'column', flexShrink: 0 }}
          >
            <div
              className="full-player-handle"
              onClick={() => {
                setQueueOpen(false);
                setFullPlayerOpen(false);
              }}
            />
            <button
              className="icon-btn"
              style={{
                alignSelf: 'flex-start',
                color: '#ffffff',
                marginBottom: 10,
                padding: '6px 10px 6px 0',
                gap: 4,
                fontSize: 15,
              }}
              onClick={() => {
                setQueueOpen(false);
                setFullPlayerOpen(false);
              }}
              aria-label="Cerrar reproductor"
            >
              <ChevronDown size={24} /> Cerrar
            </button>

            <img
              className={`full-player-art ${isPlaying ? '' : 'paused'}`}
              src={currentTrack.artwork}
              alt={currentTrack.title}
              onError={handleArtError}
            />
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div className="track-info">
              <div style={{ fontSize: 22, fontWeight: 700 }}>
                {currentTrack.title}
              </div>
              <div style={{ fontSize: 16, color: 'rgba(255,255,255,0.7)' }}>
                {currentTrack.streamUrl && isBuffering
                  ? 'Conectando...'
                  : slowBuffer
                    ? 'Preparando audio...'
                    : currentTrack.artist}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {!currentTrack.streamUrl && (
                <button
                  className="icon-btn"
                  style={{ color: '#ffffff' }}
                  onClick={() => addTrackToPlaylist(currentTrack)}
                  aria-label="Añadir a playlist"
                >
                  <Plus size={24} />
                </button>
              )}
              <button
                className={`icon-btn ${isLiked(currentTrack.id) ? 'liked' : ''}`}
                onClick={() => toggleLike(currentTrack)}
              >
                <Heart
                  size={24}
                  fill={isLiked(currentTrack.id) ? 'currentColor' : 'none'}
                />
              </button>
            </div>
          </div>

          {isLiveRadioTrack(currentTrack) ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                margin: '18px 0 8px',
                padding: '6px 14px',
                alignSelf: 'center',
                borderRadius: 999,
                background: 'rgba(250, 36, 60, 0.18)',
                border: '1px solid rgba(250, 36, 60, 0.45)',
                color: '#ff6b81',
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.08em',
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: '#fa243c',
                  boxShadow: '0 0 8px rgba(250, 36, 60, 0.9)',
                }}
              />
              EN VIVO
            </div>
          ) : (
            <>
              <input
                type="range"
                className="progress-bar"
                min={0}
                max={duration > 0 ? duration : 1}
                disabled={duration <= 0}
                value={duration > 0 ? (isScrubbing ? scrubTime : currentTime) : 0}
                onPointerDown={() => {
                  if (duration <= 0) return;
                  setIsScrubbing(true);
                  setScrubTime(currentTime);
                }}
                onChange={(e) => {
                  if (duration <= 0) return;
                  const t = Number(e.target.value);
                  setScrubTime(t);
                  if (!isScrubbing) {
                    const a = getActiveAudio();
                    if (a) a.currentTime = t;
                    setCurrentTime(t);
                  }
                }}
                onPointerUp={() => {
                  if (duration <= 0) return;
                  const a = getActiveAudio();
                  if (a) {
                    a.currentTime = scrubTime;
                    if (isPlaying) a.play().catch(() => {});
                  }
                  setCurrentTime(scrubTime);
                  setIsScrubbing(false);
                }}
                onTouchEnd={() => {
                  if (duration <= 0) return;
                  const a = getActiveAudio();
                  if (a) {
                    a.currentTime = scrubTime;
                    if (isPlaying) a.play().catch(() => {});
                  }
                  setCurrentTime(scrubTime);
                  setIsScrubbing(false);
                }}
              />
              <div className="time-row">
                <span>{formatTime(isScrubbing ? scrubTime : currentTime)}</span>
                <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
              </div>
            </>
          )}

          <div className="controls-row">
            <button
              className="icon-btn"
              style={{ color: '#ffffff' }}
              onClick={playPrev}
              aria-label="Anterior"
            >
              <SkipBack size={32} />
            </button>
            <button
              className="play-btn-lg"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
            >
              {isBuffering ? (
                <Loader2 size={30} className="spin" />
              ) : isPlaying ? (
                <Pause size={30} />
              ) : (
                <Play size={30} />
              )}
            </button>
            <button
              className="icon-btn"
              style={{ color: '#ffffff' }}
              onClick={playNext}
              aria-label="Siguiente"
            >
              <SkipForward size={32} />
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-around',
              marginTop: 18,
            }}
          >
            {!currentTrack.streamUrl && (
              <button
                className="icon-btn"
                style={{
                  color: shuffleOn ? '#fa243c' : 'rgba(255,255,255,0.6)',
                  background: shuffleOn ? 'rgba(250, 36, 60, 0.16)' : 'transparent',
                  borderRadius: 10,
                  padding: 8,
                }}
                onClick={() => setShuffleOn((s) => !s)}
                aria-label="Aleatorio"
              >
                <Shuffle size={20} />
              </button>
            )}
            {queue.length > 1 && (
              <button
                className="icon-btn"
                style={{
                  color: queueOpen ? '#fa243c' : 'rgba(255,255,255,0.75)',
                  background: queueOpen ? 'rgba(250, 36, 60, 0.16)' : 'transparent',
                  borderRadius: 10,
                  padding: '6px 12px',
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 600,
                }}
                onClick={() => setQueueOpen(true)}
                aria-label="A continuación"
              >
                <ListMusic size={18} />
                A continuación
              </button>
            )}
            {!currentTrack.streamUrl && (
              <button
                className="icon-btn"
                style={{
                  color: repeatMode !== 'off' ? '#fa243c' : 'rgba(255,255,255,0.6)',
                  background: repeatMode !== 'off' ? 'rgba(250, 36, 60, 0.16)' : 'transparent',
                  borderRadius: 10,
                  padding: 8,
                }}
                onClick={() =>
                  setRepeatMode((m) =>
                    m === 'all' ? 'one' : m === 'one' ? 'off' : 'all'
                  )
                }
                aria-label={
                  repeatMode === 'one'
                    ? 'Repetir una canción'
                    : repeatMode === 'all'
                      ? 'Repetir lista'
                      : 'Sin repetición'
                }
              >
                {repeatMode === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
              </button>
            )}
          </div>

          {queueOpen && (
            <div className="menu-overlay" onClick={() => setQueueOpen(false)}>
              <div
                className="menu-sheet"
                style={{ maxHeight: '65vh', overflowY: 'auto' }}
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 18px',
                    borderBottom: '0.5px solid var(--border)',
                    position: 'sticky',
                    top: 0,
                    background: 'var(--bg-secondary)',
                    zIndex: 1,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>
                      A continuación
                    </div>
                    {shuffleOn && !currentTrack.streamUrl && (
                      <div style={{ fontSize: 12, color: '#ff8a9c', fontWeight: 500, marginTop: 2 }}>
                        Aleatorio activo · el orden siguiente puede variar
                      </div>
                    )}
                  </div>
                  <button
                    className="icon-btn"
                    onClick={() => setQueueOpen(false)}
                    aria-label="Cerrar cola"
                  >
                    <X size={18} />
                  </button>
                </div>
                {queue.slice(currentIndex + 1).length === 0 ? (
                  <div className="empty-state" style={{ padding: 24 }}>
                    No hay más canciones después de esta.
                  </div>
                ) : (
                  queue.slice(currentIndex + 1, currentIndex + 31).map((t, offset) => {
                    const targetIdx = currentIndex + 1 + offset;
                    return (
                      <div
                        key={`${t.id}-${targetIdx}`}
                        className="track-row"
                        style={{ padding: '10px 18px' }}
                        onClick={() => jumpToQueueIndex(targetIdx)}
                      >
                        <img className="track-art" src={t.artwork} alt={t.title} onError={handleArtError} />
                        <div className="track-info">
                          <div className="track-title">{t.title}</div>
                          <div className="track-artist">{t.artist}</div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {(tab !== 'radio' || isTvMode) && (
        <nav className="bottom-nav">
        <button
          className={`nav-item ${tab === 'home' ? 'active' : ''}`}
          onClick={() => setTab('home')}
        >
          <Home size={20} />
          <span>Inicio</span>
        </button>
        <button
          className={`nav-item ${tab === 'explore' ? 'active' : ''}`}
          onClick={() => {
            setTab('explore');
            setChristianRadioView(false);
          }}
        >
          <Compass size={20} />
          <span>Explorar</span>
        </button>
        <button
          className={`nav-item ${tab === 'radio' ? 'active' : ''}`}
          onClick={() => setTab('radio')}
        >
          <Radio size={20} />
          <span>Radio</span>
        </button>
        <button
          className={`nav-item ${tab === 'library' ? 'active' : ''}`}
          onClick={() => {
            setTab('library');
            setLibSection('menu');
            setSelectedPlaylistId(null);
            setSelectedArtist(null);
            setSelectedAlbum(null);
          }}
        >
          <Library size={20} />
          <span>Biblioteca</span>
        </button>
        <button
          className={`nav-item ${tab === 'search' ? 'active' : ''}`}
          onClick={() => setTab('search')}
        >
          <Search size={20} />
          <span>Buscar</span>
        </button>
      </nav>
      )}

      {songMenuTrack && (
        <div className="menu-overlay" onClick={() => setSongMenuTrack(null)}>
          <div className="menu-sheet" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '14px 16px',
                borderBottom: '0.5px solid var(--border)',
              }}
            >
              <img
                src={songMenuTrack.artwork}
                alt={songMenuTrack.title}
                style={{ width: 46, height: 46, borderRadius: 8, objectFit: 'cover' }} onError={handleArtError} />
              <div className="track-info">
                <div className="track-title" style={{ fontWeight: 600 }}>
                  {songMenuTrack.title}
                </div>
                <div className="track-artist">{songMenuTrack.artist}</div>
              </div>
            </div>

            {songMenuMode === 'actions' && (
              <>
                <div className="menu-quick-grid">
                  <button
                    className="menu-quick-btn"
                    onClick={() => {
                      toggleLike(songMenuTrack);
                      setSongMenuTrack(null);
                    }}
                  >
                    <Heart
                      size={20}
                      color={isLiked(songMenuTrack.id) ? '#fa243c' : '#ffffff'}
                      fill={isLiked(songMenuTrack.id) ? '#fa243c' : 'none'}
                    />
                    <span>{isLiked(songMenuTrack.id) ? 'En favoritas' : 'Favorita'}</span>
                  </button>
                  <button
                    className="menu-quick-btn"
                    onClick={() => {
                      const shareText = `Escucha "${songMenuTrack.title}" de ${songMenuTrack.artist} en MusiChris`;
                      const shareUrl = 'https://hjalmarmeza.github.io/musichristube/';
                      if (navigator.share) {
                        navigator
                          .share({
                            title: songMenuTrack.title,
                            text: shareText,
                            url: shareUrl,
                          })
                          .catch(() => {});
                      } else if (navigator.clipboard) {
                        navigator.clipboard
                          .writeText(`${shareText} · ${shareUrl}`)
                          .then(() => showNotice('Enlace de canción copiado'))
                          .catch(() => showNotice(`${shareText} · ${shareUrl}`, 6000));
                      } else {
                        showNotice(`${shareText} · ${shareUrl}`, 6000);
                      }
                      setSongMenuTrack(null);
                    }}
                  >
                    <Share size={20} />
                    <span>Compartir</span>
                  </button>
                  {!songMenuTrack.streamUrl && (
                    <button
                      className="menu-quick-btn"
                      onClick={() => {
                        const artist = songMenuTrack.artist;
                        setSongMenuTrack(null);
                        startArtistStation(artist);
                      }}
                    >
                      <Radio size={20} />
                      <span>Crear estación</span>
                    </button>
                  )}
                </div>

                <button
                  className="menu-item"
                  onClick={() => setSongMenuMode('playlists')}
                >
                  <ListMusic size={20} /> Agregar a playlist
                </button>
                {!songMenuTrack.streamUrl && (
                  <button
                    className="menu-item"
                    onClick={() => {
                      const artist = songMenuTrack.artist;
                      setSongMenuTrack(null);
                      setFullPlayerOpen(false);
                      openGenre(artist, artist);
                    }}
                  >
                    <Mic2 size={20} /> Ir a {songMenuTrack.artist}
                  </button>
                )}
                <button
                  className="menu-item"
                  style={{ borderBottom: 'none' }}
                  onClick={() => setSongMenuMode('credits')}
                >
                  <Info size={20} /> Ver créditos
                </button>
              </>
            )}

            {songMenuMode === 'playlists' && (
              <>
                <div
                  style={{
                    padding: '12px 18px',
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    borderBottom: '0.5px solid var(--border)',
                  }}
                >
                  Elige una playlist
                </div>
                {playlists.map((pl) => {
                  const alreadyAdded = pl.tracks.some((t) => t.id === songMenuTrack.id);
                  return (
                    <button
                      key={pl.id}
                      className="menu-item"
                      onClick={() => addTrackToPlaylistById(pl.id, songMenuTrack)}
                    >
                      <ListMusic size={18} />
                      <span style={{ flex: 1 }}>{pl.name}</span>
                      {alreadyAdded && (
                        <Check
                          size={17}
                          color="#fa243c"
                          aria-label="Ya añadida"
                        />
                      )}
                      <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                        {pl.tracks.length}
                      </span>
                    </button>
                  );
                })}
                <button
                  className="menu-item"
                  style={{ color: '#fa243c', borderBottom: 'none' }}
                  onClick={() =>
                    setPlaylistDialog({
                      mode: 'create-with-track',
                      value: '',
                      track: songMenuTrack,
                    })
                  }
                >
                  <Plus size={18} /> Nueva playlist
                </button>
              </>
            )}

            {songMenuMode === 'credits' && (
              <div style={{ padding: '16px 20px', fontSize: 15, lineHeight: 1.7 }}>
                <div><strong>Canción:</strong> {songMenuTrack.title}</div>
                <div><strong>Artista:</strong> {songMenuTrack.artist}</div>
                <div><strong>Álbum:</strong> {songMenuTrack.album}</div>
                <button
                  className="pill-btn"
                  style={{ marginTop: 14, width: '100%' }}
                  onClick={() => setSongMenuTrack(null)}
                >
                  Cerrar
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {playlistDialog && (
        <div
          className="modal-overlay"
          onClick={() => setPlaylistDialog(null)}
        >
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={submitPlaylistDialog}
          >
            <h3 style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 700 }}>
              {playlistDialog.mode === 'create' || playlistDialog.mode === 'create-with-track'
                ? 'Nueva playlist'
                : playlistDialog.mode === 'rename'
                  ? 'Renombrar playlist'
                  : playlistDialog.mode === 'import-apple'
                    ? 'Importar de Apple Music'
                    : playlistDialog.mode === 'restore-backup'
                      ? 'Restaurar copia'
                      : 'Eliminar playlist'}
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-secondary)' }}>
              {playlistDialog.mode === 'create'
                ? 'Escribe un nombre o pega un enlace de Apple Music.'
                : playlistDialog.mode === 'create-with-track'
                  ? `Se añadirá "${playlistDialog.track.title}".`
                  : playlistDialog.mode === 'rename'
                    ? 'Ingresa el nuevo nombre para tu playlist.'
                    : playlistDialog.mode === 'import-apple'
                      ? 'Pega el enlace compartido de tu playlist pública de Apple Music.'
                      : playlistDialog.mode === 'restore-backup'
                        ? `Esto reemplazará tus playlists y favoritas actuales con "${playlistDialog.fileName}" (${playlistDialog.playlists?.length ?? 0} playlists, ${playlistDialog.favorites?.length ?? 0} favoritas).`
                        : `¿Seguro que quieres eliminar "${playlistDialog.name}"?`}
            </p>

            {playlistDialog.mode !== 'delete' && playlistDialog.mode !== 'restore-backup' && (
              <input
                type="text"
                autoFocus
                className="modal-input"
                placeholder={
                  playlistDialog.mode === 'import-apple'
                    ? 'https://music.apple.com/...'
                    : 'Nombre de la playlist'
                }
                value={playlistDialog.value}
                onChange={(e) =>
                  setPlaylistDialog((prev) =>
                    prev && prev.mode !== 'delete' && prev.mode !== 'restore-backup'
                      ? { ...prev, value: e.target.value }
                      : prev
                  )
                }
              />
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="modal-btn cancel"
                onClick={() => setPlaylistDialog(null)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="modal-btn confirm"
                disabled={
                  playlistDialog.mode !== 'delete' &&
                  playlistDialog.mode !== 'restore-backup' &&
                  !playlistDialog.value.trim()
                }
              >
                {playlistDialog.mode === 'delete'
                  ? 'Eliminar'
                  : playlistDialog.mode === 'restore-backup'
                    ? 'Restaurar'
                    : playlistDialog.mode === 'rename'
                      ? 'Guardar'
                      : playlistDialog.mode === 'import-apple'
                        ? 'Importar'
                        : 'Crear'}
              </button>
            </div>
          </form>
        </div>
      )}

      {syncModalOpen && (
        <div
          className="modal-overlay"
          onClick={() => setSyncModalOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 21, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cloud size={22} color="#ff6b81" /> Respaldo en la nube
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--text-secondary)' }}>
              Escribe tu nombre o código para sincronizar tus playlists, favoritas y radios entre tu celular y esta TV.
            </p>
            <input
              type="text"
              className="modal-input"
              placeholder="Ej: hjalmar"
              value={syncInput}
              onChange={(e) => setSyncInput(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              autoFocus
            />
            {syncStatus && (
              <p style={{ margin: '10px 0 0', fontSize: 13, color: '#ff6b81', fontWeight: 600 }}>
                {syncStatus}
              </p>
            )}
            <div className="modal-actions" style={{ flexWrap: 'wrap', gap: 8, marginTop: 18 }}>
              <button
                type="button"
                className="modal-btn cancel"
                onClick={() => setSyncModalOpen(false)}
              >
                Cerrar
              </button>
              {syncProfile && normalizeSyncKey(syncInput) === syncProfile ? (
                <>
                  <button
                    type="button"
                    className="modal-btn cancel"
                    disabled={syncBusy}
                    onClick={() => pullCloudBackup(syncProfile, 'restore')}
                  >
                    Restaurar
                  </button>
                  <button
                    type="button"
                    className="modal-btn confirm"
                    disabled={syncBusy}
                    onClick={() => pushCloudBackup(syncProfile, false)}
                  >
                    Guardar ahora
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="modal-btn confirm"
                  disabled={syncBusy || normalizeSyncKey(syncInput).length < 2}
                  onClick={() => pullCloudBackup(syncInput, 'connect')}
                >
                  {syncBusy ? 'Conectando...' : 'Sincronizar'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
