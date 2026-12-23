-- Més d'un rider per bolo (tècnic, hospitality…). rider_id es manté amb el
-- primer de la llista, per a tot el que encara en llegeix només un.
alter table concerts add column if not exists rider_ids jsonb not null default '[]'::jsonb;
update concerts set rider_ids = jsonb_build_array(rider_id) where rider_id is not null and rider_ids = '[]'::jsonb;
