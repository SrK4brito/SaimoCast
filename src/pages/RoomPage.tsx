import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  DoorOpen,
  LoaderCircle,
  RefreshCw,
  Server,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { RoomAccess } from '../types';
import { appEnv } from '../lib/env';
import { normalizeInviteCode, sanitizeDisplayName } from '../lib/format';
import { getSupabase } from '../lib/supabase';
import { ensureAnonymousSession } from '../services/auth';
import { joinRoom, RoomAccessError } from '../services/rooms';
import { friendlyAuthError } from '../lib/errors';
import { RoomView } from '../components/RoomView';
import { SiteHeader } from '../components/SiteHeader';

type LoadState =
  | { phase: 'loading' }
  | { phase: 'ready'; access: RoomAccess; userId: string; displayName: string }
  | { phase: 'error'; message: string; code: string };

type EndedReason = 'closed-by-host' | 'expired';

const NAME_STORAGE_KEY = 'saimocast:nome';

function resolveDisplayName(role: RoomAccess['role']): string {
  try {
    const stored = window.localStorage.getItem(NAME_STORAGE_KEY);
    if (stored) {
      const clean = sanitizeDisplayName(stored);
      if (clean) return clean;
    }
  } catch {
    // armazenamento indisponível
  }
  return role === 'host' ? 'Anfitrião' : 'Convidado';
}

function isRetryable(code: string): boolean {
  return ['NETWORK', 'UNKNOWN', 'NOT_AUTHENTICATED', 'ROOM_FULL'].includes(code);
}

