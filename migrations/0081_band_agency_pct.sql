-- La comissió de l'agència predeterminada de cada grup: els bolos nous hi surten
-- amb aquest percentatge. Buit: el 20 % de sempre. Els bolos que ja hi ha no canvien.
alter table bands add column if not exists agency_pct real check (agency_pct >= 0 and agency_pct <= 100);
