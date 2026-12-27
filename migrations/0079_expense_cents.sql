-- Les despeses i els ingressos, amb cèntims (fins ara, només euros sencers). Els
-- imports que ja hi ha no canvien. «double precision» i no «numeric»: així
-- continuen arribant com a números, també al codi que ja hi ha publicat.
alter table transactions alter column amount type double precision;
-- Qui ha apuntat la despesa (el seu compte), perquè se la pugui treure si s'ha equivocat.
alter table transactions add column if not exists created_by text not null default '';
