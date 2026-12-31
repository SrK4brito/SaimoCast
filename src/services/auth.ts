import type { SupabaseClient, User } from '@supabase/supabase-js';

let pendingSession: Promise<User> | null = null;

async function resolveUser(supabase: SupabaseClient): Promise<User> {
  const existing = await supabase.auth.getSession();
  if (existing.error && existing.error.message) {
    throw new Error(existing.error.message);
  }

  let user = existing.data.session?.user ?? null;
  let accessToken = existing.data.session?.access_token ?? null;

  if (!user) {
    const created = await supabase.auth.signInAnonymously();
    if (created.error) throw new Error(created.error.message);
    user = created.data.user ?? created.data.session?.user ?? null;
    accessToken = created.data.session?.access_token ?? null;
    if (!user) throw new Error('Não foi possível criar uma sessão anônima.');
  }

  // Entrega o JWT ao Realtime para que os canais privados passem pela RLS.
  await supabase.realtime.setAuth(accessToken);
  return user;
}

/**
 * Garante uma sessão anônima do Supabase (uma única promessa por carregamento).
 * O Supabase mantém a sessão no localStorage, então a mesma pessoa continua
 * ocupando a mesma vaga ao recarregar a página.
 */
export function ensureAnonymousSession(supabase: SupabaseClient): Promise<User> {
  if (!pendingSession) {
    pendingSession = resolveUser(supabase).catch((error) => {
      pendingSession = null;
      throw error;
    });
  }
  return pendingSession;
}

export function resetAnonymousSessionCache(): void {
  pendingSession = null;
}
