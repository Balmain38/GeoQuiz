# GeoQuiz

PWA statique et 100% hors-ligne pour réviser :
- les capitales des pays du monde,
- les numéros et préfectures des départements français,
- leur localisation approximative sur une carte interactive.

Aucun backend, aucune base de données, aucun appel réseau après le premier
chargement : tout est mis en cache par le service worker.

## Déploiement sur ton homelab (Portainer / Traefik)

### Option A — via docker-compose (recommandé)

1. Édite `docker-compose.yml` et remplace `geoquiz.tondomaine.tld` par ton
   sous-domaine réel, et adapte le nom du réseau externe `traefik` s'il
   diffère chez toi.
2. Depuis ce dossier :
   ```bash
   docker compose up -d --build
   ```
3. Dans Portainer, le service apparaît comme une stack classique ; tu peux
   aussi importer directement ce `docker-compose.yml` via
   **Stacks → Add stack → Upload**.

### Option B — build manuel

```bash
docker build -t geoquiz:latest .
docker run -d --name geoquiz --restart unless-stopped \
  --network traefik \
  -l "traefik.enable=true" \
  -l "traefik.http.routers.geoquiz.rule=Host(\`geoquiz.tondomaine.tld\`)" \
  -l "traefik.http.routers.geoquiz.entrypoints=websecure" \
  -l "traefik.http.routers.geoquiz.tls.certresolver=letsencrypt" \
  -l "traefik.http.services.geoquiz.loadbalancer.server.port=80" \
  geoquiz:latest
```

Sans Traefik, expose simplement le port :
```bash
docker run -d -p 8080:80 geoquiz:latest
```

## Installation sur iPhone (PWA)

1. Ouvre `https://geoquiz.tondomaine.tld` dans **Safari** (obligatoire pour
   l'installation PWA sur iOS, Chrome ne le permet pas).
2. Bouton **Partager** → **Sur l'écran d'accueil**.
3. L'app s'ouvre ensuite en plein écran, sans barre Safari, et fonctionne
   sans connexion (avion, cave, forêt...) une fois le premier chargement fait.

## Structure du projet

```
geoquiz/
├── index.html
├── manifest.json
├── service-worker.js
├── css/style.css
├── js/app.js
├── data/
│   ├── pays.json           # ~180 pays : nom, capitale, continent, lat/lng
│   └── departements.json   # 101 départements : numéro, nom, préfecture, lat/lng
├── icons/
├── Dockerfile
├── nginx.conf
└── docker-compose.yml
```

## Limite connue : les cartes sont schématiques

Je n'ai pas eu accès à un fond de carte vectoriel précis (contours de côtes
réels) au moment de la génération. La carte du monde est donc une grille
équirectangulaire avec repères de continents, et la carte de France un
contour simplifié de l'Hexagone — les positions des pays/départements sont
en revanche basées sur leurs coordonnées géographiques réelles (calcul de
distance en km via la formule de Haversine pour valider une réponse).

Si tu veux un rendu plus fidèle, tu peux remplacer le fond de `screen-map`
par un vrai SVG (par exemple les cartes vierges de Wikimedia Commons,
licence CC-BY-SA, catégories *"SVG blank maps of France"* / *"BlankMap
World"*) : il suffit de superposer les points cliquables aux mêmes
coordonnées lat/lng dans `js/app.js` (fonction `project()`), en ajustant la
projection à la taille réelle du SVG choisi.

## Mise à jour du contenu

Les données sont dans `data/pays.json` et `data/departements.json` — simple
JSON éditable à la main, aucune régénération nécessaire, un `docker compose
up -d --build` suffit pour republier.
