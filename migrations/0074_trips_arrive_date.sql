-- Dia d'arribada d'un viatge (buit = el mateix dia de la sortida). El punt de
-- trobada passa a ser només de cada transport: trips.meeting ja no es fa servir.
alter table trips add column if not exists arrive_date date;
