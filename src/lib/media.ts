import type { LinkProvider, MediaProvider, MediaSelection, LinkSelection } from '../types';

export class MediaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaValidationError';
  }
}

export interface ClassifiedUrl {
  url: string;
  provider: LinkProvider;
  providerId?: string;
  providerHash?: string;
  providerLabel: string;
  hostname: string;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const VIMEO_HOSTS = new Set([
  'vimeo.com',
  'www.vimeo.com',
  'm.vimeo.com',
  'player.vimeo.com',
]);

const DIRECT_EXTENSIONS = new Set([
  '.mp4',
  '.m4v',
  '.webm',
  '.ogv',
  '.ogg',
  '.mov',
  '.m3u8',
  '.mp3',
  '.m4a',
  '.aac',
  '.flac',
  '.wav',
  '.opus',
  '.oga',
]);

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{6,12}$/;
const VIMEO_HASH = /^[A-Za-z0-9]{6,40}$/;

export function normalizeHttpUrl(raw: string): string {
  const input = raw.trim();
  if (!input) throw new MediaValidationError('Informe uma URL.');
  if (input.length > 2048) throw new MediaValidationError('A URL é longa demais.');
  if (/[\u0000-\u001f\u007f\s]/.test(input)) {
    throw new MediaValidationError('A URL contém caracteres inválidos.');
  }

  let candidate = input;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    if (!/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(candidate)) {
      throw new MediaValidationError('URL inválida. Use um endereço http:// ou https://.');
    }
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new MediaValidationError('URL inválida. Confira o endereço e tente novamente.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new MediaValidationError('Apenas endereços http:// ou https:// são aceitos.');
  }
  if (!parsed.hostname) throw new MediaValidationError('A URL não possui um domínio válido.');
  if (parsed.username || parsed.password) {
    throw new MediaValidationError('Não inclua usuário ou senha na URL.');
  }
  return parsed.toString();
}

function parseYouTube(url: URL): { id: string; canonical: string } | null {
  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let id: string | null = null;
  const segments = url.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    id = segments[0] ?? null;
  } else if (url.pathname === '/watch') {
    id = url.searchParams.get('v');
  } else if (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live' || segments[0] === 'v') {
    id = segments[1] ?? null;
  }

  if (!id || !YOUTUBE_ID.test(id)) return null;
  return { id, canonical: `https://www.youtube.com/watch?v=${id}` };
}

function parseVimeo(url: URL): { id: string; hash?: string; canonical: string } | null {
  const host = url.hostname.toLowerCase();
  if (!VIMEO_HOSTS.has(host)) return null;

  const segments = url.pathname.split('/').filter(Boolean);
  const idIndex = segments.findIndex((segment) => VIMEO_ID.test(segment));
  if (idIndex === -1) return null;
  const id = segments[idIndex];

  let hash: string | undefined;
  const next = segments[idIndex + 1];
  if (next && VIMEO_HASH.test(next)) {
    hash = next;
  } else {
    const fromQuery = url.searchParams.get('h');
    if (fromQuery && VIMEO_HASH.test(fromQuery)) hash = fromQuery;
  }

  return {
    id,
    hash,
    canonical: `https://vimeo.com/${id}${hash ? `/${hash}` : ''}`,
  };
}

function isDirectMediaPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  for (const ext of DIRECT_EXTENSIONS) {
    if (lower.endsWith(ext)) return true;
  }
  return false;
}

function hostLabel(hostname: string): string {
  return hostname.replace(/^www\./i, '') || hostname;
}

/** Classifica uma URL em YouTube, Vimeo, mídia direta ou site externo. */
export function classifyUrl(raw: string): ClassifiedUrl {
  const normalized = normalizeHttpUrl(raw);
  const parsed = new URL(normalized);

  const youtube = parseYouTube(parsed);
  if (youtube) {
    return {
      url: youtube.canonical,
      provider: 'youtube',
      providerId: youtube.id,
      providerLabel: 'YouTube',
      hostname: 'youtube.com',
    };
  }

  const vimeo = parseVimeo(parsed);
  if (vimeo) {
    return {
      url: vimeo.canonical,
      provider: 'vimeo',
      providerId: vimeo.id,
      providerHash: vimeo.hash,
      providerLabel: 'Vimeo',
      hostname: 'vimeo.com',
    };
  }

  if (isDirectMediaPath(parsed.pathname)) {
    return {
      url: normalized,
      provider: 'direct',
      providerLabel: 'Mídia direta',
      hostname: hostLabel(parsed.hostname),
    };
  }

  return {
    url: normalized,
    provider: 'external',
    providerLabel: hostLabel(parsed.hostname),
    hostname: hostLabel(parsed.hostname),
  };
}

