import { Link } from 'react-router-dom';
import { Play } from 'lucide-react';

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <span className="brand__name">
        Saimo<span className="brand__name-accent">Cast</span>
      </span>
      <nav className="site-footer__links" aria-label="Links do site">
        <Link to="/">Início</Link>
        <Link to="/sobre">Sobre</Link>
        <Link to="/links-compativeis">Links compatíveis</Link>
      </nav>
      <span>
        Site estático para GitHub Pages · <Play size={12} aria-hidden="true" /> feito para assistir junto, até 4 pessoas
      </span>
    </footer>
  );
}
