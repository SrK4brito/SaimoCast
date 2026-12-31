import { describe, expect, it } from 'vitest';
import {
  MediaValidationError,
  buildVimeoEmbedUrl,
  buildYouTubeEmbedUrl,
  classifyUrl,
  isEmbeddableProvider,
  normalizeHttpUrl,
  selectionFromInput,
  titleFromUrl,
  validateLinkSelection,
  validateMediaSelection,
} from './media';

describe('normalizeHttpUrl', () => {
  it('completa URLs sem protocolo com https', () => {
    expect(normalizeHttpUrl('exemplo.com/video.mp4')).toBe('https://exemplo.com/video.mp4');
  });

  it('mantém http e https', () => {
    expect(normalizeHttpUrl('http://exemplo.com/a')).toBe('http://exemplo.com/a');
    expect(normalizeHttpUrl('  https://exemplo.com/a  ')).toBe('https://exemplo.com/a');
  });

  it('rejeita esquemas perigosos e entradas inválidas', () => {
    expect(() => normalizeHttpUrl('javascript:alert(1)')).toThrow(MediaValidationError);
    expect(() => normalizeHttpUrl('data:text/html,oi')).toThrow(MediaValidationError);
    expect(() => normalizeHttpUrl('file:///etc/passwd')).toThrow(MediaValidationError);
    expect(() => normalizeHttpUrl('https://usuario:senha@exemplo.com')).toThrow(MediaValidationError);
    expect(() => normalizeHttpUrl('https://exemplo.com/a b')).toThrow(MediaValidationError);
    expect(() => normalizeHttpUrl('')).toThrow(MediaValidationError);
  });
});

