begin;

create schema if not exists luminous_store;
revoke all on schema luminous_store from public;

create table if not exists luminous_store.product (
  id smallint primary key check (id = 1),
  price_cents integer not null check (price_cents between 1000 and 9999999),
  shipping_cents integer not null default 0 check (shipping_cents between 0 and 9999999),
  stock integer not null default 0 check (stock between 0 and 999999),
  revision integer not null default 0
);

insert into luminous_store.product (id, price_cents) values (1, 59000)
on conflict (id) do nothing;

create table if not exists luminous_store.attempts (
  id uuid primary key,
  reference text not null unique,
  source text not null check (source in ('instagram', 'tiktok', 'enlace', 'web')),
  step text not null default 'envio' check (step in ('envio', 'pago', 'confirmado')),
  status text not null default 'open' check (status in ('open', 'held', 'paid', 'expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  email text,
  phone text,
  shipping jsonb,
  last_error text,
  support_note text,
  price_cents integer,
  shipping_cents integer,
  reserved_at timestamptz,
  stripe_session_id text unique,
  paid_at timestamptz,
  shipped_at timestamptz
);

create index if not exists attempts_recent on luminous_store.attempts (updated_at desc);
create index if not exists attempts_reserved on luminous_store.attempts (status) where status = 'held';
commit;
