begin;
create table if not exists public.product_models (
  product_id uuid primary key references public.products(id) on delete cascade,
  object_path text not null unique,
  filename text not null,
  updated_at timestamptz not null default now()
);
alter table public.product_models enable row level security;
revoke all on public.product_models from anon, authenticated;
grant select, insert, update, delete on public.product_models to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('product-models','product-models',false,20971520,array['application/octet-stream'])
on conflict (id) do nothing;
commit;
