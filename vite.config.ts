import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { configDefaults } from 'vitest/config';

// `base: './'` gera caminhos relativos para os assets. Assim o mesmo build
// funciona em https://usuario.github.io/ e em https://usuario.github.io/repo/.
// VITE_BASE_PATH permite sobrescrever o base quando necessário.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = env.VITE_BASE_PATH?.trim() || './';

  return {
    base,
    plugins: [react()],
    build: {
      target: 'es2022',
      sourcemap: false,
      // O bundle inicial inclui o cliente Supabase, o player do Vimeo e os ícones.
      // O tamanho (~185 kB gzip) é aceitável para um app de página única.
      chunkSizeWarningLimit: 800,
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
      exclude: [...configDefaults.exclude],
    },
  };
});
