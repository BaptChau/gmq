# Suivi GMQ — Broutards

Application de suivi d'engraissement de broutards avec calcul automatique du **GMQ** (Gain Moyen Quotidien).

- **Frontend** : Vue 3 + Vite + Vue Router, pages pré-rendues avec vite-ssg
- **Backend** : Node.js + TypeScript + Express + better-sqlite3 (base SQLite)

## Modèle de données

- **exploitants** : `id`, `email` (unique), `mot_de_passe` (hash bcrypt), `nom`, `statut` (`en_attente`, `actif`, `gele`),
  `jeton_version` (incrémenté pour fermer les sessions), `derniere_connexion`
- **meres** : `id`, `exploitant_id` → exploitants, `numero` (unique par exploitant), `nom`
- **broutards** : clé primaire `(exploitant_id, numero)`, `mere_id` → meres, `debut_engraissement`, `rendement` (%) optionnel,
  `sortie_date` / `sortie_motif` (`abattoir`, `vendu`, `mort`) / `sortie_cause` (NULL tant que l'animal est en cours)
- **pesees** : `id`, `(exploitant_id, broutard_numero)` → broutards, `date`, `poids` (kg), `type` (`vif` ou `carcasse`)
- Back-office : **admins** (TOTP), **admin_journal** (actions des admins, gardé 1 an), **abonnements** (par exploitant),
  **formules**, **reglages** (état global des abonnements, dernière sauvegarde), **reinitialisations_mdp** (liens hachés)
- Logs techniques : base séparée **logs.db** (`LOGS_DB_PATH`), table `logs` (info 30 j, alerte/erreur 90 j)

### Comptes exploitants
Chaque agriculteur crée son compte (email + mot de passe) et ne voit que ses propres animaux.
Un broutard est identifié par **son numéro et l'exploitant** : deux exploitants peuvent donc avoir
un animal portant le même numéro. L'authentification se fait par jeton JWT (`Authorization: Bearer …`).

Un nouveau compte est **en attente** jusqu'à sa validation dans le back-office (`VALIDATION_INSCRIPTIONS=false`
pour les activer d'emblée) ; les comptes existants sont migrés en `actif`. Mot de passe oublié : un lien valable 1 h,
à usage unique, est envoyé par email (`/nouveau-mot-de-passe?jeton=…`).

Lors de la mise à jour d'une base existante, les données déjà présentes sont rattachées au compte
qui s'inscrit avec l'email `ANCIENNES_DONNEES_EMAIL` (ou, à défaut, au premier compte inscrit).

### Poids de carcasse et rendement
La dernière pesée peut être un **poids de carcasse** (sortie d'abattoir), de nature différente d'un poids vif.
Il est converti en **poids vif estimé** avant tout calcul :

> `poids_vif = poids_carcasse / (rendement / 100)`

Le **rendement carcasse** (%) est un défaut global (`RENDEMENT_DEFAULT`, 58 % par défaut), surchargé au
besoin par un rendement propre à chaque broutard (sélecteur 55 / 58 / 60 %).

Le **GMQ** n'est pas stocké : il est calculé à la volée à partir des pesées (carcasse convertie en poids vif) :
`(dernier poids vif − premier poids vif) / nombre de jours`, exprimé en **g/jour** (null si < 2 pesées).

### Sortie de l'élevage (archivage)
Un broutard parti à l'abattoir, vendu sur pied ou mort est **archivé** : il quitte la liste « En cours »
pour l'onglet « Sortis », sans rien perdre de ses pesées.
- Après la saisie d'un poids de carcasse, l'application propose d'archiver l'animal (motif abattoir,
  date de la pesée). L'archivage reste possible à la main depuis la fiche, avec le motif et la date.
- Le poids saisi à l'archivage (carcasse, ou poids à la vente) est enregistré comme dernière pesée.
- Une fiche archivée est en lecture seule, sauf pour ajouter le poids de carcasse d'une sortie
  d'abattoir s'il manque. Elle peut être remise dans les broutards en cours, ou supprimée définitivement.
- Le **bilan des sortis** (par année et par mère) donne le GMQ moyen, sans les animaux morts,
  et la carcasse moyenne des sorties d'abattoir.

## Site public et espace exploitant (un seul domaine)

Un seul domaine sert les deux versions du site :

| Adresse | Contenu | Accès |
| --- | --- | --- |
| `/` | accueil | public (un exploitant connecté est renvoyé vers `/mes-broutards`) |
| `/fonctionnement` | guide pas à pas | public |
| `/gmq` | le GMQ expliqué avec un exemple | public |
| `/mentions-legales`, `/confidentialite` | informations légales et RGPD (à mettre à jour si le statut de l'éditeur, l'hébergement ou les données collectées changent, par exemple avec les abonnements payants) | public |
| `/connexion`, `/inscription` | formulaire de connexion / de création de compte | public (connecté : renvoyé vers `/mes-broutards`) |
| `/mes-broutards` | l'application (broutards, pesées, sortis, bilan) | connecté, sinon renvoyé vers `/connexion` |

`/?inscription` (anciens liens) redirige vers `/inscription`. Après connexion ou inscription, l'exploitant arrive
sur `/mes-broutards` ; la déconnexion ramène à `/`, une session expirée à `/connexion`. Dans l'en-tête du site,
« Se connecter » / « Créer un compte » deviennent « Mon espace » quand on est connecté.

**Code** (`frontend/src`) : Vue Router + [vite-ssg](https://github.com/antfu-collective/vite-ssg).
- `main.js` : point d'entrée unique ; `router/routes.js` : table des routes ; `router/gardes.js` : redirections de session ;
- `pages/` : pages publiques ; `layouts/` : mise en page du site (en-tête, pied de page) ; `views/MesBroutards.vue` :
  l'application ; `components/` : composants de l'application et formulaire de connexion ;
- `styles/tokens.css` (couleurs, typographie, boutons communs), `styles/site.css` (site, limité à `.site`) et
  `styles/appli.css` (application, limité à `.appli`) ;
- `admin/` : le back-office, application Vue à part (entrée `admin.html`, routeur en `#/…`, client `admin/api.js`,
  jamais pré-rendu ni indexé) ; `erreurs.js` : erreurs d'API avec leur code d'incident (bandeau `BandeauErreur.vue`) ;
  `rapportErreurs.js` : remontée des erreurs du navigateur vers `/api/logs/client` (5 par session au plus) ;
- `pages/Tarifs.vue` : formules lues sur `/api/public/tarifs` après l'hydratation (liens « Tarifs » et
  « Conditions de vente » affichés seulement une fois les abonnements programmés) ; les textes que l'API ne fournit
  pas (description et lignes de chaque formule, note sous les prix, réponse « paiement » de la FAQ) se modifient
  dans `pages/tarifs.config.js`. `/conditions-de-vente` est à rédiger avant l'activation (page non indexée).

**Référencement** : au build, chaque route est pré-rendue en HTML complet (`dist/index.html`, `dist/gmq.html`…) avec
son `<title>` et sa meta description (`useHead` dans chaque page), puis l'application Vue reprend la page dans le
navigateur. `/mes-broutards` est pré-rendue en simple « Chargement… » : l'application ne s'affiche qu'une fois la
session vérifiée dans le navigateur. Le pré-rendu tourne sous Node : pas d'accès à `window` ou `localStorage`
en dehors de `onMounted` ou d'une garde testant `typeof window`.

nginx (`frontend/nginx.conf`) sert ces fichiers sous des adresses propres (`/gmq` → `gmq.html`, `/gmq.html` redirige
vers `/gmq`), répond `404` avec `404.html` pour une adresse inconnue, et génère `robots.txt` (tout autorisé sauf
`/mes-broutards` et `/api/`) et `sitemap.xml` à partir du domaine demandé (rien à configurer). `/mes-broutards`
porte en plus l'en-tête `X-Robots-Tag: noindex`.

**Mise en ligne** :
1. Caddy : remplacer les blocs GMQ du Caddyfile de `~/proxy` par ceux de `deploy/Caddyfile.exemple` (le domaine,
   et `landing.mon-domaine.fr` redirigé en 301 vers le domaine pour garder les anciens liens, `backof.mon-domaine.fr`
   pour le back-office, avec une restriction par adresse IP à décommenter si besoin), puis recharger Caddy.
2. Reconstruire le frontend : `docker compose up -d --build`.
3. Vérifier depuis l'extérieur : `curl -I https://mon-domaine.fr/gmq` doit répondre `200`, et
   `curl -I https://landing.mon-domaine.fr/gmq` une redirection `301` vers `https://mon-domaine.fr/gmq`.
4. Dans Google Search Console, déclarer `https://mon-domaine.fr` et y soumettre `https://mon-domaine.fr/sitemap.xml`
   (l'ancienne propriété `landing.` peut signaler le changement d'adresse).

## Démarrage

### 1. Backend
Le backend est écrit en **TypeScript** (`src/*.ts`, compilé dans `dist/`).
```bash
cd backend
npm install
npm run seed:dev # (optionnel) données de démonstration — compte demo@gmq.fr / demo123
npm run dev      # http://localhost:3000 (tsx, rechargement automatique)
```

Autres scripts :
| Script | Rôle |
|---|---|
| `npm run typecheck` | Vérifie les types (`tsc --noEmit`) |
| `npm run build` | Compile `src/` vers `dist/` |
| `npm start` | Lance la version compilée (`node dist/server.js`) |
| `npm run seed` | Données de démonstration avec la version compilée (après `build`) |
| `npm run admin -- <identifiant> [nom]` | Crée un admin du back-office (ou réinitialise son accès) et affiche son code d'activation |
| `npm run sauvegarde` | Sauvegarde la base dans `BACKUP_DIR` (14 gardées) |

En production (hors Docker) : `npm ci && npm run build && npm start`, avec `JWT_SECRET` (et `DB_PATH`, `PORT`…) définis.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev      # http://localhost:5173 (site public et application, sans pré-rendu)
npm run build    # vite-ssg : pré-rend chaque route dans dist/
npm run preview  # sert dist/ sur http://localhost:4173, comme nginx en production
```

Back-office en développement : http://localhost:5173/admin.html (en production : `backof.<domaine>`, même image
frontend ; nginx sert `admin.html` pour tout nom d'hôte commençant par `backof.` et répond 404 à `/admin.html` sur
le domaine principal).

`npm run dev` et `npm run preview` proxifient `/api` vers le backend, par défaut `http://localhost:3000`.
Pour viser un autre backend : `API_PROXY_TARGET=http://localhost:3102 npm run dev`.

## Back-office (`backof.<domaine>`)

Application d'administration (validation des inscriptions, fiche support d'un exploitant, logs, journal des actions,
abonnements), servie sur le sous-domaine `backof.` ; son API est sous `/api/admin` et n'accepte que des jetons admin.

**Créer un admin** (pas de mot de passe : identifiant + code à 6 chiffres d'une application d'authentification) :
```bash
cd backend && npm run admin -- baptiste "Baptiste"          # hors Docker (après build)
docker compose exec backend node dist/admin-cli.js baptiste "Baptiste"   # en Docker
# → Code d'activation : ABCD-EFGH-JKLM-NPQR   (valable 24 h, usage unique)
```
À la première connexion, l'admin saisit son identifiant et ce code, scanne le QR code (Google Authenticator,
2FAS, 1Password…) puis confirme avec un premier code. Relancer la commande sur un admin existant (téléphone perdu)
supprime son ancien TOTP, ferme ses sessions et donne un nouveau code d'activation.

