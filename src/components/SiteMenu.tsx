import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Info, ListVideo, Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';

const PANEL_ID = 'site-menu-panel';

export function SiteMenu() {
  const [open, setOpen] = useState(false);
  const { theme, setTheme } = useTheme();
  const location = useLocation();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Fecha o menu ao navegar (inclusive pelo botão voltar/avançar do navegador).
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !rootRef.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => panelRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  return (
    <div className="site-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`site-menu__toggle${open ? ' is-open' : ''}`}
        aria-expanded={open}
        aria-controls={PANEL_ID}
        aria-label={open ? 'Fechar menu' : 'Abrir menu'}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
        <span className="site-menu__toggle-label">Menu</span>
        <ChevronDown className="site-menu__chevron" size={15} aria-hidden="true" />
      </button>

      <div
        ref={panelRef}
        id={PANEL_ID}
        className="site-menu__panel"
        role="group"
        aria-label="Menu do site"
        tabIndex={-1}
        hidden={!open}
      >
        <div className="site-menu__theme">
          <span className="site-menu__theme-label" id="site-menu-theme-label">
            Tema
          </span>
          <div className="theme-switch" role="group" aria-labelledby="site-menu-theme-label">
            <button
              type="button"
              className={`theme-switch__option${theme === 'dark' ? ' is-active' : ''}`}
              aria-pressed={theme === 'dark'}
              onClick={() => setTheme('dark')}
            >
              <Moon size={15} aria-hidden="true" />
              Escuro
            </button>
            <button
              type="button"
              className={`theme-switch__option${theme === 'light' ? ' is-active' : ''}`}
              aria-pressed={theme === 'light'}
              onClick={() => setTheme('light')}
            >
              <Sun size={15} aria-hidden="true" />
              Claro
            </button>
          </div>
        </div>

        <nav className="site-menu__nav" aria-label="Navegação do site">
          <NavLink
            to="/sobre"
            className={({ isActive }) => `site-menu__item${isActive ? ' is-active' : ''}`}
            onClick={() => setOpen(false)}
          >
            <span className="site-menu__item-icon" aria-hidden="true">
              <Info size={18} />
            </span>
            <span className="site-menu__item-text">
              <strong>Sobre</strong>
              <small>O que é o SaimoCast · até 4 pessoas</small>
            </span>
          </NavLink>

          <NavLink
            to="/links-compativeis"
            className={({ isActive }) => `site-menu__item${isActive ? ' is-active' : ''}`}
            onClick={() => setOpen(false)}
          >
            <span className="site-menu__item-icon" aria-hidden="true">
              <ListVideo size={18} />
            </span>
            <span className="site-menu__item-text">
              <strong>Links compatíveis</strong>
              <small>YouTube, Vimeo, mídia direta e mais</small>
            </span>
          </NavLink>
        </nav>
      </div>
    </div>
  );
}
