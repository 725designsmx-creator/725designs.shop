begin;
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null,
  condition text not null check(condition in ('New','Used')),
  fitment text not null default '',
  description text not null default '',
  cents integer not null check(cents>=0),
  stock integer not null check(stock>=0),
  photo text,
  status text not null default 'active' check(status in ('active','draft','sold')),
  created_at timestamptz not null default now(),
  check(condition <> 'Used' or stock <= 1)
);
create table if not exists public.requests (
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('purchase','service')),
 name text not null, email text not null, phone text not null default '',
 details text not null, items jsonb not null default '[]'::jsonb,
 total integer not null default 0, status text not null default 'new' check(status in ('new','contacted','completed','cancelled')),
 created_at timestamptz not null default now()
);
alter table public.products enable row level security;
alter table public.requests enable row level security;
revoke all on public.products, public.requests from anon, authenticated;
grant select,insert,update,delete on public.products,public.requests to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('parts','parts',true,4000000,array['image/jpeg','image/png','image/webp'])
 on conflict (id) do nothing;
commit;
