-- Nou tipus d'esdeveniment: premsa (entrevistes, rodes de premsa, sessions
-- de fotos…), al costat de bolo, assaig, reunió i altre.
alter table concerts drop constraint if exists concerts_kind_check;
alter table concerts add constraint concerts_kind_check
  check (kind in ('bolo', 'assaig', 'reunio', 'altre', 'premsa'));