**Codes d'incident** : chaque réponse porte un en-tête `X-Request-Id` (ex. `K7F2-9Q`), repris dans le champ `code`
de toute erreur JSON. Un exploitant peut le communiquer au support, qui le retrouve dans les logs du back-office.
Les logs sont aussi écrits sur la sortie standard en JSON (pino, `docker compose logs backend`).

**Sauvegardes** : `npm run sauvegarde` copie la base (API de sauvegarde SQLite, cohérente à chaud) dans `BACKUP_DIR`,
garde les 14 dernières, affiche la date et la taille de la dernière dans le tableau de bord et appelle `BACKUP_PING_URL`
(ou `BACKUP_PING_URL/fail` en cas d'échec). À planifier chaque nuit, par exemple sur l'hôte :
```cron
30 3 * * * cd /srv/gmq && docker compose exec -T backend node dist/sauvegarde.js
```
Les sauvegardes restent dans le volume `gmq-data` : copiez-les aussi hors du serveur.

**Abonnements** : l'application est gratuite par défaut. Depuis le back-office, on programme une date d'activation,
une durée d'essai et le comportement sans abonnement (`lecture_seule` ou `bloque`) ; rien n'est appliqué tant que
cette date n'est pas atteinte. `GET /api/public/tarifs` expose les formules proposées au site public.

## Déploiement Docker (production)

Chaque service a son `Dockerfile` (multi-stage, exécuté sans privilèges), et `docker-compose.yml` orchestre l'ensemble.

```bash
cp .env.example .env      # puis adaptez les valeurs (voir ci-dessous)
docker compose up -d --build
# Application accessible sur http://localhost:8080
```

Architecture des conteneurs :
- **frontend** (nginx) : sert les pages pré-rendues (site public et application) et proxifie `/api` vers le backend. Seul service exposé publiquement (port `FRONTEND_PORT`, défaut 8080).
- **backend** (Node) : API Express, non exposée directement — accessible uniquement via nginx. La base SQLite est stockée dans un **volume Docker persistant** (`gmq-data`) monté sur `/data`, donc conservée entre les redémarrages.

### Sûreté pour la production
- **Secrets hors image** : toute la configuration passe par des variables d'environnement (`.env`), jamais codée en dur ni committée (`.env` est dans `.gitignore`, seul `.env.example` est versionné).
- **Conteneurs non-root** : le backend tourne sous l'utilisateur `node`, `no-new-privileges` activé sur les deux services.
- **Healthchecks** : le backend expose `/health` ; le frontend attend que le backend soit `healthy` avant de démarrer (`depends_on: condition: service_healthy`).
- **CORS restreignable** : `CORS_ORIGIN` limite les origines autorisées en production.
- **Persistance** : la base vit dans un volume nommé, pas dans l'image (rien n'est perdu au rebuild).
- **Redémarrage automatique** : `restart: unless-stopped`.