export function titleFromUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const classified = classifyUrl(raw);
    if (classified.provider === 'youtube') return `Vídeo no YouTube (${classified.providerId})`;
    if (classified.provider === 'vimeo') return `Vídeo no Vimeo (${classified.providerId})`;
    const segments = url.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (last) {
      const decoded = decodeURIComponent(last).replace(/\.[a-z0-9]{2,5}$/i, '');
      if (decoded.trim()) return decoded.slice(0, 120);
    }
    return classified.providerLabel;
  } catch {
    return 'Conteúdo compartilhado';
  }
}

export function sanitizeTitle(raw: string, fallback: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 120);
  return cleaned || fallback.slice(0, 120);
}

export function validateMediaSelection(value: unknown): MediaSelection | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.url !== 'string' || typeof v.title !== 'string') return null;
  if (!['direct', 'youtube', 'vimeo'].includes(String(v.provider))) return null;

  let classified: ClassifiedUrl;
  try {
    classified = classifyUrl(v.url);
  } catch {
    return null;
  }
  if (classified.provider === 'external' || classified.provider !== v.provider) return null;
  if (classified.provider !== 'direct') {
    if (v.providerId !== classified.providerId) return null;
    if (classified.providerHash !== undefined && v.providerHash !== classified.providerHash) return null;
  }

  const title = sanitizeTitle(v.title, titleFromUrl(classified.url));
  const result: MediaSelection = {
    provider: classified.provider as MediaProvider,
    title,
    url: classified.url,
  };
  if (classified.providerId) result.providerId = classified.providerId;
  if (classified.providerHash) result.providerHash = classified.providerHash;
  if (typeof v.sharedById === 'string') result.sharedById = v.sharedById.slice(0, 80);
  if (typeof v.sharedByName === 'string' && v.sharedByName.trim()) {
    result.sharedByName = v.sharedByName.trim().slice(0, 32);
  }
  return result;
}

export function selectionFromInput(title: string, rawUrl: string, sharedBy?: { id: string; name: string }): {
  classification: ClassifiedUrl;
  media: MediaSelection | null;
  link: LinkSelection;
} {
  const classification = classifyUrl(rawUrl);
  const safeTitle = sanitizeTitle(title, titleFromUrl(classification.url));
  const base = {
    provider: classification.provider,
    providerId: classification.providerId,
    providerHash: classification.providerHash,
    title: safeTitle,
    url: classification.url,
    sharedById: sharedBy?.id ?? 'local',
    sharedByName: sharedBy?.name ?? 'Convidado',
    sharedAt: Date.now(),
  };
  const link: LinkSelection = { ...base, providerLabel: classification.providerLabel };

  if (classification.provider === 'external') return { classification, media: null, link };

  const media: MediaSelection = {
    provider: classification.provider as MediaProvider,
    providerId: classification.providerId,
    providerHash: classification.providerHash,
    title: safeTitle,
    url: classification.url,
    sharedById: sharedBy?.id,
    sharedByName: sharedBy?.name,
  };
  return { classification, media, link };
}

export function validateLinkSelection(value: unknown): LinkSelection | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.url !== 'string' || typeof v.title !== 'string') return null;
  if (typeof v.sharedById !== 'string' || !v.sharedById) return null;
  if (typeof v.sharedByName !== 'string' || !v.sharedByName.trim()) return null;

  let classified: ClassifiedUrl;
  try {
    classified = classifyUrl(v.url);
  } catch {
    return null;
  }
  if (classified.provider !== v.provider) return null;
  if (classified.provider !== 'direct' && classified.provider !== 'external') {
    if (v.providerId !== classified.providerId) return null;
    if (classified.providerHash !== undefined && v.providerHash !== classified.providerHash) return null;
  }

  return {
    provider: classified.provider,
    providerId: classified.providerId,
    providerHash: classified.providerHash,
    providerLabel: classified.providerLabel,
    title: sanitizeTitle(v.title, titleFromUrl(classified.url)),
    url: classified.url,
    sharedById: v.sharedById.slice(0, 80),
    sharedByName: v.sharedByName.trim().slice(0, 32),
    sharedAt: typeof v.sharedAt === 'number' && Number.isFinite(v.sharedAt) ? v.sharedAt : Date.now(),
  };
}

export function buildYouTubeEmbedUrl(videoId: string, origin: string): string {
  const params = new URLSearchParams({
    enablejsapi: '1',
    playsinline: '1',
    rel: '0',
    modestbranding: '1',
    origin,
  });
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function buildVimeoEmbedUrl(videoId: string, hash?: string): string {
  const params = new URLSearchParams({
    api: '1',
    controls: '0',
    dnt: '1',
    title: '0',
    byline: '0',
    portrait: '0',
  });
  if (hash) params.set('h', hash);
  return `https://player.vimeo.com/video/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function isEmbeddableProvider(provider: LinkProvider): provider is MediaProvider {
  return provider === 'direct' || provider === 'youtube' || provider === 'vimeo';
}
