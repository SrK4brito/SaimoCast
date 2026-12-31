import type { ReactNode } from 'react';
import { Brand } from './Brand';
import { SiteMenu } from './SiteMenu';

interface SiteHeaderProps {
  subtitle?: string;
  actions?: ReactNode;
}

export function SiteHeader({ subtitle, actions }: SiteHeaderProps) {
  return (
    <header className="site-header">
      <div className="topbar">
        <Brand to="/" subtitle={subtitle} />
        <div className="topbar__actions">
          {actions}
          <SiteMenu />
        </div>
      </div>
    </header>
  );
}
