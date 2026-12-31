import { describe, expect, it, vi } from 'vitest';
import {
  DISPLAY_CAPTURE_ATTEMPTS,
  acquireDisplayStream,
  shouldRetryDisplayCapture,
} from './displayCapture';

function namedError(name: string, message = name): Error {
  return Object.assign(new Error(message), { name });
}

function fakeStream(label = 'stream'): MediaStream {
  return { id: label } as unknown as MediaStream;
}

describe('shouldRetryDisplayCapture', () => {
  it('repete apenas quando o navegador recusou os ajustes pedidos', () => {
    expect(shouldRetryDisplayCapture(namedError('TypeError'))).toBe(true);
    expect(shouldRetryDisplayCapture(namedError('NotSupportedError'))).toBe(true);
    expect(shouldRetryDisplayCapture(namedError('OverconstrainedError'))).toBe(true);
    expect(shouldRetryDisplayCapture(new TypeError('constraint inválida'))).toBe(true);
  });

  it('não repete quando a pessoa cancelou ou negou a permissão', () => {
    expect(shouldRetryDisplayCapture(namedError('NotAllowedError'))).toBe(false);
    expect(shouldRetryDisplayCapture(namedError('AbortError'))).toBe(false);
    expect(shouldRetryDisplayCapture(namedError('NotFoundError'))).toBe(false);
    expect(shouldRetryDisplayCapture(null)).toBe(false);
    expect(shouldRetryDisplayCapture('erro')).toBe(false);
  });
});

describe('acquireDisplayStream', () => {
  it('usa vídeo com frameRate e áudio quando o navegador aceita', async () => {
    const stream = fakeStream();
    const request = vi.fn().mockResolvedValue(stream);
    const result = await acquireDisplayStream(request);

    expect(result).toEqual({ stream, audioUnavailable: false });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith({
      video: { frameRate: { ideal: 30, max: 60 } },
      audio: true,
    });
  });

  it('cai para vídeo simples com áudio quando o frameRate é recusado', async () => {
    const stream = fakeStream();
    const request = vi
      .fn()
      .mockRejectedValueOnce(namedError('OverconstrainedError'))
      .mockResolvedValueOnce(stream);
    const result = await acquireDisplayStream(request);

    expect(result).toEqual({ stream, audioUnavailable: false });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith({ video: true, audio: true });
  });

  it('cai para somente vídeo quando o navegador não permite áudio da tela (Safari/Firefox)', async () => {
    const stream = fakeStream();
    const request = vi.fn(async (constraints?: DisplayMediaStreamOptions) => {
      if (constraints?.audio) throw namedError('TypeError', 'audio capture is not supported');
      return stream;
    });
    const result = await acquireDisplayStream(request);

    expect(result).toEqual({ stream, audioUnavailable: true });
    expect(request).toHaveBeenCalledTimes(DISPLAY_CAPTURE_ATTEMPTS.length);
    expect(request).toHaveBeenLastCalledWith({ video: true, audio: false });
  });

  it('trata TypeError comum (não só DOMException) como ajuste recusado', async () => {
    const stream = fakeStream();
    const request = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('invalid constraints'))
      .mockResolvedValueOnce(stream);
    const result = await acquireDisplayStream(request);

    expect(result.stream).toBe(stream);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('não insiste quando a pessoa cancela a seleção de tela', async () => {
    const request = vi.fn().mockRejectedValue(namedError('NotAllowedError'));
    await expect(acquireDisplayStream(request)).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('propaga o último erro quando todas as tentativas falham', async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(namedError('TypeError'))
      .mockRejectedValueOnce(namedError('NotSupportedError'))
      .mockRejectedValueOnce(namedError('OverconstrainedError'));
    await expect(acquireDisplayStream(request)).rejects.toMatchObject({ name: 'OverconstrainedError' });
    expect(request).toHaveBeenCalledTimes(DISPLAY_CAPTURE_ATTEMPTS.length);
  });
});