describe('classifyUrl', () => {
  it('reconhece várias formas de links do YouTube', () => {
    const cases = [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=10s',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    ];
    for (const input of cases) {
      const result = classifyUrl(input);
      expect(result.provider, input).toBe('youtube');
      expect(result.providerId, input).toBe('dQw4w9WgXcQ');
      expect(result.url, input).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    }
  });

  it('reconhece links do Vimeo com e sem hash privado', () => {
    const simple = classifyUrl('https://vimeo.com/76979871');
    expect(simple.provider).toBe('vimeo');
    expect(simple.providerId).toBe('76979871');
    expect(simple.providerHash).toBeUndefined();

    const unlisted = classifyUrl('https://vimeo.com/76979871/abc123def456');
    expect(unlisted.provider).toBe('vimeo');
    expect(unlisted.providerHash).toBe('abc123def456');
    expect(unlisted.url).toBe('https://vimeo.com/76979871/abc123def456');

    const player = classifyUrl('https://player.vimeo.com/video/76979871?h=abc123def456');
    expect(player.provider).toBe('vimeo');
    expect(player.providerId).toBe('76979871');
    expect(player.providerHash).toBe('abc123def456');
  });

  it('classifica extensões de mídia direta', () => {
    for (const input of [
      'https://cdn.exemplo.com/filme.mp4',
      'https://cdn.exemplo.com/filme.webm?token=abc',
      'https://cdn.exemplo.com/audio.mp3',
      'https://cdn.exemplo.com/playlist.m3u8',
    ]) {
      const result = classifyUrl(input);
      expect(result.provider, input).toBe('direct');
      expect(result.providerLabel).toBe('Mídia direta');
    }
  });

  it('trata outros sites como externos, sem tentar extrair player', () => {
    const netflix = classifyUrl('https://www.netflix.com/watch/80057281');
    expect(netflix.provider).toBe('external');
    expect(netflix.providerLabel).toBe('netflix.com');
    expect(netflix.hostname).toBe('netflix.com');

    const youtubeHome = classifyUrl('https://www.youtube.com/');
    expect(youtubeHome.provider).toBe('external');
  });
});

describe('selectionFromInput', () => {
  it('gera mídia sincronizável para YouTube, Vimeo e mídia direta', () => {
    const yt = selectionFromInput('  Meu   vídeo ', 'https://youtu.be/dQw4w9WgXcQ', { id: 'u1', name: 'Ana' });
    expect(yt.media).not.toBeNull();
    expect(yt.link.provider).toBe('youtube');
    expect(yt.link.title).toBe('Meu vídeo');
    expect(yt.media?.sharedByName).toBe('Ana');
    expect(yt.media?.providerId).toBe('dQw4w9WgXcQ');

    const direct = selectionFromInput('', 'https://cdn.exemplo.com/curta.mp4', { id: 'u1', name: 'Ana' });
    expect(direct.media?.provider).toBe('direct');
    expect(direct.link.title).toBe('curta');

    const vimeo = selectionFromInput('Filme', 'https://vimeo.com/76979871/abc123def456');
    expect(vimeo.media?.provider).toBe('vimeo');
    expect(vimeo.media?.providerHash).toBe('abc123def456');
  });

  it('gera apenas link (sem mídia) para sites externos', () => {
    const result = selectionFromInput('Série', 'https://www.netflix.com/watch/80057281', { id: 'u1', name: 'Ana' });
    expect(result.media).toBeNull();
    expect(result.link.provider).toBe('external');
    expect(result.link.title).toBe('Série');
    expect(result.link.url).toBe('https://www.netflix.com/watch/80057281');
    expect(result.link.sharedById).toBe('u1');
    expect(result.link.sharedByName).toBe('Ana');
  });

  it('propaga o erro de validação para URLs inválidas', () => {
    expect(() => selectionFromInput('x', 'javascript:alert(1)')).toThrow(MediaValidationError);
  });
});

describe('titleFromUrl', () => {
  it('gera títulos legíveis de fallback', () => {
    expect(titleFromUrl('https://youtu.be/dQw4w9WgXcQ')).toBe('Vídeo no YouTube (dQw4w9WgXcQ)');
    expect(titleFromUrl('https://vimeo.com/76979871')).toBe('Vídeo no Vimeo (76979871)');
    expect(titleFromUrl('https://cdn.exemplo.com/pasta/Minha%20Noite.mp4')).toBe('Minha Noite');
  });
});

describe('validateMediaSelection e validateLinkSelection', () => {
  it('aceita seleções coerentes e normaliza campos', () => {
    const media = validateMediaSelection({
      provider: 'youtube',
      providerId: 'dQw4w9WgXcQ',
      title: '  Título   longo  ',
      url: 'https://youtu.be/dQw4w9WgXcQ',
      sharedByName: '  Ana  ',
    });
    expect(media?.url).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(media?.sharedByName).toBe('Ana');
  });

  it('rejeita seleções incoerentes ou com URLs inválidas', () => {
    expect(
      validateMediaSelection({ provider: 'youtube', providerId: 'outro000000', title: 'x', url: 'https://youtu.be/dQw4w9WgXcQ' }),
    ).toBeNull();
    expect(
      validateMediaSelection({ provider: 'external', title: 'x', url: 'https://exemplo.com' }),
    ).toBeNull();
    expect(
      validateMediaSelection({ provider: 'direct', title: 'x', url: 'javascript:alert(1)' }),
    ).toBeNull();
    expect(validateMediaSelection(null)).toBeNull();

    const link = validateLinkSelection({
      provider: 'external',
      title: 'Site',
      url: 'https://exemplo.com/a',
      sharedById: 'u1',
      sharedByName: 'Ana',
      sharedAt: 123,
    });
    expect(link?.providerLabel).toBe('exemplo.com');
    expect(link?.sharedAt).toBe(123);
    expect(
      validateLinkSelection({
        provider: 'direct',
        title: 'Site',
        url: 'https://exemplo.com/a',
        sharedById: 'u1',
        sharedByName: 'Ana',
      }),
    ).toBeNull();
  });
});

describe('URLs de incorporação e provedores', () => {
  it('monta URLs oficiais de incorporação sem aceitar caminhos arbitrários', () => {
    const yt = new URL(buildYouTubeEmbedUrl('dQw4w9WgXcQ', 'https://usuario.github.io'));
    expect(yt.hostname).toBe('www.youtube-nocookie.com');
    expect(yt.pathname).toBe('/embed/dQw4w9WgXcQ');
    expect(yt.searchParams.get('enablejsapi')).toBe('1');
    expect(yt.searchParams.get('origin')).toBe('https://usuario.github.io');

    const vimeo = new URL(buildVimeoEmbedUrl('76979871', 'abc123def456'));
    expect(vimeo.hostname).toBe('player.vimeo.com');
    expect(vimeo.pathname).toBe('/video/76979871');
    expect(vimeo.searchParams.get('h')).toBe('abc123def456');
    expect(vimeo.searchParams.get('dnt')).toBe('1');
  });

  it('identifica provedores que podem ser sincronizados', () => {
    expect(isEmbeddableProvider('youtube')).toBe(true);
    expect(isEmbeddableProvider('vimeo')).toBe(true);
    expect(isEmbeddableProvider('direct')).toBe(true);
    expect(isEmbeddableProvider('external')).toBe(false);
  });
});
