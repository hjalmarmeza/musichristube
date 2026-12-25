import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Globe,
  Heart,
  Loader2,
  Pause,
  Play,
  Radio as RadioIcon,
  Search,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { Track } from './types';

export type TvGeoFav = {
  stationuuid: string;
  name?: string;
  url?: string;
  url_resolved?: string;
  favicon?: string;
  tags?: string;
  country?: string;
  state?: string;
  city?: string;
};

type ApiStation = {
  stationuuid: string;
  name: string;
  url?: string;
  url_resolved?: string;
  favicon?: string;
  tags?: string;
  country?: string;
  state?: string;
  city?: string;
  clickcount?: number;
};

type ApiCountry = {
  name: string;
  stationcount?: number;
};

type ApiCity = {
  name: string;
  count: number;
};

type RadioSubTab = 'live' | 'favorites' | 'trends';

const SERVERS = [
  'https://de1.api.radio-browser.info/json',
  'https://de2.api.radio-browser.info/json',
  'https://all.api.radio-browser.info/json',
];

const QUICK_DESTINATIONS: Array<{ label: string; country: string; city: string; flag: string }> = [
  { flag: '🇵🇪', label: 'Lima, Perú', country: 'Peru', city: 'Lima' },
  { flag: '🇪🇸', label: 'Madrid, España', country: 'Spain', city: 'Madrid' },
  { flag: '🇲🇽', label: 'CDMX, México', country: 'Mexico', city: 'Ciudad de México' },
  { flag: '🇦🇷', label: 'Buenos Aires', country: 'Argentina', city: 'Buenos Aires' },
  { flag: '🇨🇴', label: 'Bogotá, Colombia', country: 'Colombia', city: 'Bogotá' },
  { flag: '🇺🇸', label: 'Miami, USA', country: 'The United States Of America', city: 'Miami' },
];

const FALLBACK_COUNTRIES: ApiCountry[] = [
  'Peru',
  'Spain',
  'Mexico',
  'Argentina',
  'Colombia',
  'Chile',
  'Ecuador',
  'Bolivia',
  'Uruguay',
  'Paraguay',
  'Venezuela',
  'Costa Rica',
  'Panama',
  'Guatemala',
  'Dominican Republic',
  'The United States Of America',
  'Brazil',
  'Canada',
  'Italy',
  'France',
  'Germany',
  'Portugal',
].map((name) => ({ name, stationcount: 100 }));

const GENRE_FILTERS: Array<{ id: string; label: string; match: string[] }> = [
  { id: 'all', label: 'Todas', match: [] },
  { id: 'salsa', label: 'Salsa', match: ['salsa', 'tropical', 'latin'] },
  { id: 'rock', label: 'Rock', match: ['rock', 'classic rock', 'indie', 'alt'] },
  { id: 'balada', label: 'Baladas', match: ['balada', 'romantic', 'romántica', 'bolero', 'love'] },
  { id: 'pop', label: 'Pop', match: ['pop', 'hits', 'top 40', 'urban'] },
  { id: 'noticias', label: 'Noticias', match: ['news', 'noticias', 'talk', 'info', 'deporte'] },
  { id: 'cumbia', label: 'Cumbia', match: ['cumbia', 'chicha', 'fiesta'] },
  { id: 'retro', label: '80s / 90s', match: ['80s', '90s', 'retro', 'oldies', 'classic', 'recuerdo'] },
];

