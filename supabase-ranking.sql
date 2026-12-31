-- Rode no SQL Editor do Supabase (pode rodar quantas vezes quiser, sem erro).
-- Cria ranking global + progresso na nuvem, com segurança RLS.
create table if not exists public.scores (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Jogador',
  time_sec integer not null default 0 check (time_sec >= 0 and time_sec <= 86400),
  kills integer not null default 0 check (kills >= 0 and kills <= 1000000),
  level integer not null default 1 check (level >= 1 and level <= 1000),
  class_id text not null default 'guerreiro',
  created_at timestamptz not null default now()
);

alter table public.scores enable row level security;

-- ranking público (leitura)
drop policy if exists "scores_read_public" on public.scores;
create policy "scores_read_public" on public.scores
  for select using (true);

-- usuário logado só insere o próprio score
drop policy if exists "scores_insert_own" on public.scores;
create policy "scores_insert_own" on public.scores
  for insert with check (auth.uid() = user_id);

-- índice para ranking
create index if not exists scores_time_idx on public.scores (time_sec desc, kills desc);

-- Progresso na nuvem (para jogar em outro celular sem perder nada)
create table if not exists public.saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  save jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.saves enable row level security;

drop policy if exists "saves_select_own" on public.saves;
create policy "saves_select_own" on public.saves
  for select using (auth.uid() = user_id);

drop policy if exists "saves_insert_own" on public.saves;
create policy "saves_insert_own" on public.saves
  for insert with check (auth.uid() = user_id);

drop policy if exists "saves_update_own" on public.saves;
create policy "saves_update_own" on public.saves
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
