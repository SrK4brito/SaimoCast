import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Link2,
  ListVideo,
  Lock,
  MessageCircle,
  MonitorUp,
  Server,
  ShieldCheck,
  Sparkles,
  Tv,
  Users,
} from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';

const MODES = [
  {
    icon: Tv,
    title: 'Vídeo sincronizado',
    text: 'Play, pausa, avanço e volume em sincronia para YouTube, Vimeo e arquivos de mídia diretos. Dá para montar uma fila e colocar mais vídeos na sequência.',
    tone: 'amber',
  },
  {
    icon: MonitorUp,
    title: 'Compartilhar tela',
    text: 'Uma pessoa transmite a aba, a janela ou a tela inteira ao vivo por WebRTC, com áudio da tela e microfone opcionais. Funciona para qualquer conteúdo que vocês tenham direito de assistir.',
    tone: 'violet',
  },
  {
    icon: Link2,
    title: 'Escolher um link',
    text: 'Combine um vídeo ou um site e abram cada um no seu navegador. Links suportados abrem no player sincronizado; os demais viram um cartão com o botão “Abrir link”.',
    tone: 'teal',
  },
];

const PRINCIPLES = [
  {
    icon: Lock,
    title: 'Privacidade em primeiro lugar',
    text: 'A sala é privada, tem no máximo quatro pessoas e usa um convite numérico de 10 dígitos que expira em 12 horas. Não é preciso criar conta: cada pessoa recebe uma sessão anônima.',
  },
  {
    icon: Server,
    title: 'A mídia não passa por um servidor nosso',
    text: 'O Supabase Realtime transporta apenas presença, sinalização e eventos pequenos. Vídeo, tela e áudio viajam direto de um navegador ao outro (ou por um TURN que você configurar).',
  },
  {
    icon: ShieldCheck,
    title: 'Sem atalhos duvidosos',
    text: 'O app não raspa sites, não contorna DRM, paywall, login ou bloqueio de incorporação, não lê iframes de outras origens e não usa proxies. Cada um usa o acesso legítimo que já tem.',
  },
  {
    icon: Sparkles,
    title: 'Leve e direto no navegador',
    text: 'É um site estático, sem instalar nada. O chat, a fila e o histórico ficam na sala e somem quando ela é encerrada ou expira.',
  },
];

export function AboutPage() {
  return (
    <div className="page info-page">
      <SiteHeader subtitle="sobre o projeto" />

      <main className="info-main">
        <section className="info-hero" aria-labelledby="about-title">
          <span className="eyebrow">
            <Sparkles size={15} aria-hidden="true" />
            Sobre o projeto
          </span>
          <h1 id="about-title">
            Uma sala.
            <br />
            <em>Até quatro telas.</em>
          </h1>
          <p>
            O SaimoCast é um cantinho privado na internet para até quatro pessoas assistirem juntas, cada uma na sua
            casa. Sem instalar aplicativo, sem cadastro e sem complicação: você cria a sala, manda o convite e
            combina o que vão ver.
          </p>
        </section>

        <section className="info-grid info-grid--3" aria-label="Destaques do SaimoCast">
          <article className="panel feature-card">
            <span className="section-icon" aria-hidden="true">
              <Users size={20} />
            </span>
            <h2>Feito para a sua turma</h2>
            <p>Uma sala privada com quatro vagas: o anfitrião e até três convidados. Ninguém mais entra sem o código.</p>
          </article>
          <article className="panel feature-card">
            <span className="section-icon section-icon--violet" aria-hidden="true">
              <Clock size={20} />
            </span>
            <h2>Convite de 10 dígitos</h2>
            <p>Código numérico aleatório que expira em 12 horas. O anfitrião pode encerrar a sala quando quiser.</p>
          </article>
          <article className="panel feature-card">
            <span className="section-icon section-icon--teal" aria-hidden="true">
              <MessageCircle size={20} />
            </span>
            <h2>Tudo na mesma sala</h2>
            <p>Vídeo sincronizado, compartilhamento de tela, escolha de link, fila, histórico e chat em um só lugar.</p>
          </article>
        </section>

        <section className="panel info-panel" aria-labelledby="about-modes-title">
          <div className="section-heading">
            <span className="section-icon" aria-hidden="true">
              <ListVideo size={20} />
            </span>
            <div>
              <h2 id="about-modes-title">Três jeitos de assistir juntos</h2>
              <p>Vocês podem trocar de modo a qualquer momento, sem sair da sala.</p>
            </div>
          </div>

          <div className="info-grid info-grid--3 info-grid--nested">
            {MODES.map((mode) => {
              const Icon = mode.icon;
              return (
                <article key={mode.title} className="feature-card feature-card--plain">
                  <span className={`section-icon section-icon--${mode.tone} section-icon--sm`} aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <h3>{mode.title}</h3>
                  <p>{mode.text}</p>
                </article>
              );
            })}
          </div>

          <p className="info-panel__more">
            Quer saber exatamente quais links tocam em sincronia?{' '}
            <Link to="/links-compativeis">Veja a lista de links compatíveis</Link>.
          </p>
        </section>

        <section className="info-section" aria-labelledby="about-principles-title">
          <div className="section-title">
            <h2 id="about-principles-title">Como o app pensa</h2>
            <p>Privacidade, transparência e respeito ao conteúdo de quem criou o vídeo.</p>
          </div>
          <div className="info-grid info-grid--2">
            {PRINCIPLES.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.title} className="panel feature-card">
                  <span className="section-icon section-icon--sm" aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="panel info-panel info-panel--cta" aria-labelledby="about-cta-title">
          <div>
            <h2 id="about-cta-title">Pronto para a próxima sessão?</h2>
            <p>
              Crie uma sala privada, compartilhe o código de 10 dígitos com quem você quer e escolha o primeiro
              vídeo.
            </p>
          </div>
          <div className="button-row button-row--center">
            <Link to="/" className="btn btn--primary">
              <Sparkles size={18} aria-hidden="true" />
              Criar ou entrar em uma sala
            </Link>
            <Link to="/links-compativeis" className="btn btn--secondary">
              <Link2 size={18} aria-hidden="true" />
              Ver links compatíveis
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