export function RoomPage() {
  const params = useParams<{ code: string }>();
  const navigate = useNavigate();
  const rawCode = params.code ?? '';
  const code = normalizeInviteCode(rawCode);

  const [load, setLoad] = useState<LoadState>({ phase: 'loading' });
  const [ended, setEnded] = useState<EndedReason | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setEnded(null);
  }, [code]);

  useEffect(() => {
    let cancelled = false;

    if (!code) {
      setLoad({
        phase: 'error',
        code: 'INVALID_CODE',
        message: 'Código de convite inválido. Confira o link ou peça um novo convite.',
      });
      return;
    }

    if (!appEnv.configured) {
      setLoad({
        phase: 'error',
        code: 'NOT_CONFIGURED',
        message: appEnv.configError ?? 'Supabase não configurado.',
      });
      return;
    }

    setLoad({ phase: 'loading' });

    (async () => {
      try {
        const supabase = getSupabase();
        const user = await ensureAnonymousSession(supabase);
        // O RPC join_room é idempotente para quem já é membro (host ou convidado
        // que recarregou a página) e sempre revalida se a sala ainda existe.
        const access = await joinRoom(supabase, code);
        if (cancelled) return;
        setLoad({
          phase: 'ready',
          access,
          userId: user.id,
          displayName: resolveDisplayName(access.role),
        });
      } catch (error) {
        if (cancelled) return;
        if (error instanceof RoomAccessError) {
          setLoad({ phase: 'error', code: error.code, message: error.message });
        } else {
          setLoad({ phase: 'error', code: 'AUTH', message: friendlyAuthError(error) });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, attempt]);

  // Encerra a sessão local quando o convite expira.
  useEffect(() => {
    if (load.phase !== 'ready') return;
    const remaining = new Date(load.access.expiresAt).getTime() - Date.now();
    if (!Number.isFinite(remaining)) return;
    if (remaining <= 0) {
      setEnded('expired');
      return;
    }
    const timer = window.setTimeout(() => setEnded('expired'), Math.min(remaining, 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [load]);

  const handleClosed = useCallback((reason: EndedReason) => {
    setEnded(reason);
  }, []);

  const handleLeft = useCallback(() => {
    navigate('/', { replace: true });
  }, [navigate]);

  const retry = () => setAttempt((value) => value + 1);

  const header = <SiteHeader />;

  if (ended && load.phase === 'ready') {
    const hostClosed = ended === 'closed-by-host';
    return (
      <div className="page status-page">
        {header}
        <main className="status-main">
          <section className="panel status-card" aria-labelledby="ended-title">
            <span className="status-card__icon status-card__icon--amber" aria-hidden="true">
              {hostClosed ? <DoorOpen size={28} /> : <Clock size={28} />}
            </span>
            <h1 id="ended-title">{hostClosed ? 'Sala encerrada' : 'Convite expirado'}</h1>
            <p>
              {hostClosed
                ? 'O anfitrião encerrou a sala para todos. O compartilhamento de tela e a sincronização foram interrompidos.'
                : 'Esta sala atingiu o limite de 12 horas e foi encerrada. Crie uma nova sala para continuar.'}
            </p>
            <div className="button-row button-row--center">
              <button type="button" className="btn btn--primary" onClick={() => navigate('/', { replace: true })}>
                <ArrowLeft size={18} aria-hidden="true" />
                Voltar ao início
              </button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  if (load.phase === 'loading') {
    return (
      <div className="page status-page">
        {header}
        <main className="status-main">
          <section className="panel status-card" role="status" aria-live="polite">
            <span className="status-card__icon" aria-hidden="true">
              <LoaderCircle className="spin" size={28} />
            </span>
            <h1>Entrando na sala…</h1>
            <p>Validando o convite e preparando uma sessão anônima segura. Isso leva só um instante.</p>
          </section>
        </main>
      </div>
    );
  }

  if (load.phase === 'error') {
    const notConfigured = load.code === 'NOT_CONFIGURED';
    return (
      <div className="page status-page">
        {header}
        <main className="status-main">
          <section className="panel status-card" role="alert" aria-labelledby="room-error-title">
            <span
              className={`status-card__icon ${notConfigured ? 'status-card__icon--neutral' : 'status-card__icon--danger'}`}
              aria-hidden="true"
            >
              {notConfigured ? (
                <Server size={28} />
              ) : load.code === 'ROOM_FULL' ? (
                <Users size={28} />
              ) : load.code === 'AUTH' ? (
                <ShieldAlert size={28} />
              ) : (
                <AlertTriangle size={28} />
              )}
            </span>
            <span className="pill pill--danger">
              {load.code === 'ROOM_FULL'
                ? 'Sala cheia'
                : load.code === 'ROOM_EXPIRED'
                  ? 'Convite expirado'
                  : load.code === 'ROOM_CLOSED'
                    ? 'Sala encerrada'
                    : load.code === 'ROOM_NOT_FOUND' || load.code === 'INVALID_CODE'
                      ? 'Convite inválido'
                      : load.code === 'NETWORK'
                        ? 'Sem conexão'
                        : 'Não foi possível entrar'}
            </span>
            <h1 id="room-error-title">
              {load.code === 'ROOM_FULL'
                ? 'Esta sala já tem quatro pessoas'
                : load.code === 'NOT_CONFIGURED'
                  ? 'Configuração necessária'
                  : 'Não deu para entrar nesta sala'}
            </h1>
            <p>{load.message}</p>
            {load.code === 'ROOM_EXPIRED' && (
              <p className="muted">Peça um novo convite a quem criou a sala ou crie uma nova sala privada.</p>
            )}
            <div className="button-row button-row--center">
              {isRetryable(load.code) && !notConfigured && (
                <button type="button" className="btn btn--primary" onClick={retry}>
                  <RefreshCw size={17} aria-hidden="true" />
                  Tentar novamente
                </button>
              )}
              <button
                type="button"
                className={`btn ${isRetryable(load.code) && !notConfigured ? 'btn--ghost' : 'btn--primary'}`}
                onClick={() => navigate('/', { replace: true })}
              >
                <ArrowLeft size={17} aria-hidden="true" />
                Voltar ao início
              </button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <RoomView
      key={load.access.id}
      access={load.access}
      userId={load.userId}
      displayName={load.displayName}
      onClosed={handleClosed}
      onLeft={handleLeft}
    />
  );
}
