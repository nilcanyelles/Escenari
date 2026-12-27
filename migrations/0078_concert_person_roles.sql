-- Què fa cadascú en un bolo concret: les funcions de la crew i, quan no hi ha
-- cap formació triada, els instruments dels músics. { "Nom": ["Backliner"] };
-- qui no hi surt fa tot el del seu perfil, com fins ara.
alter table concerts add column if not exists person_roles jsonb not null default '{}'::jsonb;