const VERIFIED_PERU_STATIONS: ApiStation[] = [
  {
    stationuuid: 'pe-crp-radiomar-1063',
    name: 'Radiomar 106.3 FM',
    url: 'https://mdstrm.com/audio/6839e261d2efddf5bfbc2d3d/icecast.audio',
    url_resolved: 'https://mdstrm.com/audio/6839e261d2efddf5bfbc2d3d/icecast.audio',
    favicon: 'https://mmo.aiircdn.com/766/66390ff00cacd.png',
    tags: 'salsa, tropical, timba, musica peruana',
    country: 'Peru',
    state: 'Lima',
    city: 'Lima',
  },
  {
    stationuuid: 'pe-crp-magica-883',
    name: 'Radio Mágica 88.3 FM',
    url: 'https://mdstrm.com/audio/6839e28eb3fdc597ac2e2e43/icecast.audio',
    url_resolved: 'https://mdstrm.com/audio/6839e28eb3fdc597ac2e2e43/icecast.audio',
    favicon: 'https://mmo.aiircdn.com/766/64637f9984614.png',
    tags: 'classic rock, oldies, 60s, 70s, 80s, musica en ingles',
    country: 'Peru',
    state: 'Lima',
    city: 'Lima',
  },
  {
    stationuuid: 'pe-crp-ritmo-romantica-931',
    name: 'Radio Ritmo Romántica 93.1 FM',
    url: 'https://mdstrm.com/audio/6839e2376607bdf6b2fcde27/icecast.audio',
    url_resolved: 'https://mdstrm.com/audio/6839e2376607bdf6b2fcde27/icecast.audio',
    favicon: 'https://mmo.aiircdn.com/766/6a97035cd37a8910818.png',
    tags: 'baladas, pop latino, romantica, amor, bachata',
    country: 'Peru',
    state: 'Lima',
    city: 'Lima',
  },
  {
    stationuuid: 'pe-crp-la-inolvidable-937',
    name: 'Radio La Inolvidable 93.7 FM',
    url: 'https://mdstrm.com/audio/6839e24cf4eacd81ada4e6b4/icecast.audio',
    url_resolved: 'https://mdstrm.com/audio/6839e24cf4eacd81ada4e6b4/icecast.audio',
    favicon: 'https://mmo.aiircdn.com/766/69c18f5b26674.png',
    tags: 'baladas del recuerdo, boleros, clasicos, nueva ola, 70s, 80s',
    country: 'Peru',
    state: 'Lima',
    city: 'Lima',
  },
];

const VERIFIED_NY_STATIONS: ApiStation[] = [
  {
    stationuuid: 'us-sbs-mega-979-ny',
    name: 'La Mega 97.9 FM (New York)',
    url: 'https://liveaudio.lamusica.com/NY_WSKQ_icy',
    url_resolved: 'https://liveaudio.lamusica.com/NY_WSKQ_icy',
    favicon: 'https://cdn-radiotime-logos.tunein.com/s27457q.png',
    tags: 'salsa, merengue, reggaeton, bachata, latino, new york, wskq',
    country: 'United States',
    state: 'New York',
    city: 'New York',
  },
];

// National Lima FM stations that often have an empty `state` field in Radio-Browser
const LIMA_NATIONAL_KEYWORDS = [
  'rpp',
  'nueva q',
  'la zona',
  'moda',
  'planeta',
  'oxigeno',
  'studio 92',
  'felicidad',
  'corazon',
  'onda cero',
  'exitosa',
  'panamericana',
  'mega mix',
  'karibena',
  'nacional del peru',
  'capital',
  'oasis',
];

const PERU_VERIFIED_DUP_KEYWORDS = [
  'radiomar',
  'magica',
  'ritmo romantica',
  'la inolvidable',
  'inolvidable',
];

const LS_COUNTRY = 'georadio_selected_country';
const LS_CITY = 'georadio_selected_city';
const LS_COUNTRIES_CACHE = 'georadio_api_countries_v1';
const CACHE_TTL_MS = 10 * 60 * 1000;

const memCountryStations = new Map<string, { ts: number; data: ApiStation[] }>();
let memCountries: { ts: number; data: ApiCountry[] } | null = null;
let preferredMirror = 0;

