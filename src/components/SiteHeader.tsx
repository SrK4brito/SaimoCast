import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Brand } from './Brand';
import { SiteMenu } from './SiteMenu';

interface SiteHeaderProps {
  subtitle?: string;
  actions?: ReactNode;
  nav?: boolean;
}

const HOME_SECTIONS: Array<{ id: string; label: string }> = [
  { id: 'sobre', label: 'Sobre' },
  { id: 'como-funciona', label: 'Como funciona' },
  { id: 'modos', label: 'Modos' },
  { id: 'recursos', label: 'Recursos' },
  { id: 'faq', label: 'Perguntas' },
];

export function SiteHeader({ subtitle, actions, nav = false }: SiteHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();

  function goToSection(id: string) {
    if (location.pathname === '/') {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    navigate('/', { state: { scrollTo: id } });
  }

  return (
    <header className="site-header">
      <div className="topbar">
        <Brand to="/" subtitle={subtitle} />
        {nav && (
          <nav className="topnav" aria-label="Navegação principal">
            {HOME_SECTIONS.map((section) => (
              <button key={section.id} type="button" className="topnav__link" onClick={() => goToSection(section.id)}>
                {section.label}
              </button>
            ))}
            <button type="button" className="topnav__link" onClick={() => navigate('/links-compativeis')}>
              Links
            </button>
          </nav>
        )}
        <div className="topbar__actions">
          {actions}
          {nav && (
            <button type="button" className="btn btn--primary btn--sm topbar__cta" onClick={() => goToSection('comecar')}>
              Abrir o app
            </button>
          )}
          <SiteMenu />
        </div>
      </div>
    </header>
  );
}
