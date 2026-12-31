import { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Copy,
  DoorOpen,
  Info,
  Link2,
  LoaderCircle,
  LogOut,
  MessageCircle,
  MonitorUp,
  RefreshCw,
  Tv,
  UserRound,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { ConnectionStatus, Mode, RoomAccess } from '../types';
import { useRoomSession } from '../hooks/useRoomSession';
import { buildInviteUrl, formatInviteCode, relativeExpiry } from '../lib/format';
import { getSupabase } from '../lib/supabase';
import { closeRoom, leaveRoom, RoomAccessError } from '../services/rooms';
import { ChatPanel } from './ChatPanel';
import { HistoryPanel } from './HistoryPanel';
import { Participants } from './Participants';
import { SiteHeader } from './SiteHeader';
import { WatchMode } from './WatchMode';
import { ScreenShareMode } from './ScreenShareMode';
import { LinkMode } from './LinkMode';

interface RoomViewProps {
  access: RoomAccess;
  userId: string;
  displayName: string;
  onClosed: (reason: 'closed-by-host' | 'expired') => void;
  onLeft: () => void;
}

type ConfirmKind = 'leave' | 'close' | null;

const CONNECTION_META: Record<
  ConnectionStatus,
  { text: string; short: string; tone: 'ok' | 'warn' | 'danger' | 'neutral'; busy?: boolean }
> = {
  waiting: { text: 'Aguardando alguém entrar', short: 'Aguardando', tone: 'warn' },
  connecting: { text: 'Conectando à sala…', short: 'Conectando', tone: 'neutral', busy: true },
  connected: { text: 'Vocês estão conectados', short: 'Conectados', tone: 'ok' },
  reconnecting: { text: 'Reconectando…', short: 'Reconectando', tone: 'warn', busy: true },
  disconnected: { text: 'Sem conexão com a sala', short: 'Sem conexão', tone: 'danger' },
};

function ConnectionChip({ status }: { status: ConnectionStatus }) {
  const meta = CONNECTION_META[status];
  return (
    <span
      className={`status-chip status-chip--${meta.tone}`}
      role="status"
      aria-live="polite"
      title={meta.text}
    >
      {meta.busy ? (
        <LoaderCircle className="spin" size={15} aria-hidden="true" />
      ) : status === 'connected' ? (
        <Wifi size={15} aria-hidden="true" />
      ) : status === 'disconnected' ? (
        <WifiOff size={15} aria-hidden="true" />
      ) : status === 'waiting' ? (
        <UserRound size={15} aria-hidden="true" />
      ) : (
        <Clock size={15} aria-hidden="true" />
      )}
      <span className="status-chip__full">{meta.text}</span>
      <span className="status-chip__short" aria-hidden="true">
        {meta.short}
      </span>
    </span>
  );
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // tenta o método alternativo abaixo
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

const MODES: Array<{ id: Mode; label: string; shortLabel: string; icon: typeof Tv; hint: string }> = [
  {
    id: 'watch',
    label: 'Vídeo sincronizado',
    shortLabel: 'Vídeo',
    icon: Tv,
    hint: 'Play, pausa e avanço em sincronia',
  },
  {
    id: 'screen',
    label: 'Compartilhar tela',
    shortLabel: 'Tela',
    icon: MonitorUp,
    hint: 'Transmissão ao vivo por WebRTC',
  },
  {
    id: 'link',
    label: 'Escolher link',
    shortLabel: 'Link',
    icon: Link2,
    hint: 'Um site ou vídeo escolhido pela turma',
  },
];

export function RoomView({ access, userId, displayName, onClosed, onLeft }: RoomViewProps) {
  const session = useRoomSession({
    access,
    userId,
    displayName,
    onRoomClosed: () => onClosed('closed-by-host'),
  });
  const [confirm, setConfirm] = useState<ConfirmKind>(null);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'danger' } | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);

  const inviteUrl = buildInviteUrl(access.inviteCode);
  const formattedCode = formatInviteCode(access.inviteCode);
  const expiry = relativeExpiry(access.expiresAt);
  const isHost = access.role === 'host';
  const otherCount = session.presenceUsers.filter((user) => user.userId !== userId).length;
  const otherOnline = otherCount > 0;
  const partnerName = session.partnerName ?? 'A outra pessoa';
  const remoteSharing = session.peer.remoteShare.active;
  const localSharing = session.peer.localShare.active;

  function showToast(text: string, tone: 'ok' | 'danger' = 'ok') {
    setToast({ text, tone });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!confirm) return;
    setLeaveError(null);
    setLeaving(false);
    const previousFocus = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => confirmButtonRef.current?.focus(), 30);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setConfirm(null);
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => !el.hasAttribute('hidden'));
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus?.();
    };
  }, [confirm]);

  async function copy(value: string, kind: 'code' | 'link') {
    const ok = await copyToClipboard(value);
    if (!ok) {
      showToast('Não foi possível copiar automaticamente. Selecione o texto e copie manualmente.', 'danger');
      return;
    }
    setCopied(kind);
    window.setTimeout(() => setCopied((current) => (current === kind ? null : current)), 2200);
    showToast(kind === 'code' ? 'Código copiado.' : 'Link do convite copiado.');
  }

  async function performExit(kind: Exclude<ConfirmKind, null>) {
    if (leaving) return;
    setLeaving(true);
    setLeaveError(null);
    const supabase = getSupabase();
    try {
      // Avisa antes de revogar o acesso: depois do RPC, o canal privado perde a permissão.
      if (kind === 'close') {
        await session.notifyRoomClosed();
      }
      session.peer.stopScreenShare();
      if (kind === 'close') await closeRoom(supabase, access.id);
      else await leaveRoom(supabase, access.id);
      onLeft();
    } catch (error) {
      setLeaveError(
        error instanceof RoomAccessError
          ? error.message
          : 'Não foi possível falar com o servidor para sair. Verifique a conexão e tente novamente.',
      );
      setLeaving(false);
    }
  }

  const connectionBanner =
    session.connection === 'reconnecting' || session.connection === 'disconnected'
      ? session.channelIssue ?? 'Conexão instável. Tentando reconectar à sala…'
      : session.connection === 'connecting'
        ? 'Conectando ao canal da sala…'
        : session.channelIssue;

  const ActiveIcon = MODES.find((item) => item.id === session.mode)?.icon ?? Tv;

  return (
    <div className="page room-page">
      <SiteHeader
        actions={
          <>
            <ConnectionChip status={session.connection} />
            <button
              type="button"
              className="btn btn--ghost btn--sm leave-btn"
              onClick={() => setConfirm(isHost ? 'close' : 'leave')}
              aria-label={isHost ? 'Encerrar sala' : 'Sair da sala'}
              title={isHost ? 'Encerrar sala' : 'Sair da sala'}
            >
              {isHost ? <DoorOpen size={17} aria-hidden="true" /> : <LogOut size={17} aria-hidden="true" />}
              <span className="leave-btn__label">{isHost ? 'Encerrar sala' : 'Sair da sala'}</span>
            </button>
          </>
        }
      />

      <main className="room-main">
        <section className="room-intro" aria-labelledby="room-title">
          <div className="room-intro__text">
            <span className="eyebrow eyebrow--small">
              <span className={`dot ${otherOnline ? 'dot--online' : 'dot--waiting'}`} aria-hidden="true" />
              {otherOnline
                ? otherCount === 1
                  ? `Você e ${partnerName} estão na sala`
                  : `Você e mais ${otherCount} pessoas estão na sala`
                : session.connection === 'waiting'
                  ? 'Sala privada criada · aguardando alguém entrar'
                  : 'Sala privada'}
            </span>
            <h1 id="room-title">{access.title?.trim() || 'Nossa sala'}</h1>
            <p className="room-intro__meta">
              <Clock size={14} aria-hidden="true" />
              {expiry === 'expirada' ? 'Convite expirado' : `Convite ${expiry}`}
              <span className="sep" aria-hidden="true">
                ·
              </span>
              {isHost ? 'Você é o anfitrião' : 'Você entrou como convidado'}
            </p>
          </div>

          <div className="invite-box" aria-label="Convite da sala">
            <div className="invite-box__code">
              <span className="invite-box__label">Código do convite</span>
              <code className="invite-code" aria-label={`Código ${formattedCode}`}>
                {formattedCode}
              </code>
            </div>
            <div className="invite-box__actions">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => void copy(access.inviteCode, 'code')}
              >
                {copied === 'code' ? <CheckIcon /> : <Copy size={16} aria-hidden="true" />}
                {copied === 'code' ? 'Copiado' : 'Copiar código'}
              </button>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => void copy(inviteUrl, 'link')}
              >
                {copied === 'link' ? <CheckIcon /> : <Link2 size={16} aria-hidden="true" />}
                {copied === 'link' ? 'Copiado' : 'Copiar link'}
              </button>
            </div>
          </div>
        </section>

        {connectionBanner && session.connection !== 'connected' && session.connection !== 'waiting' && (
          <div
            className={`callout ${session.connection === 'disconnected' ? 'callout--danger' : 'callout--warning'} room-banner`}
            role="status"
          >
            {session.connection === 'disconnected' ? (
              <WifiOff size={19} aria-hidden="true" />
            ) : (
              <LoaderCircle className="spin" size={19} aria-hidden="true" />
            )}
            <div className="room-banner__body">
              <p>{connectionBanner}</p>
              {session.connection === 'disconnected' && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => session.reconnectNow()}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  Tentar novamente
                </button>
              )}
            </div>
          </div>
        )}

        {session.connection === 'connected' && session.channelIssue && (
          <div className="callout callout--info room-banner" role="status">
            <Info size={19} aria-hidden="true" />
            <p>{session.channelIssue}</p>
          </div>
        )}

        {remoteSharing && session.mode !== 'screen' && (
          <div className="live-banner" role="status">
            <span className="dot dot--live" aria-hidden="true" />
            <p>
              <strong>{partnerName}</strong> está compartilhando a tela agora.
            </p>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => session.changeMode('screen')}
            >
              <MonitorUp size={16} aria-hidden="true" />
              Ver transmissão
            </button>
          </div>
        )}

        {localSharing && session.mode !== 'screen' && (
          <div className="live-banner live-banner--self" role="status">
            <span className="dot dot--live" aria-hidden="true" />
            <p>Você está compartilhando a tela em segundo plano.</p>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => session.changeMode('screen')}
            >
              <MonitorUp size={16} aria-hidden="true" />
              Voltar à transmissão
            </button>
          </div>
        )}

        <div className="mode-tabs" role="tablist" aria-label="Modo de assistir">
          {MODES.map((item) => {
            const Icon = item.icon;
            const selected = session.mode === item.id;
            const live = item.id === 'screen' && (remoteSharing || localSharing);
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`mode-tab-${item.id}`}
                aria-selected={selected}
                aria-controls="mode-panel"
                aria-label={item.label}
                className={`mode-tab${selected ? ' is-active' : ''}`}
                onClick={() => session.changeMode(item.id)}
                title={item.hint}
              >
                <Icon size={19} aria-hidden="true" />
                <span className="mode-tab__text">
                  <span className="mode-tab__label-full">{item.label}</span>
                  <span className="mode-tab__label-short">{item.shortLabel}</span>
                </span>
                {live && <span className="mode-tab__live" aria-label="Transmissão ativa" />}
              </button>
            );
          })}
        </div>

        <div className="room-grid">
          <div
            className="room-stage"
            id="mode-panel"
            role="tabpanel"
            aria-labelledby={`mode-tab-${session.mode}`}
            tabIndex={-1}
          >
            <div className="mode-heading">
              <span className="mode-heading__icon" aria-hidden="true">
                <ActiveIcon size={18} />
              </span>
              <div>
                <h2>{MODES.find((item) => item.id === session.mode)?.label}</h2>
                <p>{MODES.find((item) => item.id === session.mode)?.hint}</p>
              </div>
            </div>

            {session.mode === 'watch' && <WatchMode session={session} media={session.media} />}
            {session.mode === 'screen' && <ScreenShareMode session={session} />}
            {session.mode === 'link' && <LinkMode session={session} />}
          </div>

          <aside className="room-side" aria-label="Participantes, convite e chat">
            <section className="panel side-panel" aria-labelledby="participants-title">
              <header className="side-panel__head">
                <h2 id="participants-title">Na sala</h2>
                <span className="pill pill--soft">até 4 pessoas</span>
              </header>
              <Participants
                selfId={userId}
                selfName={displayName}
                users={session.presenceUsers}
                connection={session.connection}
                partnerLost={session.connection === 'reconnecting'}
                lastPartnerName={session.partnerName}
              />
              {!otherOnline && (
                <div className="side-invite">
                  <p>
                    <strong>Chame a sua turma.</strong> Envie o link ou o código acima. A sala tem quatro vagas e
                    cada pessoa que entra aparece aqui sozinha.
                  </p>
                  <button
                    type="button"
                    className="btn btn--secondary btn--block"
                    onClick={() => void copy(inviteUrl, 'link')}
                  >
                    <Link2 size={17} aria-hidden="true" />
                    Copiar link do convite
                  </button>
                </div>
              )}
            </section>

            <ChatPanel
              messages={session.messages}
              selfId={userId}
              connected={session.realtimeStatus === 'connected'}
              onSend={session.sendChat}
            />

            <HistoryPanel session={session} />

            <section className="panel side-panel side-panel--tips" aria-labelledby="tips-title">
              <header className="side-panel__head">
                <h2 id="tips-title">
                  <MessageCircle size={16} aria-hidden="true" /> Combinados da sala
                </h2>
              </header>
              <ul className="tips-list">
                <li>Todos precisam ter acesso legítimo ao vídeo ou site escolhido.</li>
                <li>O volume é sempre local: cada um ajusta o seu.</li>
                <li>Trocar de modo não desconecta vocês.</li>
                <li>O chat, o histórico de vídeos e o estado da sala somem quando a sala é encerrada.</li>
              </ul>
            </section>
          </aside>
        </div>
      </main>

      <footer className="site-footer">
        <span>
          Sala privada · convite numérico de 10 dígitos · nenhum dado de mídia passa pelo servidor da sala
        </span>
      </footer>

      <div className={`toast${toast ? ' is-visible' : ''}${toast?.tone === 'danger' ? ' toast--danger' : ''}`} role="status" aria-live="polite">
        {toast && (
          <>
            {toast.tone === 'danger' ? <Info size={17} aria-hidden="true" /> : <CheckIcon />}
            <span>{toast.text}</span>
          </>
        )}
      </div>

      {confirm && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => !leaving && setConfirm(null)}>
          <div
            ref={dialogRef}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-desc"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="icon-btn modal__close"
              onClick={() => setConfirm(null)}
              aria-label="Fechar"
              disabled={leaving}
            >
              <X size={20} aria-hidden="true" />
            </button>
            <span className="modal__icon" aria-hidden="true">
              {confirm === 'close' ? <DoorOpen size={24} /> : <LogOut size={24} />}
            </span>
            <h2 id="confirm-title">{confirm === 'close' ? 'Encerrar a sala?' : 'Sair da sala?'}</h2>
            <p id="confirm-desc">
              {confirm === 'close'
                ? 'A sala será encerrada para todos. As outras pessoas serão avisadas, o compartilhamento de tela para, o histórico de vídeos da sala é apagado e o convite deixa de funcionar.'
                : 'Você libera a sua vaga e o compartilhamento de tela é interrompido. Se o anfitrião continuar na sala, ainda será possível entrar de novo com o mesmo convite.'}
            </p>
            {leaveError && (
              <p className="form-error" role="alert">
                {leaveError}
              </p>
            )}
            <div className="button-row button-row--end">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setConfirm(null)}
                disabled={leaving}
              >
                Cancelar
              </button>
              <button
                ref={confirmButtonRef}
                type="button"
                className="btn btn--danger"
                onClick={() => void performExit(confirm)}
                disabled={leaving}
              >
                {leaving ? (
                  <LoaderCircle className="spin" size={18} aria-hidden="true" />
                ) : confirm === 'close' ? (
                  <DoorOpen size={18} aria-hidden="true" />
                ) : (
                  <LogOut size={18} aria-hidden="true" />
                )}
                {leaving
                  ? 'Saindo…'
                  : confirm === 'close'
                    ? 'Encerrar para todos'
                    : 'Sair da sala'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
