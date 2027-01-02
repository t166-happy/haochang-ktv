-- 好唱 KTV Supabase 資料表（專案 chaoxi-invest 共用，免費方案）
-- 在 Supabase Dashboard > SQL Editor 執行一次即可。
create table if not exists public.ktv_rooms (
  code text primary key,
  host_name text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create table if not exists public.ktv_queue (
  id bigint generated always as identity primary key,
  room_code text not null references public.ktv_rooms(code) on delete cascade,
  title text not null,
  artist text,
  youtube_id text,
  requested_by text,
  status text default 'waiting' check (status in ('waiting','playing','done','skipped')),
  sort_order int default 0,
  created_at timestamptz default now()
);
create table if not exists public.ktv_songs (
  id bigint generated always as identity primary key,
  title text not null,
  artist text,
  language text check (language in ('華語','台語','粵語','其他')),
  youtube_id text,
  lrc text,
  created_at timestamptz default now(),
  unique(title, artist)
);
create table if not exists public.ktv_scores (
  id bigint generated always as identity primary key,
  room_code text,
  title text,
  artist text,
  singer text,
  score numeric,
  grade text,
  pitch_score numeric,
  rhythm_score numeric,
  stability_score numeric,
  created_at timestamptz default now()
);
alter table public.ktv_rooms enable row level security;
alter table public.ktv_queue enable row level security;
alter table public.ktv_songs enable row level security;
alter table public.ktv_scores enable row level security;
-- 公開包廂應用：anon 可讀寫佇列/房間/評分，曲庫公開讀、anon 可新增
drop policy if exists ktv_rooms_all on public.ktv_rooms;
create policy ktv_rooms_all on public.ktv_rooms for all to anon using (true) with check (true);
drop policy if exists ktv_queue_all on public.ktv_queue;
create policy ktv_queue_all on public.ktv_queue for all to anon using (true) with check (true);
drop policy if exists ktv_songs_read on public.ktv_songs;
create policy ktv_songs_read on public.ktv_songs for select to anon using (true);
drop policy if exists ktv_songs_insert on public.ktv_songs;
create policy ktv_songs_insert on public.ktv_songs for insert to anon with check (true);
drop policy if exists ktv_scores_all on public.ktv_scores;
create policy ktv_scores_all on public.ktv_scores for all to anon using (true) with check (true);
grant select, insert, update, delete on public.ktv_rooms, public.ktv_queue, public.ktv_scores to anon;
grant select, insert on public.ktv_songs to anon;
grant usage, select on all sequences in schema public to anon;
