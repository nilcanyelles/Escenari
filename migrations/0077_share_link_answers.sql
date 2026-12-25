-- Què ha respost el promotor des de cada enllaç del formulari: una llista de
-- { section, label, at }. El que ja era a la fitxa no hi surt (vegeu share-answers.ts).
alter table share_links add column if not exists answers jsonb not null default '[]'::jsonb;
