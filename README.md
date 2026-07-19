# EVE Industry Manager

Site statique (deployable sur GitHub Pages) pour suivre une file de production
de blueprints en corpo : reservation de job, materiaux possedes/manquants
(synchronises depuis ESI), et produits finis. Reserve aux membres de la
corporation configuree.

## Comment ça marche, en bref

- **Login membre** : EVE SSO (OAuth PKCE, sans secret cote client). N'importe
  qui peut se connecter, mais l'app ne debloque l'interface que si le
  personnage appartient a la corporation configuree (verifie via l'endpoint
  public ESI `/characters/{id}/`, aucun scope requis).
- **Materiaux possedes** : un personnage "sync" (Comptable ou Directeur, une
  seule fois) autorise un workflow GitHub Actions planifie a lire les assets
  et jobs industriels de la corpo via ESI, et a committer les resultats dans
  `data/materials.json` / `data/jobs.json`. Le site les lit en statique — pas
  besoin que chaque membre partage ses droits ESI.
- **Reservations de BP** (ecrit par les membres) : stockees dans une table
  Supabase (gratuit), lue et ecrite en direct par le site.
- **Catalogue de blueprints** (`data/blueprints.json`) : maintenu a la main —
  ESI ne donne pas facilement la liste des materiaux necessaires pour un job
  qui n'a pas encore ete lance, donc c'est toi qui renseignes chaque job et
  ses besoins.

## Mise en place

### 1. Application EVE SSO

Sur https://developers.eveonline.com, cree (ou reutilise) une application en
mode **PKCE** (pas "Server side" — pas de client secret). Callback URL a
renseigner :

```
https://<ton-pseudo-github>.github.io/<nom-du-repo>/callback.html
```

### 2. `js/config.js`

Remplis `CLIENT_ID`, `REDIRECT_URI` (identique au callback ci-dessus),
`CORP_ID`, `SUPABASE_URL` et `SUPABASE_ANON_KEY` (etape suivante).

### 3. Supabase

Cree un projet gratuit sur https://supabase.com, puis dans l'editeur SQL
execute le contenu de `sql/schema.sql`. Recupere l'URL du projet et la cle
`anon` (Project Settings → API) pour `config.js`.

Note sur la securite : le controle d'acces en ecriture est fait cote
interface, pas par une policy serveur stricte — voir le commentaire dans
`sql/schema.sql` pour le detail et la marche a suivre si tu veux blinder ça
plus tard.

### 4. Catalogue de blueprints

Edite `data/blueprints.json` avec tes vrais jobs (nom, `type_id` EVE, temps
de fabrication, materiaux requis). Les fichiers `data/materials.json` et
`data/jobs.json` sont des placeholders, ecrases automatiquement par le
workflow une fois en place.

### 5. Personnage de synchro ESI

Deploie d'abord le site (etape 6), puis ouvre `admin.html` et connecte-toi
avec un personnage ayant les roles corpo necessaires (Comptable pour les
assets, Directeur d'Usine pour les jobs industriels). La page affiche un
refresh token — a coller dans le secret de repo `EVE_REFRESH_TOKEN`
(Settings → Secrets and variables → Actions → New repository secret). Ajoute
aussi le secret `EVE_CLIENT_ID` (meme valeur que dans `config.js`) et la
variable de repo (onglet **Variables**, pas Secrets) `CORP_ID`.

### 6. GitHub Pages

Settings → Pages → Deploy from a branch → `main` / `/ (root)`. Le workflow
`.github/workflows/sync-eve-data.yml` tourne ensuite toutes les 30 minutes
(et est lancable a la main depuis l'onglet Actions).

## Limites connues

- Ecriture Supabase non verifiee cote serveur (voir plus haut).
- `data/blueprints.json` est un catalogue manuel — pas d'auto-decouverte des
  besoins en materiaux d'un job.
- Un seul niveau de droits ESI (le personnage "sync") ; pas de gestion fine
  des roles au sein de la corpo au-dela de "membre ou pas".
# NWsite