> En production, placez un reverse-proxy TLS (Traefik, Caddy, nginx) devant le service frontend pour le HTTPS, et renseignez `CORS_ORIGIN` avec l'URL publique.

### Variables d'environnement (`.env`)
| Variable | Rôle | Défaut |
|---|---|---|
| `FRONTEND_PORT` | Port public du frontend | `8080` |
| `CORS_ORIGIN` | Origines autorisées (CORS), séparées par des virgules | vide (tout autorisé) |
| `JWT_SECRET` | Secret de signature des sessions — **obligatoire** | — |
| `JWT_EXPIRES_IN` | Durée d'une session | `7d` |
| `ANCIENNES_DONNEES_EMAIL` | Compte qui récupère les données antérieures aux comptes | vide (premier inscrit) |
| `VALIDATION_INSCRIPTIONS` | `false` : nouveaux comptes actifs sans validation d'un admin | `true` |
| `ADMIN_JWT_EXPIRES_IN` | Durée d'une session admin | `8h` |
| `TRUST_PROXY` | Proxys de confiance pour l'IP client (`X-Forwarded-For`, syntaxe Express) | `loopback, linklocal, uniquelocal` |
| `APP_URL` | Adresse publique de l'app (liens des emails) | vide |
| `SMTP_URL` | Serveur d'envoi des emails (`smtp://user:mdp@hote:587`) | vide (pas d'envoi) |
| `MAIL_FROM` | Expéditeur des emails | `GMQ <no-reply@localhost>` |
| `MAIL_OUTBOX_DIR` | Sans SMTP : écrit chaque email en JSON dans ce dossier (tests, dev) | vide |
| `LOGS_DB_PATH` | Base des logs techniques | `logs.db` à côté de la base |
| `LOG_LEVEL` | Niveau des logs sur la sortie standard (pino) | `info` |
| `BACKUP_DIR` | Dossier des sauvegardes | `sauvegardes/` à côté de la base |
| `BACKUP_PING_URL` | URL appelée après une sauvegarde (`/fail` en cas d'échec) | vide |

Sans `SMTP_URL` ni `MAIL_OUTBOX_DIR`, les emails ne partent pas : en développement leur contenu est affiché sur la
sortie standard, en production seuls le destinataire et le sujet sont journalisés (les liens restent secrets).

## API REST

Toutes les routes métier exigent un jeton exploitant (sauf `/api/auth/register`, `/api/auth/login`,
`/api/auth/mot-de-passe-oublie`, `/api/auth/nouveau-mot-de-passe`, `/api/config`, `/api/public/tarifs`,
`/api/logs/client`). Toute erreur est au format `{ "error": "…", "code": "K7F2-9Q" }`.

| Méthode | Route | Description |
|---|---|---|
| POST | `/api/auth/register` | Créer un compte exploitant (`email`, `mot_de_passe`, `nom`) → jeton |
| POST | `/api/auth/login` | Se connecter → jeton |
| GET | `/api/auth/me` | Compte connecté (`statut`, `acces`, `abonnement`) |
| POST | `/api/auth/mot-de-passe-oublie` | Envoie un lien de nouveau mot de passe (`email`) → toujours 204 |
| POST | `/api/auth/nouveau-mot-de-passe` | `jeton`, `mot_de_passe` (8 car. min.) → 204, ferme les sessions |
| GET | `/api/public/tarifs` | Formules proposées et état des abonnements (sans jeton) |
| POST | `/api/logs/client` | Remontée d'une erreur du navigateur (`message`, `trace`, `page`) → 204 |
| GET | `/api/meres` | Liste des mères |
| POST | `/api/meres` | Créer une mère |
| DELETE | `/api/meres/:id` | Supprimer une mère |
| GET | `/api/broutards?statut=` | Liste des broutards (avec GMQ) ; `statut` : `en_cours`, `sortis` ou `tous` (défaut) |
| GET | `/api/broutards/:numero` | Détail d'un broutard + pesées |
| POST | `/api/broutards` | Créer un broutard |
| DELETE | `/api/broutards/:numero` | Supprimer un broutard (+ ses pesées) |
| POST | `/api/broutards/:numero/sortie` | Archiver (`motif`, `date`, `poids` et `cause` facultatifs) → `pesee_ajoutee_id` |
| DELETE | `/api/broutards/:numero/sortie` | Restaurer un broutard archivé |
| POST | `/api/broutards/:numero/pesees` | Ajouter une pesée (refusé sur un archivé, sauf carcasse manquante) |
| DELETE | `/api/pesees/:id` | Supprimer une pesée |

### API du back-office (`/api/admin`, jeton admin)

| Méthode | Route | Description |
|---|---|---|
| POST | `/api/admin/login` | `identifiant`, `code` (TOTP, ou code d'activation à la 1re connexion) → `token` ou `enrolement` |
| POST | `/api/admin/enrolement` | Premier code TOTP (jeton d'enrôlement) → `token` |
| GET | `/api/admin/me` | Admin connecté |
| GET | `/api/admin/tableau-de-bord?periode=` | Santé, chiffres, points à traiter, exploitants (`24h`, `7j`, `30j`) |
| GET | `/api/admin/exploitants?statut=&q=` | Liste et compteurs |
| GET | `/api/admin/exploitants/:id` | Fiche support (+ `/activite`, `/broutards`, `/journal`) |
| POST | `/api/admin/exploitants/:id/{valider,refuser,geler,reactiver}` | Cycle de vie du compte |
| POST | `/api/admin/exploitants/:id/{lien-mot-de-passe,fermer-sessions}` | Assistance |
| GET | `/api/admin/logs?niveau=&type=&periode=&q=&code=&avant=` | Logs techniques (+ `/logs/:id`) |
| GET | `/api/admin/journal?categorie=&exploitant_id=&periode=` | Journal des actions admin (+ `/journal.csv`) |
| GET/PUT/DELETE | `/api/admin/abonnements/reglages` | État global des abonnements |
| GET/PUT | `/api/admin/abonnements/formules` | Formules et prix |
| GET | `/api/admin/abonnements` | Abonnements par exploitant |
| PUT/DELETE | `/api/admin/exploitants/:id/abonnement` | Abonnement d'un exploitant |
