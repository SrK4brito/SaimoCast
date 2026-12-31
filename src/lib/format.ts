export const INVITE_CODE_LENGTH = 10;
const INVITE_CODE_PATTERN = /^[0-9]{10}$/;

/** Extrai um código de convite de um texto colado (código, link ou URL com hash). */
export function normalizeInviteCode(input: string): string | null {
  let value = input.trim();
  if (!value) return null;

  const hashMatch = value.match(/#\/sala\/([^/?#\s]+)/i);
  if (hashMatch) value = hashMatch[1];

  const cleaned = value.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  return INVITE_CODE_PATTERN.test(cleaned) ? cleaned : null;
}

/**
 * Formata o código para leitura sem alterar o valor normalizado: 10 dígitos em
 * grupos de 5 (ex.: 12345-67890).
 */
export function formatInviteCode(code: string): string {
  const normalized = normalizeInviteCode(code) ?? code.replace(/[^0-9]/g, '');
  return normalized.replace(/(.{5})(?=.)/g, '$1-');
}

export function buildInviteUrl(code: string): string {
  const compact = normalizeInviteCode(code) ?? code;
  // O HashRouter mantém o convite no fragmento (#), então o código não é
  // enviado ao servidor que hospeda o site estático nem aparece em logs de HTTP.
  return `${window.location.origin}${window.location.pathname}#/sala/${compact}`;
}

export function sanitizeDisplayName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 24);
}

export function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const seconds = Math.floor(totalSeconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function relativeExpiry(expiresAt: string): string {
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return 'expirada';
  const hours = Math.floor(diff / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  if (hours > 0) return `expira em ${hours}h${minutes > 0 ? ` ${minutes}min` : ''}`;
  return `expira em ${Math.max(1, minutes)}min`;
}
