import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AboutPage } from './pages/AboutPage';
import { CompatibleLinksPage } from './pages/CompatibleLinksPage';
import { HomePage } from './pages/HomePage';
import { RoomPage } from './pages/RoomPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/**
 * HashRouter: as rotas ficam depois de `#` (ex.: /#/sala/<codigo>), então o
 * GitHub Pages entrega o index.html mesmo em links profundos e recarregamentos,
 * e o código do convite não aparece em logs de requisição HTTP.
 */
export default function App() {
  return (
    <HashRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/sobre" element={<AboutPage />} />
        <Route path="/links-compativeis" element={<CompatibleLinksPage />} />
        <Route path="/sala/:code" element={<RoomPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
