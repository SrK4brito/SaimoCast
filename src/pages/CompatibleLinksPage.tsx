import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Film,
  Globe,
  Info,
  ListVideo,
  Minus,
  MonitorUp,
  Music,
  ShieldAlert,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';

const DIRECT_VIDEO_EXTENSIONS = ['.mp4', '.m4v', '.webm', '.ogv', '.ogg', '.mov', '.m3u8'];
const DIRECT_AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.aac', '.flac', '.wav', '.opus', '.oga'];

const YOUTUBE_EXAMPLES = [
  'youtube.com/watch?v=ID',
  'youtu.be/ID',
  'youtube.com/shorts/ID',
  'youtube.com/live/ID',
  'youtube.com/embed/ID',
  'music.youtube.com/watch?v=ID',
];

const VIMEO_EXAMPLES = [
  'vimeo.com/123456789',
  'vimeo.com/123456789/hash',
  'player.vimeo.com/video/123456789',
  'vimeo.com/123456789?h=hash',
];

const COMPATIBILITY = [
  {
    id: 'youtube',
    icon: Film,
    tone: 'danger',
    title: 'YouTube',
    subtitle: 'Player oficial (IFrame Player API)',
    hosts: 'youtube.com · youtu.be · m.youtube.com · music.youtube.com · youtube-nocookie.com',
    synced: true,
    queued: true,
    history: true,
    note: 'Carregado de youtube-nocookie.com. Vídeos com incorporação bloqueada, restrição de idade, DRM ou bloqueio regional podem não tocar — o app avisa e não tenta contornar.',
  },
  {
    id: 'vimeo',
    icon: Tv,
    tone: 'info',
    title: 'Vimeo',
    subtitle: 'Player oficial (SDK @vimeo/player)',
    hosts: 'vimeo.com · player.vimeo.com · m.vimeo.com',
    synced: true,
    queued: true,
    history: true,
    note: 'Aceita links públicos e links privados com hash. Respeita a privacidade e a permissão de incorporação configuradas por quem publicou o vídeo.',
  },
  {
    id: 'direct',
    icon: Music,
    tone: 'teal',
    title: 'Mídia direta',
    subtitle: 'Player nativo do navegador (<video>)',
    hosts: 'Arquivos de vídeo ou áudio com extensão reconhecida, em http:// ou https://',
    synced: true,
    queued: true,
    history: true,
    note: 'O servidor do arquivo precisa permitir a reprodução no navegador (CORS) e usar codecs suportados. Em sites HTTPS, prefira links https:// para evitar bloqueio de conteúdo misto.',
  },
  {
    id: 'external',
    icon: Globe,
    tone: 'neutral',
    title: 'Outros sites',
    subtitle: 'Modo Escolher link (abrir em cada navegador)',
    hosts: 'Qualquer endereço http:// ou https://, como serviços de streaming, portais e TVs ao vivo',
    synced: false,
    queued: false,
    history: false,
    note: 'O app não controla o player desses sites. Cada pessoa abre o link no próprio navegador com a conta e a assinatura que já tem; para assistir em sincronia, usem Compartilhar tela.',
  },
];

function Cap({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className={`cap${ok ? ' is-yes' : ' is-no'}`}>
      {ok ? <Check size={14} aria-hidden="true" /> : <Minus size={14} aria-hidden="true" />}
      <span>{label}</span>
    </li>
  );
}

