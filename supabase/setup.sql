-- Everything the app needs in Supabase. Run once in the SQL Editor of a new project. Safe to run again.
-- Every rule below says the same thing: a signed-in person reaches only their own rows, and nobody else reaches anything.

create table if not exists public.docs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  app text not null,
  col text not null,
  id text not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, app, col, id)
);

alter table public.docs drop constraint if exists docs_app_check;
alter table public.docs add constraint docs_app_check check (app in ('peloton', 'weight', 'calories', 'recipes', 'range'));

-- A recipe with a row here can be read, without signing in, by anyone who has its token.
create table if not exists public.shares (
  token uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipe_id text not null,
  created_at timestamptz not null default now(),
  unique (user_id, recipe_id)
);

alter table public.docs enable row level security;
alter table public.shares enable row level security;

revoke all on public.docs, public.shares from anon, authenticated;
grant select, insert, update, delete on public.docs, public.shares to authenticated;

drop policy if exists "own docs" on public.docs;
create policy "own docs" on public.docs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own shares" on public.shares;
create policy "own shares" on public.shares for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before update on public.docs for each row execute function public.touch_updated_at();

-- Objects merge key by key, anything else is replaced. A null is kept: the apps use it to mark a deleted entry.
create or replace function public.merge_json(a jsonb, b jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb;
begin
  if jsonb_typeof(a) is distinct from 'object' or jsonb_typeof(b) is distinct from 'object' then return b; end if;
  for k, v in select * from jsonb_each(b) loop
    a := jsonb_set(a, array[k], case when a ? k then public.merge_json(a -> k, v) else v end);
  end loop;
  return a;
end $$;

create or replace function public.merge_doc(p_app text, p_col text, p_id text, p_patch jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare r jsonb;
begin
  update public.docs set data = public.merge_json(data, p_patch)
    where user_id = (select auth.uid()) and app = p_app and col = p_col and id = p_id returning data into r;
  if r is null then raise exception 'not found' using errcode = 'P0002'; end if;
  return r;
end $$;

-- The only thing a visitor without an account can call. It leaves out notes and photos.
create or replace function public.shared_recipe(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', d.data -> 'title', 'source', d.data -> 'source', 'servings', d.data -> 'servings',
    'prep_min', d.data -> 'prep_min', 'cook_min', d.data -> 'cook_min', 'ingredients', d.data -> 'ingredients', 'steps', d.data -> 'steps',
    'kcal', d.data -> 'kcal', 'protein_g', d.data -> 'protein_g', 'carbs_g', d.data -> 'carbs_g', 'fat_g', d.data -> 'fat_g')
  from public.shares s join public.docs d on d.user_id = s.user_id and d.app = 'recipes' and d.col = 'recipes' and d.id = s.recipe_id
  where s.token = p_token
$$;

revoke execute on function public.merge_doc(text, text, text, jsonb), public.merge_json(jsonb, jsonb), public.shared_recipe(uuid), public.touch_updated_at() from public, anon, authenticated;
grant execute on function public.merge_doc(text, text, text, jsonb), public.merge_json(jsonb, jsonb) to authenticated;
grant execute on function public.shared_recipe(uuid) to anon, authenticated;

-- Recipe photos: private, each person in a folder named after their user id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('photos', 'photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false;
drop policy if exists "own photos" on storage.objects;
create policy "own photos" on storage.objects for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
