import { KeyRound, Server, ShieldAlert } from 'lucide-react';
import { appEnv } from '../lib/env';

export function ConfigNotice() {
  return (
    <section className="panel config-notice" aria-labelledby="config-title">
      <div className="section-heading">
        <span className="section-icon section-icon--warning" aria-hidden="true">
          <Server size={20} />
        </span>
        <div>
          <h2 id="config-title">Falta conectar o Supabase</h2>
          <p>O SaimoCast é um site estático: ele precisa de um projeto Supabase para salas de até 4 pessoas e sinalização.</p>
        </div>
      </div>

      {appEnv.configError && (
        <div className="callout callout--danger" role="alert">
          <ShieldAlert size={19} aria-hidden="true" />
          <p>{appEnv.configError}</p>
        </div>
      )}

      <ol className="steps">
        <li>
          <strong>Crie um projeto no Supabase</strong> e rode o arquivo <code>supabase/schema.sql</code> no SQL
          Editor.
        </li>
        <li>
          <strong>Ative o login anônimo</strong> em Authentication → Providers → Anonymous Sign-Ins.
        </li>
        <li>
          <strong>Configure as variáveis públicas</strong> em <code>.env.local</code> (para desenvolvimento) ou
          nos Secrets/Variables do GitHub Actions (para produção):
          <code className="code-block">VITE_SUPABASE_URL=https://seu-projeto.supabase.co</code>
          <code className="code-block">VITE_SUPABASE_ANON_KEY=sua-chave-publica</code>
        </li>
        <li>
          <strong>Gere um novo build</strong> com <code>npm run build</code> e publique. O GitHub Pages é
          atualizado pelo workflow incluído no repositório.
        </li>
      </ol>

      <p className="hint-line">
        <KeyRound size={16} aria-hidden="true" />
        Use apenas a chave pública (anon/publishable). Nunca coloque a chave <code>service_role</code> no
        frontend. O passo a passo completo está no <code>README.md</code>.
      </p>
    </section>
  );
}
