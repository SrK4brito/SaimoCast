import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { appEnv } from './env';

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!appEnv.configured) {
    throw new Error(appEnv.configError ?? 'Supabase não configurado.');
  }
  if (!client) {
    client = createClient(appEnv.supabaseUrl, appEnv.supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      realtime: {
        params: { eventsPerSecond: 20 },
      },
    });
  }
  return client;
}

export function isSupabaseConfigured(): boolean {
  return appEnv.configured;
}
