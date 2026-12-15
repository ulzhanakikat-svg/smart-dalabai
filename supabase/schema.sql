-- Smart Dalabai: Supabase schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null default 'teacher' check (role in ('super_admin','school_admin','teacher','viewer')),
  school_id uuid references public.schools(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.records (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  category text not null check (category in ('equipment','quality','reports','students','teachers','training')),
  title text not null,
  description text,
  year text,
  quarter text,
  subject text,
  grade text,
  value text,
  created_by uuid references auth.users(id),
  file_path text,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  event text not null check (event in ('login','logout')),
  details text,
  created_at timestamptz not null default now()
);

alter table public.schools enable row level security;
alter table public.profiles enable row level security;
alter table public.records enable row level security;
alter table public.activity_logs enable row level security;

create or replace function public.my_role()
returns text language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() $$;
create or replace function public.my_school()
returns uuid language sql stable security definer set search_path=public
as $$ select school_id from public.profiles where id=auth.uid() $$;

-- Profiles: users can see their own profile; admins see relevant profiles.
create policy "profile read self or admin" on public.profiles for select to authenticated
using (id=auth.uid() or public.my_role()='super_admin' or (public.my_role()='school_admin' and school_id=public.my_school()));
create policy "profile update self" on public.profiles for update to authenticated
using (id=auth.uid()) with check (id=auth.uid());

create policy "schools read allowed" on public.schools for select to authenticated
using (public.my_role()='super_admin' or id=public.my_school());
create policy "super admin manages schools" on public.schools for all to authenticated
using (public.my_role()='super_admin') with check (public.my_role()='super_admin');

create policy "records read own school" on public.records for select to authenticated
using (public.my_role()='super_admin' or school_id=public.my_school());
create policy "records insert own school" on public.records for insert to authenticated
with check ((public.my_role()='super_admin' or school_id=public.my_school()) and public.my_role() in ('super_admin','school_admin','teacher'));
create policy "records update own school admin" on public.records for update to authenticated
using (public.my_role()='super_admin' or (school_id=public.my_school() and public.my_role()='school_admin'))
with check (public.my_role()='super_admin' or (school_id=public.my_school() and public.my_role()='school_admin'));
create policy "records delete own school admin" on public.records for delete to authenticated
using (public.my_role()='super_admin' or (school_id=public.my_school() and public.my_role()='school_admin'));

create policy "logs read admins" on public.activity_logs for select to authenticated
using (public.my_role()='super_admin' or (public.my_role()='school_admin' and exists(select 1 from public.profiles p where p.id=activity_logs.user_id and p.school_id=public.my_school())));
create policy "users write own logs" on public.activity_logs for insert to authenticated
with check (user_id=auth.uid());

-- Private document storage bucket; users can upload/read within their own school through app-managed paths.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('documents','documents',false,10485760,array['application/pdf','image/jpeg','image/png','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

create policy "document upload authenticated" on storage.objects for insert to authenticated
with check (bucket_id='documents' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "document read authenticated" on storage.objects for select to authenticated
using (bucket_id='documents' and (storage.foldername(name))[1]=auth.uid()::text);
