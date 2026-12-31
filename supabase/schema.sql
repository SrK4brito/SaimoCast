-- ═══════════════════════════════════════════════════════════════════════════
-- SaimoCast — esquema do Supabase (Postgres + RLS + Realtime Authorization)
--
-- Como aplicar:
--   1. Abra o projeto no Supabase Dashboard → SQL Editor → New query.
--   2. Cole TODO este arquivo e clique em Run (ou use `supabase db push`).
--   3. Ative Authentication → Sign In / Providers → Anonymous Sign-Ins.
--
-- Segurança:
--   • O frontend usa apenas a chave pública (anon/publishable). Nunca service_role.
--   • Salas e membros não têm escrita direta: tudo passa por funções RPC
--     "security definer" que validam auth.uid(), limite de 4 pessoas, expiração
--     e encerramento.
--   • Canais Realtime privados são autorizados por RLS em realtime.messages.
--   • O código de convite é numérico, tem 10 dígitos aleatórios e o id da sala é UUID.
--     Códigos legados de 24 hex foram descontinuados e não são mais aceitos.
-- ═══════════════════════════════════════════════════════════════════════════

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ── Código de convite ──────────────────────────────────────────────────────

-- Gera 10 dígitos numéricos a partir de bytes criptográficos. Cada byte só é
-- usado se estiver em 0..249 (múltiplo de 10), evitando viés nos dígitos.
create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_bytes bytea;
  v_code text := '';
  v_byte integer;
  i integer;
begin
  while char_length(v_code) < 10 loop
    v_bytes := extensions.gen_random_bytes(16);
    for i in 0..15 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < 250 then
        v_code := v_code || (v_byte % 10)::text;
        exit when char_length(v_code) = 10;
      end if;
    end loop;
  end loop;
  return v_code;
end;
$$;

revoke all on function public.generate_invite_code() from public, anon, authenticated;

-- ── Tabelas ────────────────────────────────────────────────────────────────

create table if not exists public.rooms (
  id uuid primary key default extensions.gen_random_uuid(),
  invite_code text not null unique
    default public.generate_invite_code()
    check (invite_code ~ '^[0-9]{10}$'),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text check (title is null or char_length(title) <= 80),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '12 hours'),
  closed_at timestamptz
);

-- Atualiza instalações existentes (create table if not exists não altera
-- default nem constraint já criados). Códigos legados de 24 hex foram
-- descontinuados: salas antigas com esse formato são removidas para permitir
-- a restrição definitiva de 10 dígitos.
alter table public.rooms
  alter column invite_code set default public.generate_invite_code();
delete from public.rooms where invite_code ~ '^[0-9a-f]{24}$';
alter table public.rooms drop constraint if exists rooms_invite_code_check;
alter table public.rooms
  add constraint rooms_invite_code_check
  check (invite_code ~ '^[0-9]{10}$');

create table if not exists public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('host', 'guest')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index if not exists room_members_user_id_idx on public.room_members (user_id);
create index if not exists rooms_expires_at_idx on public.rooms (expires_at);

-- Histórico de vídeos sincronizados vistos na sala. Fica no máximo um registro
-- por vídeo (media_key) e é apagado quando a sala é encerrada; se a sala for
-- removida pela limpeza, o ON DELETE CASCADE apaga junto.
create table if not exists public.room_watch_history (
  room_id uuid not null references public.rooms (id) on delete cascade,
  media_key text not null,
  provider text not null check (provider in ('direct', 'youtube', 'vimeo')),
  provider_id text,
  provider_hash text,
  title text not null check (char_length(title) between 1 and 120),
  url text not null check (char_length(url) between 8 and 2048),
  shared_by_name text check (shared_by_name is null or char_length(shared_by_name) between 1 and 32),
  watched_at timestamptz not null default now(),
  watched_by uuid references auth.users (id) on delete set null,
  watched_by_name text not null check (char_length(watched_by_name) between 1 and 32),
  primary key (room_id, media_key)
);

create index if not exists room_watch_history_room_watched_idx
  on public.room_watch_history (room_id, watched_at desc);

