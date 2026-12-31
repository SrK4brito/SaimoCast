import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Gerencia tela cheia de um elemento DOM.
 *
 * Retorna: { isFullscreen, available, toggle, ref, request, exit }
 * - `ref`: passe para o elemento que deve entrar em tela cheia.
 * - `toggle`: alterna entre tela cheia e normal.
 * - `request` / `exit`: chamadas específicas (úteis para duplo clique etc.).
 * - `available`: true se o navegador suporta a API de tela cheia.
 */
export function useFullscreen(elementRef?: React.RefObject<HTMLElement | null>) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [available, setAvailable] = useState(false);
  const ref = elementRef ?? useRef<HTMLElement>(null);

  useEffect(() => {
    setAvailable(Boolean(document.fullscreenEnabled));
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggle = useCallback(async () => {
    const el = ref.current;
    if (!el || !document.fullscreenEnabled) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.requestFullscreen();
    } catch {
      // bloqueado pelo navegador; o botão continua disponível
    }
  }, [ref]);

  const request = useCallback(async () => {
    const el = ref.current;
    if (!el || !document.fullscreenEnabled) return;
    try {
      await el.requestFullscreen();
    } catch {
      // bloqueado
    }
  }, [ref]);

  const exit = useCallback(async () => {
    if (!document.fullscreenEnabled) return;
    try {
      await document.exitFullscreen();
    } catch {
      // bloqueado
    }
  }, []);

  return { isFullscreen, available, toggle, request, exit, ref };
}
