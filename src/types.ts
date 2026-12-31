export type Mode = 'watch' | 'screen' | 'link';

export type MediaProvider = 'direct' | 'youtube' | 'vimeo';
export type LinkProvider = MediaProvider | 'external';

export type RoomRole = 'host' | 'guest';

export interface RoomAccess {
  id: string;
  inviteCode: string;
  ownerId: string;
  title: string | null;
  role: RoomRole;
  expiresAt: string;
  joinedAt: string;
}

export interface PresencePayload {
  userId: string;
  name: string;
  role: RoomRole;
  joinedAt: number;
  sessionId: string;
  onlineAt: number;
}

export interface MediaSelection {
  provider: MediaProvider;
  providerId?: string;
  providerHash?: string;
  title: string;
  url: string;
  sharedById?: string;
  sharedByName?: string;
}

export interface QueueItem {
  id: string;
  media: MediaSelection;
  addedById: string;
  addedByName: string;
  addedAt: number;
}

/** Fila de vídeos do modo Vídeo sincronizado, replicada entre os participantes. */
export interface WatchQueueState {
  /** Incrementada a cada alteração local para resolver concorrência (LWW). */
  version: number;
  /** Quem produziu a última alteração (desempate quando as versões empatam). */
  updatedBy: string;
  /** Próximos vídeos, na ordem em que serão reproduzidos. */
  items: QueueItem[];
  /** IDs de quem votou para pular o vídeo atual. */
  votes: string[];
  /** Chave do vídeo à qual os votos se referem. */
  votesFor: string;
}

/** Vídeo sincronizado que começou a ser visto na sala (persistido no Supabase). */
export interface WatchHistoryItem {
  mediaKey: string;
  media: MediaSelection;
  /** Momento em que o vídeo começou a ser visto (epoch em milissegundos). */
  watchedAt: number;
  watchedByName: string;
}

export interface LinkSelection {
  provider: LinkProvider;
  providerId?: string;
  providerHash?: string;
  providerLabel: string;
  title: string;
  url: string;
  sharedById: string;
  sharedByName: string;
  sharedAt: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  authorName: string;
  text: string;
  sentAt: number;
}

export type ConnectionStatus =
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';
