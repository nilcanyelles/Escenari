-- Viatges, rutes i gires. Tres nivells:
--   viatge (trips)  — un trajecte d'un punt a un altre, normalment per a un bolo
--   ruta   (routes) — viatges que enllacen bolos seguits, en menys d'una setmana
--   gira   (tours)  — diverses rutes al llarg d'un període més llarg
-- Tots tres són d'un sol grup.

create table if not exists tours (
  id text primary key,
  workspace_id text not null references workspaces(id),
  band_id text not null references bands(id) on delete cascade,
  name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists tours_band_idx on tours (band_id);

-- Si s'elimina la gira, les seves rutes es queden (soltes).
create table if not exists routes (
  id text primary key,
  workspace_id text not null references workspaces(id),
  band_id text not null references bands(id) on delete cascade,
  tour_id text references tours(id) on delete set null,
  name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists routes_band_idx on routes (band_id);
create index if not exists routes_tour_idx on routes (tour_id);

-- Cada extrem és un esdeveniment (from/to_concert_id) o un lloc qualsevol.
-- from/to_place guarda sempre {name, address, city}: amb esdeveniment, és la
-- còpia de seguretat per si s'elimina (mentre existeix, mana el del concert).
--   transports:  [{id, mode, name, driver, departTime, arriveTime, meeting, notes}]
--   assignments: {nom de la persona: id del transport | 'compte' | 'no'}
create table if not exists trips (
  id text primary key,
  workspace_id text not null references workspaces(id),
  band_id text not null references bands(id) on delete cascade,
  route_id text references routes(id) on delete cascade,
  date date not null,
  from_concert_id text references concerts(id) on delete set null,
  to_concert_id text references concerts(id) on delete set null,
  from_place jsonb not null default '{}'::jsonb,
  to_place jsonb not null default '{}'::jsonb,
  depart_time text not null default '',
  arrive_time text not null default '',
  meeting text not null default '',
  km integer,
  minutes integer,
  -- '' = sense km, 'aprox' = estimació, 'ruta' = servei de rutes, 'manual' = a mà
  km_source text not null default '',
  -- Origen i destí amb què es van calcular els km, per avisar si canvien.
  km_key text not null default '',
  transports jsonb not null default '[]'::jsonb,
  assignments jsonb not null default '{}'::jsonb,
  notes text not null default '',
  -- Els músics només veuen els viatges publicats.
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists trips_band_idx on trips (band_id, date);
create index if not exists trips_route_idx on trips (route_id);
create index if not exists trips_from_idx on trips (from_concert_id);
create index if not exists trips_to_idx on trips (to_concert_id);

drop trigger if exists trips_set_updated_at on trips;
create trigger trips_set_updated_at before update on trips
  for each row execute function set_updated_at();
