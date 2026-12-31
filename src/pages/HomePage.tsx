import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Crown,
  History,
  Link2,
  ListVideo,
  LoaderCircle,
  Lock,
  MessageCircle,
  MonitorUp,
  Play,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tv,
  Users,
} from 'lucide-react';
import { ConfigNotice } from '../components/ConfigNotice';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { appEnv } from '../lib/env';
import { getSupabase } from '../lib/supabase';
import { ensureAnonymousSession } from '../services/auth';
import { createRoom, joinRoom, RoomAccessError } from '../services/rooms';
import { friendlyAuthError } from '../lib/errors';
import { normalizeInviteCode } from '../lib/format';

const DEMO_STEPS = [
  {
    title: 'Crie a sua sala',
    text: 'Dê um nome à sala (ou deixe em branco). Em um clique o SaimoCast gera um convite privado de 10 dígitos.',
  },
  {
    title: 'Compartilhe o convite',
    text: 'Mande o código ou o link para a sua turma. Até quatro pessoas entram na mesma sala, cada uma na sua casa.',
  },
  {
    title: 'Escolha e assista',
    text: 'Vídeo sincronizado, tela compartilhada ou um link escolhido a quatro. Play, pausa e avanço ficam iguais para todos.',
  },
];

const STRIP_ITEMS = [
  'YouTube',
  'Vimeo',
  'Mídia direta',
  'Vídeo sincronizado',
  'Tela compartilhada',
  'Escolher link',
  'Chat da sala',
  'Fila e votação',
  'Histórico',
];

const FAQ_ITEMS = [
  {
    q: 'O SaimoCast tem canais, filmes ou séries?',
    a: 'Não. O SaimoCast é uma sala para assistir junto: ele não traz, não hospeda e não distribui nenhum conteúdo. Cada pessoa usa o link ou o acesso legítimo que já tem.',
  },
  {
    q: 'Preciso criar conta?',
    a: 'Não. Ao criar ou entrar em uma sala, cada pessoa recebe uma sessão anônima. Sem cadastro, sem e-mail e sem senha.',
  },
  {
    q: 'Quantas pessoas entram na mesma sala?',
    a: 'Até quatro pessoas. O anfitrião cria a sala e compartilha o convite; quando as quatro vagas estão ocupadas, a sala fica cheia até alguém sair.',
  },
  {
    q: 'O que dá para assistir em sincronia?',
    a: 'Links do YouTube, do Vimeo e arquivos de vídeo ou áudio diretos. Qualquer outro site pode ser compartilhado como link para cada um abrir no próprio navegador, ou assistido pelo compartilhamento de tela.',
  },
  {
    q: 'Meus dados vão para algum servidor?',
    a: 'Só presença, sinalização e eventos pequenos passam pelo Supabase Realtime. Vídeo, tela e áudio viajam direto de um navegador ao outro. O chat, a fila e o histórico somem quando a sala é encerrada ou expira.',
  },
  {
    q: 'Tem anúncios ou rastreio?',
    a: 'Não. O SaimoCast não mostra anúncios e não usa ferramentas de rastreio.',
  },
];