function norm(s: string | undefined | null): string {
  return (s || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cleanName(raw: string): string {
  return (raw || 'Emisora FM').replace(/\s+/g, ' ').trim();
}

function extractFreq(name: string): string {
  const m = (name || '').match(/(\d{2,3}(?:[.,]\d)?)\s*(fm|am)\b/i);
  if (m) return `${m[1].replace(',', '.')} ${m[2].toUpperCase()}`;
  return 'EN VIVO';
}

const STATION_FALLBACK_LOGOS: Array<{ match: string; url: string }> = [
  { match: 'panamericana salsa', url: 'https://static-media.streema.com/media/cache/99/d3/99d31f4c09ef98718c646917093910a7.jpg' },
  { match: 'panamericana', url: 'https://static-media.streema.com/media/cache/99/d3/99d31f4c09ef98718c646917093910a7.jpg' },
  { match: 'radiomar', url: 'https://mmo.aiircdn.com/766/66390ff00cacd.png' },
  { match: 'magica', url: 'https://mmo.aiircdn.com/766/64637f9984614.png' },
  { match: 'ritmo romantica', url: 'https://mmo.aiircdn.com/766/6a97035cd37a8910818.png' },
  { match: 'inolvidable', url: 'https://mmo.aiircdn.com/766/69c18f5b26674.png' },
  { match: 'nueva q', url: 'https://mmo.aiircdn.com/766/65031e39d87f6.png' },
  { match: 'rpp', url: 'https://mds.rpp-noticias.io/static/img/logo-rpp.png' },
];

const POSTER_GRADIENTS = [
  'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
  'linear-gradient(135deg, #db2777 0%, #7c3aed 100%)',
  'linear-gradient(135deg, #0d9488 0%, #0284c7 100%)',
  'linear-gradient(135deg, #e11d48 0%, #ea580c 100%)',
  'linear-gradient(135deg, #4338ca 0%, #1d4ed8 100%)',
  'linear-gradient(135deg, #059669 0%, #0f766e 100%)',
  'linear-gradient(135deg, #9333ea 0%, #db2777 100%)',
  'linear-gradient(135deg, #b91c1c 0%, #9f1239 100%)',
];

function getPosterGradient(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return POSTER_GRADIENTS[Math.abs(h) % POSTER_GRADIENTS.length];
}

function getStationMonogram(rawName: string): string {
  const cleaned = cleanName(rawName)
    .replace(/\b(radio|fm|am|peru|perú|lima|en vivo|online|stereo)\b/gi, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'FM';
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  return (words[0][0] + (words[1][0] || '') + (words[2]?.[0] || '')).toUpperCase();
}

function resolveStationArt(s: { favicon?: string; name?: string }): string {
  if (s.favicon && s.favicon.startsWith('https://')) return s.favicon;
  const n = norm(s.name);
  const hit = STATION_FALLBACK_LOGOS.find((e) => n.includes(e.match));
  return hit ? hit.url : '';
}

function stationToTrack(s: ApiStation | TvGeoFav): Track {
  const tags = (s.tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' · ');
  const place = [s.city || s.state, s.country].filter(Boolean).join(', ');
  return {
    id: `geo-${s.stationuuid}`,
    title: cleanName(s.name || 'Emisora FM'),
    artist: tags || place || 'Radio en vivo',
    album: place || 'Radio Mundial',
    artwork: resolveStationArt(s) || './icon.svg',
    streamUrl: s.url_resolved || s.url || '',
  };
}

function dedupeStations(list: ApiStation[]): ApiStation[] {
  const seen = new Set<string>();
  const out: ApiStation[] = [];
  for (const s of list) {
    if (!s || !(s.url_resolved || s.url)) continue;
    const key = s.stationuuid || `${norm(s.name)}|${s.url_resolved || s.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

async function fetchRadioBrowser<T>(endpoint: string): Promise<T[]> {
  for (let i = 0; i < SERVERS.length; i++) {
    const idx = (preferredMirror + i) % SERVERS.length;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(`${SERVERS[idx]}${endpoint}`, { signal: controller.signal });
      window.clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json();
      if (Array.isArray(json)) {
        preferredMirror = idx;
        return json as T[];
      }
    } catch {
      window.clearTimeout(timer);
    }
  }
  return [];
}

async function loadCountriesApi(): Promise<ApiCountry[]> {
  if (memCountries && Date.now() - memCountries.ts < CACHE_TTL_MS && memCountries.data.length > 0) {
    return memCountries.data;
  }
  const fresh = await fetchRadioBrowser<ApiCountry>(
    '/countries?order=stationcount&reverse=true&limit=200'
  );
  if (fresh.length > 0) {
    const cleaned = fresh.filter((c) => c && c.name && (c.stationcount ?? 0) > 0);
    memCountries = { ts: Date.now(), data: cleaned };
    try {
      localStorage.setItem(LS_COUNTRIES_CACHE, JSON.stringify(cleaned));
    } catch {}
    return cleaned;
  }
  try {
    const raw = localStorage.getItem(LS_COUNTRIES_CACHE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return FALLBACK_COUNTRIES;
}

async function loadCountryCatalog(country: string): Promise<ApiStation[]> {
  const key = norm(country);
  if (!key) return [];
  const cached = memCountryStations.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS && cached.data.length > 0) {
    return cached.data;
  }
  const data = await fetchRadioBrowser<ApiStation>(
    `/stations/search?country=${encodeURIComponent(country)}&hidebroken=true&order=clickcount&reverse=true&limit=1000`
  );
  const cleaned = dedupeStations(data);
  if (cleaned.length > 0) {
    memCountryStations.set(key, { ts: Date.now(), data: cleaned });
  }
  return cleaned;
}

function buildCitiesFromCatalog(stations: ApiStation[]): ApiCity[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const s of stations) {
    const raw = (s.state || s.city || '').trim();
    if (!raw || raw.length > 36) continue;
    const key = norm(raw);
    const prev = counts.get(key);
    if (prev) prev.count += 1;
    else counts.set(key, { name: raw, count: 1 });
  }
  return Array.from(counts.values()).sort((a, b) => b.count - a.count);
}

function filterByCity(stations: ApiStation[], city: string, country = ''): ApiStation[] {
  const cNorm = norm(country);
  const isPeru = cNorm.includes('peru');
  const isUSA = cNorm.includes('united states') || cNorm === 'usa';
  const cityNorm = norm(city);

  let result: ApiStation[];
  if (!city) {
    result = [...stations];
  } else {
    const aliases = [cityNorm];
    if (cityNorm === 'ciudad de mexico') aliases.push('cdmx', 'mexico city', 'distrito federal');
    if (cityNorm === 'new york') aliases.push('nyc');
    const isLima = isPeru && cityNorm.includes('lima');

    const hits = stations.filter((s) => {
      const sState = norm(s.state);
      const sCity = norm(s.city);
      const sName = norm(s.name);
      const sTags = norm(s.tags);
      if (
        aliases.some(
          (a) => sState.includes(a) || sCity.includes(a) || sName.includes(a) || sTags.includes(a)
        )
      ) {
        return true;
      }
      // Keep major national Lima FM stations (e.g., RPP Noticias, Nueva Q, La Zona) even when state is blank
      if (isLima && !sState && !sCity) {
        return LIMA_NATIONAL_KEYWORDS.some((kw) => sName.includes(kw));
      }
      return false;
    });
    result = hits.length > 0 ? hits : [...stations];
  }

  // Merge verified CRP Peru stations cleanly at the top (matching GeoRadio)
  if (isPeru && (!city || cityNorm.includes('lima'))) {
    result = result.filter((s) => {
      const n = norm(s.name);
      // Keep FMLima boleros/romanticas, only dedupe the exact 4 CRP stations we pin
      if (n.includes('fmlima')) return true;
      return !PERU_VERIFIED_DUP_KEYWORDS.some((kw) => n.includes(kw));
    });
    result = [...VERIFIED_PERU_STATIONS, ...result];
  } else if (isUSA && (!city || cityNorm.includes('york'))) {
    result = result.filter((s) => {
      const n = norm(s.name);
      return !n.includes('wskq') && !n.includes('la mega 97.9') && !n.includes('mega 97.9');
    });
    result = [...VERIFIED_NY_STATIONS, ...result];
  }

  return dedupeStations(result);
}

type Props = {
  geoFavs: TvGeoFav[];
  onUpdateGeoFavs: (next: TvGeoFav[]) => void;
  currentTrack: Track | null;
  isPlaying: boolean;
  onPlayStation: (track: Track, list: Track[]) => void;
  onTogglePlay: () => void;
  onNotify: (msg: string) => void;
};

export default function TvRadioView({
  geoFavs,
  onUpdateGeoFavs,
  currentTrack,
  isPlaying,
  onPlayStation,
  onTogglePlay,
  onNotify,
}: Props) {
  const [subTab, setSubTab] = useState<RadioSubTab>('live');
  const [country, setCountry] = useState<string>(
    () => localStorage.getItem(LS_COUNTRY) || 'Peru'
  );
  const [city, setCity] = useState<string>(() => localStorage.getItem(LS_CITY) || 'Lima');
  const [stations, setStations] = useState<ApiStation[]>([]);
  const [trends, setTrends] = useState<ApiStation[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [genreId, setGenreId] = useState('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ApiStation[] | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [failedArt, setFailedArt] = useState<Record<string, boolean>>({});

  // Apple TV Country / City Visual Picker
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerStep, setPickerStep] = useState<'country' | 'city'>('country');
  const [countries, setCountries] = useState<ApiCountry[]>([]);
  const [countryFilter, setCountryFilter] = useState('');
  const [pendingCountry, setPendingCountry] = useState<string>('');
  const [cities, setCities] = useState<ApiCity[]>([]);
  const [loadingPicker, setLoadingPicker] = useState(false);
  const reqIdRef = useRef(0);

  const favIds = useMemo(() => new Set(geoFavs.map((f) => f.stationuuid)), [geoFavs]);

  // Load stations for active country / city
  useEffect(() => {
    let alive = true;
    const myReq = ++reqIdRef.current;
    setLoading(true);
    setErrorMsg(null);
    setVisibleLimit(60);

    loadCountryCatalog(country)
      .then((catalog) => {
        if (!alive || myReq !== reqIdRef.current) return;
        const filtered = filterByCity(catalog, city, country);
        setStations(filtered);
        if (filtered.length === 0) {
          setErrorMsg('No se encontraron emisoras para esta ubicación.');
        }
      })
      .catch(() => {
        if (!alive || myReq !== reqIdRef.current) return;
        setErrorMsg('No se pudo conectar con el catálogo de radios.');
      })
      .finally(() => {
        if (alive && myReq === reqIdRef.current) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [country, city]);

  // Load trends lazily when opening Tendencias
  useEffect(() => {
    if (subTab !== 'trends' || trends.length > 0) return;
    let alive = true;
    setLoading(true);
    fetchRadioBrowser<ApiStation>(
      '/stations/search?hidebroken=true&order=clickcount&reverse=true&limit=60'
    )
      .then((res) => {
        if (!alive) return;
        setTrends(dedupeStations(res));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [subTab, trends.length]);

  // Debounced search against current catalog + Radio-Browser
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      const qNorm = norm(q);
      const localHits = stations.filter((s) =>
        `${norm(s.name)} ${norm(s.tags)} ${norm(s.state)} ${norm(s.city)}`.includes(qNorm)
      );
      if (localHits.length >= 12) {
        setSearchResults(localHits);
        return;
      }
      const remote = await fetchRadioBrowser<ApiStation>(
        `/stations/search?name=${encodeURIComponent(q)}&hidebroken=true&order=clickcount&reverse=true&limit=40`
      );
      setSearchResults(dedupeStations([...localHits, ...remote]));
    }, 320);
    return () => window.clearTimeout(timer);
  }, [searchQuery, stations]);

  // Close picker cleanly on Escape
  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.keyCode === 10009) {
        e.preventDefault();
        e.stopPropagation();
        if (pickerStep === 'city') {
          setPickerStep('country');
        } else {
          setPickerOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pickerOpen, pickerStep]);

  const openLocationPicker = async () => {
    setPickerOpen(true);
    setPickerStep('country');
    setCountryFilter('');
    if (countries.length === 0) {
      setLoadingPicker(true);
      const list = await loadCountriesApi();
      setCountries(list);
      setLoadingPicker(false);
    }
  };

  const applyLocation = (nextCountry: string, nextCity: string) => {
    setCountry(nextCountry);
    setCity(nextCity);
    setSubTab('live');
    setGenreId('all');
    setSearchQuery('');
    setSearchResults(null);
    setSearchOpen(false);
    try {
      localStorage.setItem(LS_COUNTRY, nextCountry);
      if (nextCity) localStorage.setItem(LS_CITY, nextCity);
      else localStorage.removeItem(LS_CITY);
    } catch {}
    setPickerOpen(false);
    onNotify(nextCity ? `Radio: ${nextCity}, ${nextCountry}` : `Radio: ${nextCountry}`);
  };

  const chooseCountryInPicker = async (cName: string) => {
    setPendingCountry(cName);
    setPickerStep('city');
    setCities([]);
    setLoadingPicker(true);
    const catalog = await loadCountryCatalog(cName);
    setCities(buildCitiesFromCatalog(catalog).slice(0, 48));
    setLoadingPicker(false);
  };

  const toggleFavorite = (s: ApiStation | TvGeoFav) => {
    const exists = favIds.has(s.stationuuid);
    const next = exists
      ? geoFavs.filter((f) => f.stationuuid !== s.stationuuid)
      : [
          {
            stationuuid: s.stationuuid,
            name: cleanName(s.name || 'Emisora FM'),
            url: s.url || s.url_resolved || '',
            url_resolved: s.url_resolved || s.url || '',
            favicon: s.favicon || '',
            tags: s.tags || '',
            country: s.country || '',
            state: s.state || '',
            city: s.city || '',
          },
          ...geoFavs,
        ];
    onUpdateGeoFavs(next);
    onNotify(
      exists
        ? `"${cleanName(s.name || 'Emisora')}" quitada de favoritas`
        : `"${cleanName(s.name || 'Emisora')}" guardada en favoritas`
    );
  };

  const activeSourceList: Array<ApiStation | TvGeoFav> = useMemo(() => {
    if (searchResults !== null) return searchResults;
    if (subTab === 'favorites') return geoFavs;
    if (subTab === 'trends') return trends;
    const genre = GENRE_FILTERS.find((g) => g.id === genreId);
    if (!genre || genre.match.length === 0) return stations;
    return stations.filter((s) => {
      const hay = `${norm(s.tags)} ${norm(s.name)}`;
      return genre.match.some((kw) => hay.includes(norm(kw)));
    });
  }, [searchResults, subTab, geoFavs, trends, genreId, stations]);

  const displayedStations = activeSourceList.slice(0, visibleLimit);
  const queueTracks = useMemo(
    () => activeSourceList.map((s) => stationToTrack(s)),
    [activeSourceList]
  );

  const heroStation: ApiStation | TvGeoFav | null = useMemo(() => {
    if (currentTrack?.id?.startsWith('geo-')) {
      const uuid = currentTrack.id.slice(4);
      const found =
        activeSourceList.find((s) => s.stationuuid === uuid) ||
        geoFavs.find((s) => s.stationuuid === uuid) ||
        stations.find((s) => s.stationuuid === uuid);
      if (found) return found;
    }
    return activeSourceList[0] || stations[0] || null;
  }, [currentTrack?.id, activeSourceList, geoFavs, stations]);

  const locationLabel = city ? `${city}, ${country}` : country || 'Mundial';

  const filteredCountries = useMemo(() => {
    const q = norm(countryFilter);
    const list = countries.length > 0 ? countries : FALLBACK_COUNTRIES;
    if (!q) return list.slice(0, 60);
    return list.filter((c) => norm(c.name).includes(q)).slice(0, 60);
  }, [countries, countryFilter]);

  const renderArt = (s: ApiStation | TvGeoFav, sizeClass: string) => {
    const url = resolveStationArt(s);
    if (!url || failedArt[s.stationuuid]) {
      const grad = getPosterGradient(s.name || s.stationuuid);
      const mono = getStationMonogram(s.name || 'FM');
      const shortGenre = (s.tags || '').split(',')[0]?.trim().toUpperCase() || 'EN VIVO';
      return (
        <div
          className={`tv-radio-art-poster ${sizeClass}`}
          style={{ background: grad }}
        >
          <span className="tv-radio-poster-mono">{mono}</span>
          {sizeClass === 'card' && (
            <span className="tv-radio-poster-tag">{shortGenre.slice(0, 14)}</span>
          )}
        </div>
      );
    }
    return (
      <img
        src={url}
        alt={cleanName(s.name || 'Emisora')}
        loading="lazy"
        decoding="async"
        className={`tv-radio-art-img ${sizeClass}`}
        onError={() =>
          setFailedArt((prev) =>
            prev[s.stationuuid] ? prev : { ...prev, [s.stationuuid]: true }
          )
        }
      />
    );
  };

  const heroTrack = heroStation ? stationToTrack(heroStation) : null;
  const heroIsCurrent = Boolean(heroTrack && currentTrack?.id === heroTrack.id);
  const heroPlaying = heroIsCurrent && isPlaying;
  const heroFav = Boolean(heroStation && favIds.has(heroStation.stationuuid));

  return (
    <div className="tv-radio-page">
      {/* Single clean Apple TV header */}
      <div className="tv-radio-header">
        <div className="tv-radio-header-left">
          <h1 className="tv-radio-title">Radio</h1>
          <div className="tv-radio-tabs">
            <button
              className={`tv-radio-pill ${subTab === 'live' && searchResults === null ? 'active' : ''}`}
              onClick={() => {
                setSubTab('live');
                setSearchQuery('');
                setSearchResults(null);
              }}
            >
              <RadioIcon size={17} />
              <span>En vivo</span>
            </button>
            <button
              className={`tv-radio-pill ${subTab === 'favorites' && searchResults === null ? 'active' : ''}`}
              onClick={() => {
                setSubTab('favorites');
                setSearchQuery('');
                setSearchResults(null);
              }}
            >
              <Heart size={17} />
              <span>Favoritas{geoFavs.length > 0 ? ` (${geoFavs.length})` : ''}</span>
            </button>
            <button
              className={`tv-radio-pill ${subTab === 'trends' && searchResults === null ? 'active' : ''}`}
              onClick={() => {
                setSubTab('trends');
                setSearchQuery('');
                setSearchResults(null);
              }}
            >
              <TrendingUp size={17} />
              <span>Tendencias</span>
            </button>
          </div>
        </div>

        <div className="tv-radio-header-right">
          <button
            className="tv-radio-pill tv-radio-location-btn"
            onClick={openLocationPicker}
          >
            <Globe size={18} />
            <span>{locationLabel}</span>
          </button>
          <button
            className={`tv-radio-pill ${searchOpen ? 'active' : ''}`}
            onClick={() => {
              if (searchOpen) {
                setSearchOpen(false);
                setSearchQuery('');
                setSearchResults(null);
              } else {
                setSearchOpen(true);
              }
            }}
            aria-label="Buscar emisora"
          >
            <Search size={18} />
            <span>Buscar</span>
          </button>
        </div>
      </div>

      {/* Expandable clean TV search bar */}
      {searchOpen && (
        <div className="tv-radio-search-bar">
          <Search size={20} color="rgba(255,255,255,0.6)" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar emisora, género o frecuencia..."
            autoFocus
          />
          {searchQuery && (
            <button
              className="tv-radio-clear-btn"
              onClick={() => {
                setSearchQuery('');
                setSearchResults(null);
              }}
              aria-label="Limpiar búsqueda"
            >
              <X size={18} />
            </button>
          )}
        </div>
      )}

      {/* Apple TV Hero Showcase */}
      {heroStation && heroTrack && (
        <section className="tv-radio-hero">
          <div className="tv-radio-hero-art">{renderArt(heroStation, 'hero')}</div>
          <div className="tv-radio-hero-info">
            <div className="tv-radio-hero-badge">
              <span className="tv-radio-live-dot" />
              <span>{heroPlaying ? 'SONANDO AHORA' : 'DESTACADA · EN VIVO'}</span>
              {heroStation.country && <span className="tv-radio-sep">·</span>}
              {heroStation.country && (
                <span>
                  {[heroStation.city || heroStation.state, heroStation.country]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              )}
            </div>
            <h2 className="tv-radio-hero-title">{heroTrack.title}</h2>
            <p className="tv-radio-hero-sub">{heroTrack.artist}</p>
            <div className="tv-radio-hero-actions">
              <button
                className="tv-radio-hero-play"
                onClick={() => {
                  if (heroIsCurrent) onTogglePlay();
                  else onPlayStation(heroTrack, queueTracks.length > 0 ? queueTracks : [heroTrack]);
                }}
              >
                {heroPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                <span>{heroPlaying ? 'Pausar' : 'Escuchar'}</span>
              </button>
              <button
                className={`tv-radio-hero-fav ${heroFav ? 'is-fav' : ''}`}
                onClick={() => toggleFavorite(heroStation)}
              >
                <Heart size={20} fill={heroFav ? 'currentColor' : 'none'} />
                <span>{heroFav ? 'En favoritas' : 'Guardar'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Big sofa-readable genre chips */}
      {subTab === 'live' && searchResults === null && (
        <div className="tv-radio-genres">
          {GENRE_FILTERS.map((g) => (
            <button
              key={g.id}
              className={`tv-radio-chip ${genreId === g.id ? 'active' : ''}`}
              onClick={() => {
                setGenreId(g.id);
                setVisibleLimit(40);
              }}
            >
              {g.label}
            </button>
          ))}
        </div>
      )}

      {/* Section Heading */}
      <div className="tv-radio-section-head">
        <h3>
          {searchResults !== null
            ? `Resultados para "${searchQuery}"`
            : subTab === 'favorites'
              ? 'Tus emisoras favoritas'
              : subTab === 'trends'
                ? 'Más escuchadas del mundo'
                : `Emisoras de ${locationLabel}`}
        </h3>
        <span>{activeSourceList.length} en vivo</span>
      </div>

      {/* Loading / Empty / 4-column Apple TV Grid */}
      {loading && activeSourceList.length === 0 ? (
        <div className="tv-radio-state">
          <Loader2 size={32} className="spin" />
          <span>Cargando emisoras en vivo...</span>
        </div>
      ) : activeSourceList.length === 0 ? (
        <div className="tv-radio-state">
          <RadioIcon size={36} opacity={0.5} />
          <span>
            {errorMsg ||
              (subTab === 'favorites'
                ? 'Aún no tienes emisoras favoritas. Guarda cualquiera con el corazón.'
                : 'No se encontraron emisoras con ese filtro.')}
          </span>
        </div>
      ) : (
        <>
          <div className="tv-radio-grid">
            {displayedStations.map((s) => {
              const track = stationToTrack(s);
              const isCurrent = currentTrack?.id === track.id;
              const isFav = favIds.has(s.stationuuid);
              const freq = extractFreq(s.name || '');
              return (
                <div
                  key={s.stationuuid}
                  className={`tv-radio-card ${isCurrent ? 'is-playing' : ''}`}
                  tabIndex={0}
                  onClick={() => {
                    if (isCurrent) onTogglePlay();
                    else onPlayStation(track, queueTracks);
                  }}
                >
                  <div className="tv-radio-card-art-wrap">
                    <div
                      className={`tv-radio-card-art ${
                        !resolveStationArt(s) || failedArt[s.stationuuid] ? 'is-poster' : ''
                      }`}
                    >
                      {renderArt(s, 'card')}
                    </div>
                    <span className={`tv-radio-freq ${isCurrent && isPlaying ? 'live' : ''}`}>
                      {isCurrent && isPlaying ? 'SONANDO' : freq}
                    </span>
                    <button
                      className={`tv-radio-card-fav ${isFav ? 'is-fav' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(s);
                      }}
                      aria-label={isFav ? 'Quitar de favoritas' : 'Guardar en favoritas'}
                    >
                      <Heart size={18} fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <div className="tv-radio-card-body">
                    <div className="tv-radio-card-name">{track.title}</div>
                    <div className="tv-radio-card-meta">{track.artist}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {activeSourceList.length > visibleLimit && (
            <div className="tv-radio-more-wrap">
              <button
                className="tv-radio-pill"
                onClick={() => setVisibleLimit((n) => n + 40)}
              >
                Ver más emisoras ({activeSourceList.length - visibleLimit} restantes)
              </button>
            </div>
          )}
        </>
      )}

      {/* Apple TV Full-Screen Visual Country & City Picker (replaces native <select>) */}
      {pickerOpen && (
        <div
          className="modal-overlay tv-radio-picker-overlay"
          onClick={() => setPickerOpen(false)}
        >
          <div className="tv-radio-picker" onClick={(e) => e.stopPropagation()}>
            <div className="tv-radio-picker-head">
              <div className="tv-radio-picker-title-wrap">
                {pickerStep === 'city' ? (
                  <button
                    className="tv-radio-pill"
                    onClick={() => setPickerStep('country')}
                  >
                    <ChevronLeft size={18} />
                    <span>Países</span>
                  </button>
                ) : (
                  <Globe size={26} color="#ff4d6d" />
                )}
                <div>
                  <h2>
                    {pickerStep === 'city' ? pendingCountry : 'Sintonizador Mundial'}
                  </h2>
                  <p>
                    {pickerStep === 'city'
                      ? 'Elige una ciudad o todas las emisoras del país'
                      : 'Selecciona un destino destacado o cualquier país'}
                  </p>
                </div>
              </div>
              <button
                className="tv-radio-pill"
                onClick={() => setPickerOpen(false)}
              >
                <X size={18} />
                <span>Cerrar</span>
              </button>
            </div>

            {pickerStep === 'country' ? (
              <>
                <div className="tv-radio-picker-section-label">
                  <Sparkles size={15} />
                  <span>DESTINOS DESTACADOS</span>
                </div>
                <div className="tv-radio-picker-quick">
                  {QUICK_DESTINATIONS.map((d) => (
                    <button
                      key={d.label}
                      className="tv-radio-picker-btn is-quick"
                      onClick={() => applyLocation(d.country, d.city)}
                    >
                      <span className="tv-radio-flag">{d.flag}</span>
                      <span>{d.label}</span>
                    </button>
                  ))}
                </div>

                <div className="tv-radio-search-bar" style={{ marginBottom: 14 }}>
                  <Search size={19} color="rgba(255,255,255,0.6)" />
                  <input
                    type="text"
                    value={countryFilter}
                    onChange={(e) => setCountryFilter(e.target.value)}
                    placeholder="Filtrar país..."
                  />
                </div>

                {loadingPicker ? (
                  <div className="tv-radio-state">
                    <Loader2 size={28} className="spin" />
                    <span>Cargando países...</span>
                  </div>
                ) : (
                  <div className="tv-radio-picker-grid">
                    {filteredCountries.map((c) => (
                      <button
                        key={c.name}
                        className={`tv-radio-picker-btn ${norm(c.name) === norm(country) ? 'active' : ''}`}
                        onClick={() => chooseCountryInPicker(c.name)}
                      >
                        <span className="tv-radio-btn-name">{c.name}</span>
                        {c.stationcount ? (
                          <span className="tv-radio-btn-count">{c.stationcount}</span>
                        ) : null}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="tv-radio-picker-quick" style={{ marginBottom: 14 }}>
                  <button
                    className="tv-radio-picker-btn is-quick"
                    onClick={() => applyLocation(pendingCountry, '')}
                  >
                    <Globe size={18} />
                    <span>Todas las ciudades de {pendingCountry}</span>
                  </button>
                </div>

                {loadingPicker ? (
                  <div className="tv-radio-state">
                    <Loader2 size={28} className="spin" />
                    <span>Cargando ciudades...</span>
                  </div>
                ) : cities.length === 0 ? (
                  <div className="tv-radio-state">
                    <span>Pulsa “Todas las ciudades” para escuchar todo {pendingCountry}.</span>
                  </div>
                ) : (
                  <div className="tv-radio-picker-grid">
                    {cities.map((c) => (
                      <button
                        key={c.name}
                        className={`tv-radio-picker-btn ${
                          norm(c.name) === norm(city) &&
                          norm(pendingCountry) === norm(country)
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => applyLocation(pendingCountry, c.name)}
                      >
                        <span className="tv-radio-btn-name">{c.name}</span>
                        <span className="tv-radio-btn-count">{c.count}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
