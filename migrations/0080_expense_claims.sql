-- «He pagat jo»: algú del grup ha avançat diners per a un bolo i ho envia. No
-- compta enlloc fins que un admin ho accepta i tria qui ho paga; aleshores es
-- crea la despesa (transaction_id).
create table if not exists expense_claims (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  concert_id text not null references concerts(id) on delete cascade,
  clerk_user_id text not null,
  member text not null,
  concept text not null,
  amount double precision not null check (amount > 0),
  status text not null default 'pendent' check (status in ('pendent', 'acceptada', 'rebutjada')),
  transaction_id text references transactions(id) on delete set null,
  decided_by text not null default '',
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists expense_claims_concert_idx on expense_claims (concert_id, created_at);