export function HomePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [title, setTitle] = useState('');
  const [joinInput, setJoinInput] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [demoStep, setDemoStep] = useState(0);
  const [demoTitle, setDemoTitle] = useState('');
  const [demoCreated, setDemoCreated] = useState(false);

  const configured = appEnv.configured;

  useEffect(() => {
    const scrollTo = (location.state as { scrollTo?: string } | null)?.scrollTo;
    if (!scrollTo) return;
    const timer = window.setTimeout(() => {
      document.getElementById(scrollTo)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      navigate(location.pathname, { replace: true, state: null });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [location.state, location.pathname, navigate]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setCreateError(null);
    setBusy('create');
    try {
      const supabase = getSupabase();
      await ensureAnonymousSession(supabase);
      const cleanTitle = title.replace(/\s+/g, ' ').trim().slice(0, 80);
      const access = await createRoom(supabase, cleanTitle || undefined);
      navigate(`/sala/${access.inviteCode}`);
    } catch (error) {
      if (error instanceof RoomAccessError) setCreateError(error.message);
      else setCreateError(friendlyAuthError(error));
    } finally {
      setBusy(null);
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setJoinError(null);
    const code = normalizeInviteCode(joinInput);
    if (!code) {
      setJoinError('Código inválido. Cole o código de 10 dígitos ou o link completo do convite.');
      return;
    }
    setBusy('join');
    try {
      const supabase = getSupabase();
      await ensureAnonymousSession(supabase);
      const access = await joinRoom(supabase, code);
      navigate(`/sala/${access.inviteCode}`);
    } catch (error) {
      if (error instanceof RoomAccessError) setJoinError(error.message);
      else setJoinError(friendlyAuthError(error));
    } finally {
      setBusy(null);
    }
  }

  function scrollToStart() {
    document.getElementById('comecar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="page home-page">
      <SiteHeader nav />

      <main className="lp">
        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <section className="lp-hero" aria-labelledby="hero-title">
          <div className="lp-hero__grid" aria-hidden="true" />
          <div className="lp-hero__glow" aria-hidden="true" />

          <div className="lp-hero__copy">
            <span className="eyebrow">
              <span className="eyebrow__dot" aria-hidden="true" />
              Player para assistir juntos · até 4 telas
            </span>
            <h1 id="hero-title">
              Sua sala.
              <br />
              <em>Suas telas.</em>
              <br />
              Um só lugar.
            </h1>
            <p className="lp-hero__lead">
              O SaimoCast é uma <strong>sala privada</strong> para assistir junto, cada um na sua casa. Você traz o
              seu link (ou escolhe a tela) e o SaimoCast coloca todos na mesma cena:{' '}
              <strong>vídeo sincronizado</strong>, <strong>tela compartilhada</strong> e um link escolhido{' '}
              <strong>a quatro</strong>, com chat, fila e histórico na mesma sala.
            </p>

            <div className="lp-hero__actions">
              <button type="button" className="btn btn--primary btn--lg" onClick={scrollToStart}>
                <Sparkles size={19} aria-hidden="true" />
                Criar sala agora
              </button>
              <button type="button" className="btn btn--secondary btn--lg" onClick={() => setDemoStep(0)}>
                <Play size={18} aria-hidden="true" />
                Ver tudo o que ele faz
              </button>
            </div>

            <div className="lp-community" role="note">
              <span className="lp-community__icon" aria-hidden="true">
                <ShieldCheck size={20} />
              </span>
              <div>
                <strong>
                  Sala privada, até 4 pessoas
                  <span className="pill pill--new">Sem instalar</span>
                </strong>
                <span>Convite de 10 dígitos · sem cadastro · sem anúncios</span>
              </div>
            </div>
          </div>

          <div className="lp-hero__visual" aria-hidden="true">
            <div className="lp-mock">
              <div className="lp-mock__bar">
                <span className="lp-mock__dot lp-mock__dot--red" />
                <span className="lp-mock__dot lp-mock__dot--yellow" />
                <span className="lp-mock__dot lp-mock__dot--green" />
                <em>SaimoCast · Sala da turma</em>
              </div>
              <div className="lp-mock__body">
                <aside className="lp-mock__side">
                  <p className="lp-mock__label">Na sala</p>
                  <ul>
                    <li className="is-active">
                      <span className="lp-avatar lp-avatar--teal">VC</span>
                      <span>
                        <strong>Você</strong>
                        <small>Anfitrião</small>
                      </span>
                    </li>
                    <li>
                      <span className="lp-avatar lp-avatar--violet">AN</span>
                      <span>
                        <strong>Ana</strong>
                        <small>Na sala</small>
                      </span>
                    </li>
                    <li>
                      <span className="lp-avatar lp-avatar--blue">BR</span>
                      <span>
                        <strong>Bruno</strong>
                        <small>Na sala</small>
                      </span>
                    </li>
                    <li>
                      <span className="lp-avatar lp-avatar--amber">LE</span>
                      <span>
                        <strong>Léo</strong>
                        <small>Na sala</small>
                      </span>
                    </li>
                  </ul>
                  <p className="lp-mock__code">48213-90776</p>
                </aside>
                <div className="lp-mock__stage">
                  <div className="lp-mock__video">
                    <span className="lp-mock__live">AO VIVO</span>
                    <span className="lp-mock__play">
                      <Play size={22} fill="currentColor" />
                    </span>
                  </div>
                  <div className="lp-mock__caption">
                    <p>Vídeo sincronizado</p>
                    <strong>Play, pausa e avanço iguais para todos</strong>
                    <span>Você · Ana · Bruno · Léo</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="lp-phone">
              <div className="lp-phone__notch" />
              <p className="lp-phone__label">
                <span className="dot dot--online" /> Chat da sala
              </p>
              <div className="lp-phone__chat">
                <p className="lp-bubble">
                  <strong>Ana</strong> Já pode dar play?
                </p>
                <p className="lp-bubble">
                  <strong>Bruno</strong> Pronto aqui!
                </p>
                <p className="lp-bubble lp-bubble--self">
                  <strong>Você</strong> Bora começar.
                </p>
              </div>
              <div className="lp-phone__tabs">
                <span className="is-active" />
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        </section>

        {/* ── Stats + faixa de recursos ────────────────────────────────── */}
        <section className="lp-stats" aria-label="Números do SaimoCast">
          <div className="lp-stats__card">
            <p className="lp-stats__live">
              <span className="dot dot--online" /> Sem instalar
            </p>
            <dl className="lp-stats__grid">
              <div className="lp-stats__main">
                <dt>4</dt>
                <dd>pessoas por sala</dd>
              </div>
              <div>
                <dt>3</dt>
                <dd>modos de assistir</dd>
              </div>
              <div>
                <dt>0</dt>
                <dd>contas obrigatórias</dd>
              </div>
              <div>
                <dt>12 h</dt>
                <dd>de validade do convite</dd>
              </div>
            </dl>
          </div>
        </section>

        <div className="lp-strip" aria-hidden="true">
          <div className="lp-strip__track">
            {[...STRIP_ITEMS, ...STRIP_ITEMS].map((item, index) => (
              <span key={`${item}-${index}`}>{item}</span>
            ))}
          </div>
        </div>

        {/* ── Sobre ────────────────────────────────────────────────────── */}
        <section className="lp-section lp-about" id="sobre" aria-labelledby="sobre-title">
          <span className="eyebrow">
            <span className="eyebrow__dot" aria-hidden="true" />
            O que é o SaimoCast
          </span>
          <h2 id="sobre-title" className="lp-heading">
            Um ecossistema para você <em>assistir junto</em>, do seu jeito.
          </h2>
          <p className="lp-about__lead">
            Assistir junto à distância costuma dar trabalho: cada um em um aplicativo, o link perdido no chat, a
            tela fora de sincronia. O SaimoCast abre tudo numa sala só, bonita e igual em todos os aparelhos.{' '}
            <strong>Nós não vendemos, não hospedamos e não distribuímos nenhum conteúdo.</strong> Quem escolhe o que
            assistir é você.
          </p>

          <div className="lp-cards lp-cards--4">
            <article className="panel lp-card">
              <span className="section-icon" aria-hidden="true">
                <Link2 size={20} />
              </span>
              <h3>Você traz o seu link</h3>
              <p>
                Cole um link do YouTube, do Vimeo, um arquivo direto ou qualquer página. Se o que você quer está na
                sua tela, compartilhe a tela.
              </p>
            </article>
            <article className="panel lp-card">
              <span className="section-icon section-icon--violet" aria-hidden="true">
                <ShieldCheck size={20} />
              </span>
              <h3>A gente não hospeda nada</h3>
              <p>
                O SaimoCast é só a sala. Nenhum vídeo, filme ou série vem com o aplicativo, e a mídia não passa pelos
                servidores da sala.
              </p>
            </article>
            <article className="panel lp-card">
              <span className="section-icon" aria-hidden="true">
                <Lock size={20} />
              </span>
              <h3>Seus dados são seus</h3>
              <p>
                Sem anúncios e sem rastreio. Sem conta, você recebe uma sessão anônima e o chat, a fila e o histórico
                somem quando a sala é encerrada.
              </p>
            </article>
            <article className="panel lp-card">
              <span className="section-icon section-icon--violet" aria-hidden="true">
                <ShieldAlert size={20} />
              </span>
              <h3>Responsabilidade é de quem usa</h3>
              <p>
                Use o SaimoCast com conteúdo que você tem direito de assistir. Respeitamos os direitos autorais e
                esperamos o mesmo de você.
              </p>
            </article>
          </div>
        </section>

        {/* ── Como funciona ────────────────────────────────────────────── */}
        <section className="lp-section lp-how" id="como-funciona" aria-labelledby="como-title">
          <span className="eyebrow">
            <span className="eyebrow__dot" aria-hidden="true" />
            Como funciona
          </span>
          <h2 id="como-title" className="lp-heading">
            Três passos. <em>Sem cadastro obrigatório.</em>
          </h2>

          <div className="lp-how__grid">
            <div className="lp-steps">
              {DEMO_STEPS.map((step, index) => (
                <button
                  key={step.title}
                  type="button"
                  className={`lp-step${demoStep === index ? ' is-active' : ''}`}
                  onClick={() => setDemoStep(index)}
                  aria-pressed={demoStep === index}
                >
                  <span className="lp-step__num" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className="lp-step__text">
                    <strong>{step.title}</strong>
                    <span>{step.text}</span>
                  </span>
                </button>
              ))}
              <p className="lp-steps__hint">
                <Play size={13} aria-hidden="true" />
                Clique nos passos: a demonstração ao lado é interativa.
              </p>
            </div>

            <div className="lp-demo" aria-live="polite">
              <div className="lp-demo__bar">
                <span className="lp-mock__dot lp-mock__dot--red" />
                <span className="lp-mock__dot lp-mock__dot--yellow" />
                <span className="lp-mock__dot lp-mock__dot--green" />
                <em>SaimoCast</em>
              </div>

              {demoStep === 0 && (
                <div className="lp-demo__body">
                  <label className="field">
                    <span className="field__label">Nome da sala (opcional)</span>
                    <input
                      className="input lp-demo__input"
                      type="text"
                      value={demoTitle}
                      onChange={(event) => {
                        setDemoTitle(event.target.value);
                        setDemoCreated(false);
                      }}
                      placeholder="https://minha-sala"
                      maxLength={80}
                      aria-label="Nome da sala na demonstração"
                    />
                  </label>
                  <p className="lp-demo__help">
                    Só o nome já basta. O convite é gerado na hora, com 10 dígitos.
                  </p>
                  <button
                    type="button"
                    className="btn btn--primary btn--block lp-demo__btn"
                    onClick={() => setDemoCreated(true)}
                  >
                    <Sparkles size={17} aria-hidden="true" />
                    {demoCreated ? 'Sala criada!' : 'Criar sala privada'}
                  </button>
                  <div className="lp-demo__progress">
                    <span style={{ width: demoCreated ? '100%' : `${Math.min(90, 18 + demoTitle.length * 6)}%` }} />
                  </div>
                  <p className="lp-demo__status">
                    {demoCreated
                      ? `Sala “${demoTitle.trim() || 'Sexta de filme'}” criada · convite 48213-90776`
                      : demoTitle.trim()
                        ? 'Digitando…'
                        : 'Pronto para criar a sua sala.'}
                  </p>
                </div>
              )}

              {demoStep === 1 && (
                <div className="lp-demo__body">
                  <p className="lp-demo__label">Código do convite</p>
                  <p className="lp-demo__code">48213-90776</p>
                  <p className="lp-demo__link">https://saimocast.app/#/sala/4821390776</p>
                  <div className="lp-demo__row">
                    <span className="btn btn--secondary btn--sm">
                      <Check size={15} aria-hidden="true" /> Copiar código
                    </span>
                    <span className="btn btn--primary btn--sm">
                      <Link2 size={15} aria-hidden="true" /> Copiar link
                    </span>
                  </div>
                  <p className="lp-demo__status">Até quatro pessoas entram com este convite. Ele expira em 12 horas.</p>
                </div>
              )}

              {demoStep === 2 && (
                <div className="lp-demo__body">
                  <div className="lp-demo__player">
                    <span className="lp-mock__live">AO VIVO</span>
                    <span className="lp-mock__play">
                      <Play size={22} fill="currentColor" />
                    </span>
                  </div>
                  <div className="lp-demo__playing">
                    <div>
                      <strong>Vídeo sincronizado</strong>
                      <span>Play, pausa e avanço em sincronia para todos</span>
                    </div>
                    <span className="pill pill--soft">4 na sala</span>
                  </div>
                  <p className="lp-demo__status">
                    Você, Ana, Bruno e Léo assistindo juntos — cada um no seu aparelho.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ── Começar (ações reais) ────────────────────────────────────── */}
        <section className="lp-section lp-start" id="comecar" aria-labelledby="comecar-title">
          <span className="eyebrow">
            <span className="eyebrow__dot" aria-hidden="true" />
            Começar agora
          </span>
          <h2 id="comecar-title" className="lp-heading">
            Sua sala começa <em>aqui.</em>
          </h2>
          <p className="lp-start__lead">
            Crie uma sala privada para até quatro pessoas ou entre com o convite que você recebeu. Sem instalar, sem
            cadastro e sem anúncios.
          </p>

          {!configured ? (
            <ConfigNotice />
          ) : (
            <div className="home-actions">
              <form className="panel action-card action-card--create" onSubmit={handleCreate} noValidate>
                <div className="section-heading">
                  <span className="section-icon" aria-hidden="true">
                    <Plus size={20} />
                  </span>
                  <div>
                    <h2>Começar uma sala</h2>
                    <p>Crie uma sala e receba um link para chamar a sua turma.</p>
                  </div>
                </div>

                <label className="field">
                  <span className="field__label">Nome da sala (opcional)</span>
                  <input
                    className="input"
                    type="text"
                    value={title}
                    onChange={(event) => {
                      setTitle(event.target.value);
                      if (createError) setCreateError(null);
                    }}
                    placeholder="Ex.: Sexta de filme"
                    maxLength={80}
                    autoComplete="off"
                  />
                </label>

                {createError && (
                  <p className="form-error" role="alert">
                    {createError}
                  </p>
                )}

                <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={busy !== null}>
                  {busy === 'create' ? (
                    <LoaderCircle className="spin" size={19} aria-hidden="true" />
                  ) : (
                    <Sparkles size={19} aria-hidden="true" />
                  )}
                  {busy === 'create' ? 'Preparando a sala…' : 'Criar sala privada'}
                </button>
                <p className="field__help">
                  O convite expira em 12 horas e funciona para até quatro pessoas. O anfitrião pode encerrar a sala
                  quando quiser.
                </p>
              </form>

              <form className="panel action-card action-card--join" onSubmit={handleJoin} noValidate>
                <div className="section-heading">
                  <span className="section-icon section-icon--violet" aria-hidden="true">
                    <ArrowRight size={20} />
                  </span>
                  <div>
                    <h2>Entrar com convite</h2>
                    <p>Recebeu um código ou link? Cole aqui para entrar na sala.</p>
                  </div>
                </div>

                <label className="field">
                  <span className="field__label">Código ou link do convite</span>
                  <input
                    className="input"
                    type="text"
                    value={joinInput}
                    onChange={(event) => {
                      setJoinInput(event.target.value);
                      if (joinError) setJoinError(null);
                    }}
                    placeholder="Ex.: 12345-67890 ou o link completo"
                    maxLength={400}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={Boolean(joinError)}
                  />
                </label>

                {joinError && (
                  <p className="form-error" role="alert">
                    {joinError}
                  </p>
                )}

                <button type="submit" className="btn btn--secondary btn--block btn--lg" disabled={busy !== null}>
                  {busy === 'join' ? (
                    <LoaderCircle className="spin" size={19} aria-hidden="true" />
                  ) : (
                    <Users size={19} aria-hidden="true" />
                  )}
                  {busy === 'join' ? 'Entrando na sala…' : 'Entrar na sala'}
                </button>
                <p className="field__help">
                  Ao entrar, você ocupa uma das quatro vagas. Se todas estiverem ocupadas, a sala estará cheia.
                </p>
              </form>
            </div>
          )}
        </section>

        {/* ── Modos ────────────────────────────────────────────────────── */}
        <section className="lp-section lp-modes" id="modos" aria-labelledby="modos-title">
          <span className="eyebrow">
            <span className="eyebrow__dot" aria-hidden="true" />
            Modos de assistir
          </span>
          <h2 id="modos-title" className="lp-heading">
            Um link. <em>Quatro telas.</em> A mesma cena.
          </h2>
          <p className="lp-section__lead">
            Escolham o modo que combina com a noite. Dá para trocar a qualquer momento, sem sair da sala.
          </p>

          <div className="lp-cards lp-cards--3">
            <article className="panel lp-mode">
              <span className="mode-card__icon mode-card__icon--teal" aria-hidden="true">
                <Tv size={22} />
              </span>
              <h3>Vídeo sincronizado</h3>
              <p>
                Cada um reproduz o próprio vídeo, e play, pausa e avanço ficam em sincronia. Funciona com links
                diretos de mídia, YouTube e Vimeo pelos players oficiais.
              </p>
            </article>
            <article className="panel lp-mode">
              <span className="mode-card__icon mode-card__icon--violet" aria-hidden="true">
                <MonitorUp size={22} />
              </span>
              <h3>Compartilhar tela</h3>
              <p>
                Uma pessoa transmite a aba, a janela ou a tela inteira ao vivo, com áudio e microfone opcionais. A
                mídia viaja direto entre os dispositivos por WebRTC.
              </p>
            </article>
            <article className="panel lp-mode">
              <span className="mode-card__icon mode-card__icon--teal" aria-hidden="true">
                <Link2 size={22} />
              </span>
              <h3>Escolher um link</h3>
              <p>
                Combine um site e abram o link cada um no seu navegador. Em sites externos, o app avisa com
                honestidade: não há como sincronizar o player deles.
              </p>
            </article>
          </div>
        </section>

        {/* ── Recursos e princípios ────────────────────────────────────── */}
        <section className="lp-section lp-features" id="recursos" aria-labelledby="recursos-title">
          <span className="eyebrow">
            <span className="eyebrow__dot" aria-hidden="true" />
            Tudo o que ele faz
          </span>
          <h2 id="recursos-title" className="lp-heading">
            Tudo o que você espera, <em>e um pouco mais.</em>
          </h2>

          <div className="lp-cards lp-cards--3">
            <article className="panel lp-card lp-card--row">
              <span className="note-card__icon" aria-hidden="true">
                <ListVideo size={19} />
              </span>
              <div>
                <h3>Fila e votação</h3>
                <p>
                  Montem uma fila de vídeos e votem para pular o atual. O anfitrião também pode forçar a troca.
                </p>
              </div>
            </article>
            <article className="panel lp-card lp-card--row">
              <span className="note-card__icon" aria-hidden="true">
                <MessageCircle size={19} />
              </span>
              <div>
                <h3>Chat da sala</h3>
                <p>Um chat de texto opcional para combinar volume, pausas e a próxima escolha. Nada fica salvo.</p>
              </div>
            </article>
            <article className="panel lp-card lp-card--row">
              <span className="note-card__icon" aria-hidden="true">
                <History size={19} />
              </span>
              <div>
                <h3>Histórico</h3>
                <p>O que já passou na sala fica listado para vocês, e é apagado quando a sala é encerrada.</p>
              </div>
            </article>
            <article className="panel lp-card lp-card--row">
              <span className="note-card__icon" aria-hidden="true">
                <Lock size={19} />
              </span>
              <div>
                <h3>Privacidade em primeiro lugar</h3>
                <p>
                  O Supabase Realtime transporta apenas presença, sinalização e eventos pequenos. Vídeo, tela e
                  áudio nunca passam por um servidor nosso.
                </p>
              </div>
            </article>
            <article className="panel lp-card lp-card--row">
              <span className="note-card__icon" aria-hidden="true">
                <ShieldCheck size={19} />
              </span>
              <div>
                <h3>Sem atalhos duvidosos</h3>
                <p>
                  O app não raspa sites, não contorna DRM, paywall ou bloqueio de incorporação e não guarda filmes
                  e séries. Cada pessoa usa o acesso legítimo que já tem.
                </p>
              </div>
            </article>
            <article className="panel lp-card lp-card--row">
              <span className="note-card__icon" aria-hidden="true">
                <Users size={19} />
              </span>
              <div>
                <h3>Até quatro pessoas</h3>
                <p>
                  O anfitrião cria a sala, até três pessoas entram com o convite. Quem chegou vê tudo pela lista de
                  participantes.
                </p>
              </div>
            </article>
          </div>
        </section>

        {/* ── FAQ ──────────────────────────────────────────────────────── */}
        <section className="lp-section lp-faq" id="faq" aria-labelledby="faq-title">
          <span className="eyebrow">
            <span className="eyebrow__dot" aria-hidden="true" />
            Perguntas frequentes
          </span>
          <h2 id="faq-title" className="lp-heading">
            Ficou com <em>alguma dúvida?</em>
          </h2>

          <div className="lp-faq__list">
            {FAQ_ITEMS.map((item, index) => (
              <details key={item.q} className="lp-faq__item" open={index === 0}>
                <summary>
                  <span>{item.q}</span>
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>

          <div className="lp-faq__cta">
            <div>
              <h3>
                <Crown size={18} aria-hidden="true" /> Quer entender melhor?
              </h3>
              <p>Veja como o SaimoCast pensa e quais links tocam em sincronia.</p>
            </div>
            <div className="button-row">
              <button type="button" className="btn btn--primary" onClick={scrollToStart}>
                <Sparkles size={18} aria-hidden="true" />
                Criar sala agora
              </button>
              <button type="button" className="btn btn--secondary" onClick={() => navigate('/sobre')}>
                Sobre o SaimoCast
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
