-- Imersão e banca final. A API de servidor é a única consumidora.
create table public.imersao_2026 (
  environment text primary key check (environment in ('homolog', 'producao')),
  revision integer not null default 0 check (revision >= 0),
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object')
);

alter table public.imersao_2026 enable row level security;
revoke all on public.imersao_2026 from public, anon, authenticated;
grant select, update on public.imersao_2026 to service_role;

insert into public.imersao_2026 (environment) values ('homolog'), ('producao');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imersao-2026', 'imersao-2026', false, 52428800, array['video/mp4']);
