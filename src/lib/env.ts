const DEFAULT_STUN_URLS = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
const ICE_URL_PATTERN = /^(stun|stuns|turn|turns):[^\s]+$/i;

export interface AppEnv {
  supabaseUrl: string;
  supabaseKey: string;
  configured: boolean;
  configError: string | null;
  iceServers: RTCIceServer[];
  hasTurn: boolean;
}

function splitList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function isServiceRoleJwt(key: string): boolean {
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(payload)) as { role?: unknown };
    return decoded.role === 'service_role';
  } catch {
    return false;
  }
}

export function buildIceServers(env: Record<string, string | undefined>): {
  iceServers: RTCIceServer[];
  hasTurn: boolean;
} {
  const stunUrls = (env.VITE_STUN_URLS ? splitList(env.VITE_STUN_URLS) : DEFAULT_STUN_URLS).filter(
    (url) => /^(stun|stuns):[^\s]+$/i.test(url),
  );
  const iceServers: RTCIceServer[] = [];
  if (stunUrls.length > 0) {
    iceServers.push({ urls: stunUrls });
  }

  const turnUrls = splitList(env.VITE_TURN_URLS).filter((url) => ICE_URL_PATTERN.test(url));
  const username = env.VITE_TURN_USERNAME?.trim() ?? '';
  const credential = env.VITE_TURN_CREDENTIAL?.trim() ?? '';
  if (turnUrls.length > 0) {
    const turn: RTCIceServer = { urls: turnUrls };
    if (username) turn.username = username;
    if (credential) turn.credential = credential;
    iceServers.push(turn);
  }

  return { iceServers, hasTurn: turnUrls.length > 0 };
}

export function readAppEnv(env: Record<string, string | undefined> = import.meta.env): AppEnv {
  const rawUrl = env.VITE_SUPABASE_URL?.trim() ?? '';
  const key =
    env.VITE_SUPABASE_ANON_KEY?.trim() ?? env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  const { iceServers, hasTurn } = buildIceServers(env);

  let configError: string | null = null;
  let supabaseUrl = '';

  if (!rawUrl || !key) {
    configError =
      'Supabase não configurado. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env.local (veja o README).';
  } else {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('protocolo inválido');
      }
      supabaseUrl = parsed.toString().replace(/\/+$/, '');
    } catch {
      configError = 'VITE_SUPABASE_URL não é uma URL http(s) válida.';
    }

    if (!configError && isServiceRoleJwt(key)) {
      configError =
        'A chave configurada é uma service_role. Ela nunca deve ir para o frontend. Use a chave pública (anon/publishable).';
    }
  }

  return {
    supabaseUrl,
    supabaseKey: key,
    configured: Boolean(supabaseUrl && key && !configError),
    configError,
    iceServers,
    hasTurn,
  };
}

export const appEnv: AppEnv = readAppEnv();
