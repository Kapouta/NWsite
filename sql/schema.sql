-- A executer une fois dans l'editeur SQL de ton projet Supabase (gratuit).

create table if not exists public.blueprint_reservations (
  id text primary key,                 -- correspond a l'"id" dans data/blueprints.json
  status text not null default 'libre' check (status in ('libre', 'en_cours', 'termine')),
  reserved_by_name text,
  reserved_by_id bigint,
  updated_at timestamptz not null default now()
);

alter table public.blueprint_reservations enable row level security;

-- Lecture publique (les statuts de reservation ne sont pas sensibles)
create policy "lecture publique" on public.blueprint_reservations
  for select using (true);

-- Ecriture publique via la cle anon.
--
-- IMPORTANT (modele de confiance) : le controle "seuls les membres de la
-- corpo peuvent reserver/terminer un job" est applique cote interface
-- (js/app.js n'affiche les boutons que si EveAuth.getSession() est valide),
-- PAS au niveau de cette policy. Quelqu'un qui recupere ta cle anon (elle
-- est publique par design chez Supabase) et qui connait le nom de la table
-- pourrait ecrire directement dedans en contournant l'UI. Pour une petite
-- corpo de confiance c'est generalement un risque acceptable. Si tu veux
-- une verification serveur reelle plus tard, la marche a suivre est une
-- Supabase Edge Function qui valide le token EVE SSO aupres d'ESI avant
-- d'ecrire avec la service_role key (jamais exposee au client).
create policy "ecriture ouverte (voir commentaire)" on public.blueprint_reservations
  for all using (true) with check (true);
