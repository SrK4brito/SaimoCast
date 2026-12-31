import type { RoomErrorCode } from '../services/rooms';

export class AppError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export function messageForRoomError(code: RoomErrorCode): string {
  switch (code) {
    case 'ROOM_FULL':
      return 'Esta sala já tem quatro pessoas. Peça um novo convite ou tente novamente quando alguém sair.';
    case 'ROOM_EXPIRED':
      return 'Este convite expirou. Crie uma nova sala e envie o novo link.';
    case 'ROOM_CLOSED':
      return 'A sala foi encerrada pelo anfitrião.';
    case 'ROOM_NOT_FOUND':
      return 'Convite inválido. Confira o código ou peça um novo link.';
    case 'INVALID_CODE':
      return 'Código de convite inválido. Ele deve ter 10 dígitos.';
    case 'NOT_AUTHENTICATED':
      return 'Sua sessão expirou. Recarregue a página para entrar novamente.';
    case 'NETWORK':
      return 'Não foi possível falar com o servidor. Verifique sua internet e tente novamente.';
    case 'UNKNOWN':
    default:
      return 'Não foi possível concluir a operação. Tente novamente em instantes.';
  }
}

export function friendlyAuthError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('anonymous') && (lower.includes('disabled') || lower.includes('not enabled'))) {
    return 'O login anônimo está desativado no Supabase. Ative em Authentication → Providers → Anonymous Sign-Ins e recarregue a página.';
  }
  if (lower.includes('rate limit') || lower.includes('too many')) {
    return 'Muitas tentativas de conexão em pouco tempo. Aguarde alguns minutos e tente novamente.';
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('load failed') ||
    lower.includes('timeout')
  ) {
    return 'Sem conexão com o Supabase. Verifique sua internet e as variáveis de ambiente.';
  }
  if (lower.includes('invalid api key') || lower.includes('apikey')) {
    return 'A chave pública do Supabase parece inválida. Confira VITE_SUPABASE_ANON_KEY.';
  }
  return 'Não foi possível iniciar sua sessão. Verifique a configuração do Supabase e recarregue a página.';
}

export function micErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Permissão de microfone negada. Permita o acesso ao microfone no navegador e tente novamente.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'Nenhum microfone foi encontrado neste dispositivo.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'O microfone está em uso por outro aplicativo ou não pôde ser lido.';
    case 'NotSupportedError':
      return 'Este navegador não oferece captura de microfone.';
    default:
      return 'Não foi possível ativar o microfone. Verifique as permissões do navegador e tente novamente.';
  }
}

export function mediaErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'A seleção de tela foi cancelada ou a permissão foi negada. Toque em “Compartilhar minha tela” e escolha uma tela para transmitir.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'Nenhuma tela disponível para compartilhar neste dispositivo.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'O dispositivo está em uso por outro aplicativo ou não pôde ser lido.';
    case 'NotSupportedError':
      return 'Este navegador ou dispositivo não permite compartilhar a tela. Usem o modo “Vídeo sincronizado” ou “Escolher link”.';
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'Este navegador não aceitou os ajustes de captura de tela. Tente novamente ou usem o modo “Vídeo sincronizado”.';
    case 'TypeError':
      return 'O navegador recusou os ajustes de captura de tela. Tente novamente ou usem o modo “Vídeo sincronizado”.';
    case 'AbortError':
      return 'A seleção de tela foi cancelada.';
    default:
      return 'Não foi possível acessar a mídia. Verifique as permissões do navegador e tente novamente.';
  }
}
