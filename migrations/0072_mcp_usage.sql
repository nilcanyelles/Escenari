-- Connector de ChatGPT / Claude (l'endpoint MCP, src/app/api/mcp): una fila
-- per cada crida d'eina que un assistent connectat fa en nom d'un usuari. És
-- el comptador dels límits de src/lib/mcp/core.ts i el magatzem de les claus
-- d'idempotència.
--   user_id          id de Clerk de l'usuari a qui pertany el token OAuth
--   tool             nom de l'acció, p. ex. 'create_gig'
--   kind             'read' (lectures i previsualitzacions amb confirm=false:
--                    límit per hora) | 'write' (un canvi confirmat: límit diari)
--   ref              el grup o l'esdeveniment que ha tocat, si n'hi ha
--   idempotency_key  clau de l'assistent per a un canvi: la mateixa clau del
--                    mateix usuari torna el resultat desat en comptes de
--                    tornar a escriure
--   result           el resultat d'un canvi tal com es va tornar (NULL mentre
--                    s'executa)
create table if not exists mcp_usage (
  id               bigserial primary key,
  user_id          text not null,
  tool             text not null,
  kind             text not null default 'read',
  ref              text,
  idempotency_key  text,
  result           jsonb,
  created_at       timestamptz not null default now()
);
create index if not exists idx_mcp_usage_user_created on mcp_usage (user_id, created_at);
create unique index if not exists uq_mcp_usage_user_key on mcp_usage (user_id, idempotency_key)
  where idempotency_key is not null;
