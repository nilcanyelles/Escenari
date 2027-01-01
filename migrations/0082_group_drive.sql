-- «Documents», el drive del grup: fotos, vídeos curts i documents, en carpetes d'un sol nivell.
-- Només hi ha les fitxes: els fitxers són a Vercel Blob. Va a part de "files" perquè res del
-- que ja hi ha no canvia. Mentre es puja, ready és fals i la mida ja es compta (reserva el lloc).
create table if not exists drive_folders (
  id text primary key,
  band_id text not null references bands(id) on delete cascade,
  name text not null,
  created_by text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists drive_folders_band_idx on drive_folders (band_id);

create table if not exists drive_files (
  id text primary key,
  band_id text not null references bands(id) on delete cascade,
  folder_id text references drive_folders(id) on delete set null,
  kind text not null check (kind in ('foto', 'video', 'document')),
  name text not null,
  mime text not null,
  size bigint not null check (size >= 0),
  seconds real,
  path text not null,
  thumb_path text,
  thumb_size integer not null default 0,
  uploaded_by text not null, -- clerk_user_id
  uploaded_name text not null default '',
  ready boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists drive_files_band_idx on drive_files (band_id, created_at desc);
