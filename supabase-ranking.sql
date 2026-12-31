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

-- 1) limpa duplicatas antigas: mantém SÓ o melhor recorde de cada jogador
--    (ordem do ranking: mais tempo, depois mais abates, depois mais nível)
delete from public.scores s
using (
  select id, row_number() over (
    partition by user_id
    order by time_sec desc, kills desc, level desc, created_at asc
  ) as rn
  from public.scores
) d
where s.id = d.id and d.rn > 1;

-- 2) um jogador = uma linha só (o recorde dele)
create unique index if not exists scores_user_uidx on public.scores (user_id);

-- ranking público (leitura)
drop policy if exists "scores_read_public" on public.scores;
create policy "scores_read_public" on public.scores
  for select using (true);

-- usuário logado só insere o próprio score
drop policy if exists "scores_insert_own" on public.scores;
create policy "scores_insert_own" on public.scores
  for insert with check (auth.uid() = user_id);

-- usuário logado só atualiza o próprio score (para substituir pelo novo recorde)
drop policy if exists "scores_update_own" on public.scores;
create policy "scores_update_own" on public.scores
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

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