export function CompatibleLinksPage() {
  return (
    <div className="page info-page">
      <SiteHeader subtitle="guia de compatibilidade" />

      <main className="info-main">
        <section className="info-hero" aria-labelledby="compat-title">
          <span className="eyebrow">
            <ListVideo size={15} aria-hidden="true" />
            Guia de compatibilidade
          </span>
          <h1 id="compat-title">
            Links compatíveis com o <em>Vídeo sincronizado</em>
          </h1>
          <p>
            YouTube, Vimeo e arquivos de mídia diretos tocam em todos os navegadores da sala com play, pausa e
            avanço em sincronia, entram na fila e aparecem no histórico da sala. Qualquer outro site pode ser compartilhado
            como link para cada um abrir no próprio navegador.
          </p>
        </section>

        <section className="panel info-panel" aria-labelledby="compat-matrix-title">
          <div className="section-heading">
            <span className="section-icon" aria-hidden="true">
              <Check size={20} />
            </span>
            <div>
              <h2 id="compat-matrix-title">Resumo rápido</h2>
              <p>O que cada tipo de endereço oferece dentro da sala.</p>
            </div>
          </div>

          <ul className="compat-list">
            {COMPATIBILITY.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.id} className="compat-item">
                  <div className="compat-item__title">
                    <span className={`platform-icon platform-icon--${item.tone}`} aria-hidden="true">
                      <Icon size={19} />
                    </span>
                    <div>
                      <strong>{item.title}</strong>
                      <small>{item.subtitle}</small>
                    </div>
                  </div>
                  <ul className="compat-item__caps" aria-label={`Recursos para ${item.title}`}>
                    <Cap ok={item.synced} label="Vídeo sincronizado" />
                    <Cap ok={item.queued} label="Fila" />
                    <Cap ok={item.history} label="Histórico" />
                  </ul>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="info-grid info-grid--2" aria-label="Detalhes por plataforma">
          <article className="panel platform-card" aria-labelledby="yt-title">
            <div className="platform-card__head">
              <span className="platform-icon platform-icon--danger" aria-hidden="true">
                <Film size={21} />
              </span>
              <div>
                <h2 id="yt-title">YouTube</h2>
                <p className="platform-card__sub">IFrame Player API oficial · youtube-nocookie.com</p>
              </div>
            </div>
            <p>
              O app usa o player oficial do YouTube. Play, pausa, avanço e o fim do vídeo são sincronizados entre
              todos os participantes.
            </p>
            <div>
              <span className="platform-card__label">Formatos de link aceitos</span>
              <ul className="code-list">
                {YOUTUBE_EXAMPLES.map((example) => (
                  <li key={example}>
                    <code>{example}</code>
                  </li>
                ))}
              </ul>
            </div>
            <ul className="check-list">
              <li>
                <Check size={15} aria-hidden="true" /> Toca em vídeo sincronizado, entra na fila e no histórico.
              </li>
              <li>
                <X size={15} aria-hidden="true" /> Não toca se o dono bloquear incorporação, houver restrição de
                idade, DRM ou bloqueio regional.
              </li>
              <li>
                <X size={15} aria-hidden="true" /> Transmissões ao vivo e Shorts dependem do que o player oficial
                permite; o app não contorna bloqueios.
              </li>
            </ul>
          </article>

          <article className="panel platform-card" aria-labelledby="vimeo-title">
            <div className="platform-card__head">
              <span className="platform-icon platform-icon--info" aria-hidden="true">
                <Tv size={21} />
              </span>
              <div>
                <h2 id="vimeo-title">Vimeo</h2>
                <p className="platform-card__sub">SDK oficial @vimeo/player</p>
              </div>
            </div>
            <p>
              Usa o player oficial do Vimeo, incluindo vídeos privados com hash de compartilhamento. Play, pausa,
              avanço e fim são sincronizados.
            </p>
            <div>
              <span className="platform-card__label">Formatos de link aceitos</span>
              <ul className="code-list">
                {VIMEO_EXAMPLES.map((example) => (
                  <li key={example}>
                    <code>{example}</code>
                  </li>
                ))}
              </ul>
            </div>
            <ul className="check-list">
              <li>
                <Check size={15} aria-hidden="true" /> Toca em vídeo sincronizado, entra na fila e no histórico.
              </li>
              <li>
                <X size={15} aria-hidden="true" /> Vídeos com incorporação desativada, senha ou restrição do criador
                não tocam.
              </li>
              <li>
                <Info size={15} aria-hidden="true" /> O hash privado do link é preservado no player.
              </li>
            </ul>
          </article>

          <article className="panel platform-card" aria-labelledby="direct-title">
            <div className="platform-card__head">
              <span className="platform-icon platform-icon--teal" aria-hidden="true">
                <Music size={21} />
              </span>
              <div>
                <h2 id="direct-title">Mídia direta</h2>
                <p className="platform-card__sub">Player nativo do navegador</p>
              </div>
            </div>
            <p>
              Links que apontam direto para um arquivo de vídeo ou áudio abrem no player nativo do navegador, com
              controles próprios e sincronização entre todos os participantes.
            </p>
            <div>
              <span className="platform-card__label">Vídeo</span>
              <ul className="tag-list">
                {DIRECT_VIDEO_EXTENSIONS.map((ext) => (
                  <li key={ext}>
                    <code>{ext}</code>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <span className="platform-card__label">Áudio</span>
              <ul className="tag-list">
                {DIRECT_AUDIO_EXTENSIONS.map((ext) => (
                  <li key={ext}>
                    <code>{ext}</code>
                  </li>
                ))}
              </ul>
            </div>
            <ul className="check-list">
              <li>
                <Check size={15} aria-hidden="true" /> Entra na fila e no histórico como qualquer vídeo
                sincronizado.
              </li>
              <li>
                <X size={15} aria-hidden="true" /> Depende de o servidor permitir CORS e de o navegador suportar o
                codec.
              </li>
              <li>
                <Info size={15} aria-hidden="true" /> HLS (<code>.m3u8</code>) funciona onde o navegador tem suporte
                nativo (costuma variar entre Safari/iOS e Chrome/Firefox).
              </li>
            </ul>
          </article>

          <article className="panel platform-card" aria-labelledby="external-title">
            <div className="platform-card__head">
              <span className="platform-icon platform-icon--neutral" aria-hidden="true">
                <Globe size={21} />
              </span>
              <div>
                <h2 id="external-title">Outros sites</h2>
                <p className="platform-card__sub">Modo Escolher link · “Abrir link”</p>
              </div>
            </div>
            <p>
              Qualquer endereço <code>http://</code> ou <code>https://</code> pode ser compartilhado na sala. Se o
              site não for YouTube, Vimeo ou mídia direta, ele vira um cartão com título, domínio e o botão{' '}
              <strong>Abrir link</strong>.
            </p>
            <ul className="check-list">
              <li>
                <Check size={15} aria-hidden="true" /> Cada pessoa abre no próprio navegador e entra com a própria
                conta.
              </li>
              <li>
                <X size={15} aria-hidden="true" /> O app não controla nem sincroniza play, pausa ou avanço de players
                externos.
              </li>
              <li>
                <MonitorUp size={15} aria-hidden="true" /> Para assistirem juntos em tempo real, usem{' '}
                <strong>Compartilhar tela</strong>.
              </li>
              <li>
                <X size={15} aria-hidden="true" /> Serviços com DRM (como plataformas de streaming por assinatura)
                não podem ser incorporados nem contornados; conteúdo protegido pode aparecer em preto ao compartilhar
                a tela, dependendo do navegador.
              </li>
            </ul>
          </article>
        </section>

        <section className="panel info-panel" aria-labelledby="compat-rules-title">
          <div className="section-heading">
            <span className="section-icon section-icon--warning" aria-hidden="true">
              <ShieldAlert size={20} />
            </span>
            <div>
              <h2 id="compat-rules-title">O que não é compatível (e não tentamos forçar)</h2>
              <p>O app é transparente sobre os limites para não prometer o que não pode entregar.</p>
            </div>
          </div>
          <ul className="rules-list">
            <li>
              <X size={16} aria-hidden="true" />
              <span>
                <strong>DRM, paywall e login:</strong> o app não quebra proteções, não extrai streams protegidos e
                não contorna telas de assinatura.
              </span>
            </li>
            <li>
              <X size={16} aria-hidden="true" />
              <span>
                <strong>Raspagem e proxies:</strong> não lemos o HTML de sites, não procuramos arquivos escondidos e
                não usamos proxies para “descobrir” vídeos.
              </span>
            </li>
            <li>
              <X size={16} aria-hidden="true" />
              <span>
                <strong>Iframes de outras origens:</strong> o app só controla os players oficiais de YouTube e Vimeo
                pelas APIs públicas deles. O restante é apenas um link.
              </span>
            </li>
            <li>
              <X size={16} aria-hidden="true" />
              <span>
                <strong>Esquemas perigosos ou locais:</strong> apenas <code>http://</code> e <code>https://</code>{' '}
                são aceitos. Endereços com <code>javascript:</code>, <code>file:</code>, <code>data:</code> ou com
                usuário e senha embutidos são recusados.
              </span>
            </li>
            <li>
              <Info size={16} aria-hidden="true" />
              <span>
                <strong>Celulares:</strong> vídeo sincronizado e escolher link funcionam no navegador do celular;
                compartilhar tela e principalmente o áudio da tela variam conforme o navegador e o sistema.
              </span>
            </li>
          </ul>
        </section>

        <section className="panel info-panel" aria-labelledby="compat-how-title">
          <div className="section-heading">
            <span className="section-icon section-icon--violet" aria-hidden="true">
              <ExternalLink size={20} />
            </span>
            <div>
              <h2 id="compat-how-title">Como testar um link</h2>
              <p>O próprio app identifica o tipo de endereço antes de você compartilhar.</p>
            </div>
          </div>
          <ol className="steps">
            <li>
              Entre em uma sala e abra o modo <strong>Escolher link</strong>.
            </li>
            <li>
              Cole a URL no campo <strong>URL do vídeo ou site</strong>. O app mostra na hora se é YouTube, Vimeo,
              mídia direta ou um site externo.
            </li>
            <li>
              Use <strong>Compartilhar escolha</strong> para tocar agora ou <strong>Adicionar à fila</strong> para
              deixar na sequência do modo Vídeo sincronizado.
            </li>
            <li>
              Se o player avisar que o vídeo não pode ser incorporado ou se o arquivo direto falhar, tente outro
              link ou use <strong>Compartilhar tela</strong>.
            </li>
          </ol>
        </section>

        <section className="panel info-panel info-panel--cta" aria-labelledby="compat-cta-title">
          <div>
            <h2 id="compat-cta-title">Teste com o seu link</h2>
            <p>Crie uma sala privada ou entre com um convite e experimente os três modos.</p>
          </div>
          <div className="button-row button-row--center">
            <Link to="/" className="btn btn--primary">
              <Sparkles size={18} aria-hidden="true" />
              Ir para a sala
            </Link>
            <Link to="/sobre" className="btn btn--secondary">
              <Info size={18} aria-hidden="true" />
              Sobre o SaimoCast
            </Link>
            <Link to="/" className="btn btn--ghost">
              <ArrowLeft size={17} aria-hidden="true" />
              Voltar ao início
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