-- ── Helpers de autorização ─────────────────────────────────────────────────

-- Só quem é membro de uma sala ativa e não expirada pode acessar.
create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.room_members m
    join public.rooms r on r.id = m.room_id
    where m.room_id = p_room_id
      and m.user_id = auth.uid()
      and r.closed_at is null
      and r.expires_at > now()
  );
$$;

-- O tópico do canal Realtime é o UUID da sala. Retorna false para qualquer
-- outro formato em vez de lançar erro de cast.
create or replace function public.can_access_room_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_room_id uuid;
begin
  if p_topic is null
     or p_topic !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  v_room_id := p_topic::uuid;
  return public.is_room_member(v_room_id);
exception
  when others then
    return false;
end;
$$;

revoke all on function public.is_room_member(uuid) from public, anon;
revoke all on function public.can_access_room_topic(text) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated;
grant execute on function public.can_access_room_topic(text) to authenticated;

-- ── RLS das tabelas ────────────────────────────────────────────────────────

alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_watch_history enable row level security;

revoke all on table public.rooms from anon, authenticated;
revoke all on table public.room_members from anon, authenticated;
revoke all on table public.room_watch_history from anon, authenticated;
grant select on table public.rooms to authenticated;
grant select on table public.room_members to authenticated;

drop policy if exists "rooms_select_members" on public.rooms;
create policy "rooms_select_members"
  on public.rooms
  for select
  to authenticated
  using (public.is_room_member(id));

drop policy if exists "room_members_select_members" on public.room_members;
create policy "room_members_select_members"
  on public.room_members
  for select
  to authenticated
  using (public.is_room_member(room_id));

-- ── RPCs ───────────────────────────────────────────────────────────────────

-- Monta o JSON público de um item do histórico (mesmo formato do frontend).
create or replace function public.watch_history_item_json(h public.room_watch_history)
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'mediaKey', h.media_key,
    'media', jsonb_build_object(
      'provider', h.provider,
      'title', h.title,
      'url', h.url
    )
    || case when h.provider_id is not null then jsonb_build_object('providerId', h.provider_id) else '{}'::jsonb end
    || case when h.provider_hash is not null then jsonb_build_object('providerHash', h.provider_hash) else '{}'::jsonb end
    || case when h.shared_by_name is not null then jsonb_build_object('sharedByName', h.shared_by_name) else '{}'::jsonb end,
    'watchedAt', h.watched_at,
    'watchedByName', h.watched_by_name
  );
$$;

revoke all on function public.watch_history_item_json(public.room_watch_history) from public, anon, authenticated;

-- Cria uma sala com código numérico aleatório de 10 dígitos e adiciona quem criou como host.
create or replace function public.create_room(p_title text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms%rowtype;
  v_code text;
  v_attempt integer := 0;
  v_title text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  v_title := nullif(btrim(coalesce(p_title, '')), '');
  if v_title is not null and char_length(v_title) > 80 then
    raise exception 'INVALID_TITLE';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_code := public.generate_invite_code();
    begin
      insert into public.rooms (invite_code, owner_id, title)
      values (v_code, v_uid, v_title)
      returning * into v_room;
      exit;
    exception
      when unique_violation then
        if v_attempt >= 10 then
          raise;
        end if;
    end;
  end loop;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'host');

  return jsonb_build_object(
    'id', v_room.id,
    'inviteCode', v_room.invite_code,
    'ownerId', v_room.owner_id,
    'title', v_room.title,
    'role', 'host',
    'expiresAt', v_room.expires_at,
    'joinedAt', now()
  );
end;
$$;

