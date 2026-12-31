import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ExternalLink,
  Info,
  Link2,
  ListPlus,
  MonitorUp,
  Play,
  ShieldCheck,
  Tv,
} from 'lucide-react';
import type { RoomSession } from '../hooks/useRoomSession';
import { classifyUrl, type ClassifiedUrl } from '../lib/media';

interface LinkModeProps {
  session: RoomSession;
}

function providerIcon(provider: string) {
  if (provider === 'direct') return <Tv size={20} aria-hidden="true" />;
  if (provider === 'external') return <ExternalLink size={20} aria-hidden="true" />;
  return <Play size={20} aria-hidden="true" />;
}

export function LinkMode({ session }: LinkModeProps) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const preview = useMemo<ClassifiedUrl | null>(() => {
    if (!url.trim()) return null;
    try {
      return classifyUrl(url);
    } catch {
      return null;
    }
  }, [url]);

  const current = session.link;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const result = session.shareLink({ title, url });
    if (!result.ok) {
      setError(result.error);
      return;
    }

    if (result.media) {
      setSuccess('Escolha compartilhada. Abrindo no player sincronizado…');
    } else {
      setSuccess('Link compartilhado. Cada pessoa pode abrir o site no próprio navegador.');
    }
    setTitle('');
    setUrl('');
  }

  function handleAddToQueue() {
    setError(null);
    setSuccess(null);
    const result = session.addToQueue({ title, url });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSuccess(`"${result.item.media.title}" foi adicionado à fila de vídeos.`);
    setTitle('');
    setUrl('');
  }

  return (
    <section className="link-mode" aria-label="Escolher link ou site">
      <div className="link-grid">
        <form className="panel link-form" onSubmit={handleSubmit} noValidate>
          <div className="section-heading">
            <span className="section-icon" aria-hidden="true">
              <Link2 size={20} />
            </span>
            <div>
              <h2>Escolher um link ou site</h2>
              <p>Compartilhe o título e o endereço do que vocês querem assistir.</p>
            </div>
          </div>

          <label className="field">
            <span className="field__label">Título (opcional)</span>
            <input
              className="input"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Ex.: Nosso filme de sexta"
              maxLength={120}
              autoComplete="off"
            />
          </label>

          <label className="field">
            <span className="field__label">URL do vídeo ou site</span>
            <input
              className="input"
              type="url"
              inputMode="url"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                if (error) setError(null);
                if (success) setSuccess(null);
              }}
              placeholder="https://…"
              maxLength={2048}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby="link-url-help"
              aria-invalid={Boolean(error)}
              required
            />
          </label>
          <p id="link-url-help" className="field__help">
            Links diretos de mídia (como .mp4, .webm ou .m3u8 suportado pelo navegador) abrem no modo Vídeo
            sincronizado. YouTube e Vimeo usam o player oficial incorporado. Você pode tocar o vídeo agora ou
            adicioná-lo à fila do modo Vídeo sincronizado.
          </p>

          {preview && (
            <div className={`provider-preview provider-preview--${preview.provider}`}>
              {preview.provider === 'external' ? (
                <>
                  <Info size={17} aria-hidden="true" />
                  <span>
                    <strong>{preview.providerLabel}</strong> parece ser um site externo. O app não controla o player
                    dele; cada um abrirá o link no próprio navegador.
                  </span>
                </>
              ) : preview.provider === 'direct' ? (
                <>
                  <Check size={17} aria-hidden="true" />
                  <span>Link direto de mídia detectado: pode ser sincronizado no player do app.</span>
                </>
              ) : (
                <>
                  <Check size={17} aria-hidden="true" />
                  <span>
                    Player oficial do <strong>{preview.providerLabel}</strong> detectado. A sincronização usa a API
                    oficial do player.
                  </span>
                </>
              )}
            </div>
          )}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {success && (
            <p className="form-success" role="status">
              <Check size={16} aria-hidden="true" />
              {success}
            </p>
          )}

          <div className="button-row link-form__actions">
            <button type="submit" className="btn btn--primary" disabled={!url.trim()}>
              <Link2 size={18} aria-hidden="true" />
              Compartilhar escolha
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={!url.trim()}
              onClick={handleAddToQueue}
              title="Adicionar este vídeo ao final da fila do Vídeo sincronizado"
            >
              <ListPlus size={18} aria-hidden="true" />
              Adicionar à fila
            </button>
          </div>

          <p className="hint-line">
            <ShieldCheck size={16} aria-hidden="true" />
            Compartilhem apenas conteúdos que vocês tenham direito de acessar. O app não raspa sites, não extrai
            streams protegidos e não contorna DRM, paywalls ou bloqueios de incorporação.
          </p>
        </form>

        <div className="panel link-current" aria-live="polite">
          <div className="section-heading">
            <span className="section-icon" aria-hidden="true">
              <Tv size={20} />
            </span>
            <div>
              <h2>Escolha atual</h2>
              <p>O que todos estão vendo nesta sala.</p>
            </div>
          </div>

          {!current ? (
            <div className="inline-empty">
              <p>Nenhum link foi escolhido ainda.</p>
              <p className="muted">
                Quem compartilhar primeiro define a escolha. Vocês podem trocar de link quando quiserem.
              </p>
            </div>
          ) : (
            <>
              <article className={`link-card link-card--${current.provider}`}>
                <div className="link-card__top">
                  <span className="link-card__icon" aria-hidden="true">
                    {providerIcon(current.provider)}
                  </span>
                  <div className="link-card__title">
                    <h3>{current.title}</h3>
                    <p className="link-card__meta">
                      {current.providerLabel} · compartilhado por {current.sharedByName}
                    </p>
                  </div>
                </div>

                {current.provider === 'external' && (
                  <div className="callout callout--warning">
                    <Info size={19} aria-hidden="true" />
                    <div>
                      <strong>Este site não é controlado pelo SaimoCast.</strong>
                      <p>
                        Cada pessoa precisa abrir o link no próprio navegador. O app não consegue controlar nem
                        sincronizar play, pausa ou avanço do player externo. Para assistirem juntos em tempo real,
                        usem o compartilhamento de tela.
                      </p>
                    </div>
                  </div>
                )}

                {current.provider === 'direct' && (
                  <p className="link-card__note">
                    É um link direto de mídia. Vocês podem reproduzi-lo no modo Vídeo sincronizado, com play, pausa
                    e avanço sincronizados.
                  </p>
                )}

                {(current.provider === 'youtube' || current.provider === 'vimeo') && (
                  <p className="link-card__note">
                    O player oficial permite incorporação e oferece API documentada. Se o vídeo não permitir
                    incorporação, o player mostrará um aviso com alternativas.
                  </p>
                )}

                <div className="button-row">
                  {current.provider === 'external' ? (
                    <>
                      <a
                        className="btn btn--primary"
                        href={current.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink size={18} aria-hidden="true" />
                        Abrir link
                      </a>
                      <button
                        type="button"
                        className="btn btn--secondary"
                        onClick={() => session.changeMode('screen')}
                      >
                        <MonitorUp size={18} aria-hidden="true" />
                        Usar compartilhamento de tela
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn--primary"
                        onClick={() => session.useLinkInPlayer()}
                      >
                        <Play size={18} aria-hidden="true" />
                        Abrir no player sincronizado
                      </button>
                      <a
                        className="btn btn--ghost"
                        href={current.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink size={18} aria-hidden="true" />
                        Abrir link original
                      </a>
                    </>
                  )}
                </div>
              </article>

              <p className="muted link-current__hint">
                A outra pessoa recebe a escolha na hora. Se o site exigir login, cada um entra com a própria conta
                no navegador.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