-- Entra em uma sala pelo código numérico de 10 dígitos. Máximo de 4 membros,
-- garantido com lock na sala. É idempotente para quem já é membro (recarregar
-- a página não consome vaga).
create or replace function public.join_room(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_room public.rooms%rowtype;
  v_member public.room_members%rowtype;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  v_code := btrim(coalesce(p_code, ''));
  if v_code !~ '^[0-9]{10}$' then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  select * into v_room
  from public.rooms
  where invite_code = v_code
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.closed_at is not null then
    raise exception 'ROOM_CLOSED';
  end if;
  if v_room.expires_at <= now() then
    raise exception 'ROOM_EXPIRED';
  end if;

  select * into v_member
  from public.room_members
  where room_id = v_room.id and user_id = v_uid;

  if not found then
    select count(*) into v_count
    from public.room_members
    where room_id = v_room.id;

    if v_count >= 4 then
      raise exception 'ROOM_FULL';
    end if;

    insert into public.room_members (room_id, user_id, role)
    values (v_room.id, v_uid, 'guest')
    returning * into v_member;
  end if;

  return jsonb_build_object(
    'id', v_room.id,
    'inviteCode', v_room.invite_code,
    'ownerId', v_room.owner_id,
    'title', v_room.title,
    'role', v_member.role,
    'expiresAt', v_room.expires_at,
    'joinedAt', v_member.joined_at
  );
end;
$$;

-- Sai da sala. Se quem sair for o host, a sala é encerrada para todos.
create or replace function public.leave_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select owner_id into v_owner from public.rooms where id = p_room_id;
  if not found then
    return;
  end if;

  if v_owner = v_uid then
    update public.rooms
    set closed_at = coalesce(closed_at, now())
    where id = p_room_id;
    delete from public.room_watch_history where room_id = p_room_id;
    delete from public.room_members where room_id = p_room_id;
  else
    delete from public.room_members where room_id = p_room_id and user_id = v_uid;
  end if;
end;
$$;

-- Encerra a sala (somente o host). Remove todos os membros para revogar o acesso.
create or replace function public.close_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if not exists (
    select 1 from public.rooms where id = p_room_id and owner_id = v_uid
  ) then
    raise exception 'NOT_ROOM_OWNER';
  end if;

  update public.rooms
  set closed_at = coalesce(closed_at, now())
  where id = p_room_id;

  delete from public.room_watch_history where room_id = p_room_id;
  delete from public.room_members where room_id = p_room_id;
end;
$$;

-- Lista o histórico de vídeos sincronizados vistos na sala (mais recentes primeiro).
create or replace function public.list_room_watch_history(p_room_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  select coalesce(
    jsonb_agg(public.watch_history_item_json(h) order by h.watched_at desc),
    '[]'::jsonb
  )
  into v_items
  from public.room_watch_history h
  where h.room_id = p_room_id;

  return v_items;
end;
$$;

-- Registra (ou atualiza) um vídeo sincronizado que começou a ser visto na sala.
create or replace function public.record_room_watch_history(
  p_room_id uuid,
  p_media jsonb,
  p_watched_by_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_provider text;
  v_provider_id text;
  v_provider_hash text;
  v_title text;
  v_url text;
  v_shared_by_name text;
  v_watched_by_name text;
  v_key text;
  v_row public.room_watch_history%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if p_media is null or jsonb_typeof(p_media) <> 'object' then
    raise exception 'INVALID_MEDIA';
  end if;

  v_provider := lower(btrim(coalesce(p_media->>'provider', '')));
  if v_provider not in ('direct', 'youtube', 'vimeo') then
    raise exception 'INVALID_MEDIA';
  end if;

  v_provider_id := nullif(btrim(coalesce(p_media->>'providerId', '')), '');
  if v_provider_id is not null
     and (char_length(v_provider_id) > 80 or v_provider_id !~ '^[A-Za-z0-9_-]+$') then
    raise exception 'INVALID_MEDIA';
  end if;

  v_provider_hash := nullif(btrim(coalesce(p_media->>'providerHash', '')), '');
  if v_provider_hash is not null
     and (char_length(v_provider_hash) > 80 or v_provider_hash !~ '^[A-Za-z0-9]+$') then
    raise exception 'INVALID_MEDIA';
  end if;

  v_title := left(btrim(coalesce(p_media->>'title', '')), 120);
  if v_title = '' then
    v_title := 'Vídeo';
  end if;

  v_url := btrim(coalesce(p_media->>'url', ''));
  if char_length(v_url) < 8
     or char_length(v_url) > 2048
     or v_url !~* '^https?://'
     or v_url ~ '[[:cntrl:][:space:]]' then
    raise exception 'INVALID_MEDIA';
  end if;

  v_shared_by_name := left(nullif(btrim(coalesce(p_media->>'sharedByName', '')), ''), 32);
  v_watched_by_name := left(nullif(btrim(coalesce(p_watched_by_name, '')), ''), 32);
  if v_watched_by_name is null then
    v_watched_by_name := 'Convidado';
  end if;

  v_key := v_provider || '|' || coalesce(v_provider_id, '') || '|' ||
           coalesce(v_provider_hash, '') || '|' || v_url;
  if char_length(v_key) > 4096 then
    raise exception 'INVALID_MEDIA';
  end if;

  insert into public.room_watch_history (
    room_id, media_key, provider, provider_id, provider_hash, title, url,
    shared_by_name, watched_by, watched_by_name, watched_at
  )
  values (
    p_room_id, v_key, v_provider, v_provider_id, v_provider_hash, v_title, v_url,
    v_shared_by_name, v_uid, v_watched_by_name, now()
  )
  on conflict (room_id, media_key) do update
  set provider = excluded.provider,
      provider_id = excluded.provider_id,
      provider_hash = excluded.provider_hash,
      title = excluded.title,
      url = excluded.url,
      shared_by_name = excluded.shared_by_name,
      watched_by = excluded.watched_by,
      watched_by_name = excluded.watched_by_name,
      watched_at = excluded.watched_at
  returning * into v_row;

  return public.watch_history_item_json(v_row);
end;
$$;

revoke all on function public.create_room(text) from public, anon;
revoke all on function public.join_room(text) from public, anon;
revoke all on function public.leave_room(uuid) from public, anon;
revoke all on function public.close_room(uuid) from public, anon;
revoke all on function public.list_room_watch_history(uuid) from public, anon;
revoke all on function public.record_room_watch_history(uuid, jsonb, text) from public, anon;
grant execute on function public.create_room(text) to authenticated;
grant execute on function public.join_room(text) to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.close_room(uuid) to authenticated;
grant execute on function public.list_room_watch_history(uuid) to authenticated;
grant execute on function public.record_room_watch_history(uuid, jsonb, text) to authenticated;

-- ── Realtime Authorization (canais privados) ───────────────────────────────

-- O Supabase já cria realtime.messages com RLS habilitado. O bloco abaixo
-- garante isso em projetos antigos e não falha caso o papel atual não seja
-- dono da tabela (o Supabase permite criar políticas nela mesmo assim).
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'realtime.messages'::regclass) then
    begin
      alter table realtime.messages enable row level security;
    exception
      when insufficient_privilege then
        raise warning 'Não foi possível habilitar RLS em realtime.messages automaticamente. Verifique no painel do Supabase (Database > Policies ou Realtime).';
    end;
  end if;
end;
$$;

-- Recomendado (opcional): em Project Settings > Realtime (Realtime Settings),
-- desative "Allow public access to channels". Assim, somente canais privados
-- autorizados por estas políticas podem ser usados com a chave pública.

drop policy if exists "noite_juntos_room_receive" on realtime.messages;
drop policy if exists "saimocast_room_receive" on realtime.messages;
create policy "saimocast_room_receive"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and public.can_access_room_topic((select realtime.topic()))
  );

drop policy if exists "noite_juntos_room_send" on realtime.messages;
drop policy if exists "saimocast_room_send" on realtime.messages;
create policy "saimocast_room_send"
  on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and public.can_access_room_topic((select realtime.topic()))
  );

-- ── Limpeza opcional de salas antigas ──────────────────────────────────────
-- Pode ser agendada no Cron do Supabase (Database → Cron Jobs), por exemplo
-- uma vez por dia:  select public.cleanup_expired_rooms();

create or replace function public.cleanup_expired_rooms()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deleted integer;
begin
  delete from public.rooms
  where (expires_at < now() - interval '1 day')
     or (closed_at is not null and closed_at < now() - interval '1 day');
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.cleanup_expired_rooms() from public, anon, authenticated;
