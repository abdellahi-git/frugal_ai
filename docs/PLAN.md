# Frugal AI — Architecture, plan et couleurs

> Nuit de l'Info 2026 · Défi Frugal AI Challenge 2026 (FST, Université de Nouakchott)
> Claude Code : lis ce fichier avec CLAUDE.md avant toute tâche, et respecte-le.

## 1. Le projet en bref

Un assistant intégré à l'application du sujet national, qui répond en **français, anglais et arabe**, **avec ou sans Internet**, et cite toujours ses sources.

- **Équipe :** 1 personne, toute la nuit, avec Claude Code.
- **Sujet national :** voir CLAUDE.md. Le cas d'usage de l'assistant en dépend.
- **Idée clé :** pas de gros modèle. Une recherche locale légère (BM25) répond hors ligne, et une API d'IA enrichit les réponses quand Internet est là.

## 2. Architecture

Tout passe par une seule fonction :

```js
repondre(question, langue) → { texte, source, mode }
// mode = "en-ligne" | "hors-ligne" | "incertain"
```

```
            Question + langue (app.js)
                       │
                       ▼
          Recherche BM25 (search.js)
      dans knowledge.json, sur l'appareil
                       │
                       ▼
   non         ┌───────────────┐
 ◄─────────────│ Score ≥ seuil ?│
 │             └───────────────┘
 │                     │ oui
 │                     ▼
 │             ┌───────────────┐   oui    ┌─────────────────────────┐
 │             │  Internet ?   │─────────►│ server.js → API d'IA    │
 │             └───────────────┘          │ rédige à partir des     │
 │                     │ non              │ fiches trouvées         │
 │                     ▼                  └─────────────────────────┘
 │        ┌──────────────────────────┐ ◄── échec ou   │
 │        │ Meilleure fiche locale   │     plus de 5 s │ réussite
 │        │ mode hors-ligne          │                 │
 │        └──────────────────────────┘                 │
 ▼                     │                               │
« Je ne suis pas sûr » │                               │
 mode incertain        │                               │
 │                     ▼                               │
 └──────────► Réponse + source + badge ◄───────────────┘
              (en ligne · hors ligne · incertain)
```

Déroulement de `repondre()` :

1. BM25 cherche les 3 meilleures fiches de `knowledge.json`, dans la langue choisie.
2. Score trop faible → « Je ne suis pas sûr », mode `incertain`.
3. Internet disponible (`navigator.onLine`) → `POST /api/ask` avec la question et les fiches trouvées, coupé à 5 s par un `AbortController`. L'IA répond **seulement à partir des fiches** et cite leur id. Mode `en-ligne`.
4. Pas d'Internet, erreur ou plus de 5 s → la meilleure fiche locale, mode `hors-ligne`.
5. `sw.js` garde en cache toute l'application et `knowledge.json` ; `/api` ne passe jamais par le cache.

Pour l'arabe, `search.js` retire les diacritiques et ramène آ, إ, أ à ا avant de chercher.

## 3. Fichiers du projet

Le frontend complet doit tenir en environ 120 Ko (limite : 200 Ko).

| Fichier | Rôle | Phase | Taille max |
| --- | --- | --- | --- |
| index.html | Pages de l'application + panneau de l'assistant, langue et sens (RTL) dynamiques | 2 | 8 Ko |
| style.css | Couleurs du projet, mobile d'abord, boutons ≥ 44 px, focus visible | 2 | 8 Ko |
| app.js | Interface, choix FR/EN/AR, badge en ligne / hors ligne, appel de repondre() | 2 | 10 Ko |
| search.js | Découpage des mots FR/EN/AR, index BM25, chercher(question, langue) | 2 | 5 Ko |
| knowledge.json | 30 à 80 fiches sourcées, chacune en fr, en et ar | 2 (fr), 4 (en, ar) | 80 Ko |
| sw.js | Cache de toute l'application ; le réseau seulement pour /api | 3 | 2 Ko |
| manifest.json | Application installable, couleurs du thème | 3 | 1 Ko |
| icon.svg | Icône unique en SVG | 3 | 1 Ko |
| server.js | Node sans dépendance : fichiers + /api/ask, clé API dans .env, aucun log des questions | 4 | 4 Ko |
| mesures.md | Taille, requêtes réseau, temps de réponse en ligne / hors ligne, Lighthouse | 6 | — |
| FICHE-TECHNIQUE.md | Fiche technique pour le jury : 2 pages maximum (voir section 7) | 6 | 2 pages |
| README.md | Installation, démo hors ligne, choix frugaux | 6 | — |
| CLAUDE.md | Règles du projet + section « État du projet », mise à jour à chaque phase | toutes | — |

Format d'une fiche dans `knowledge.json` :

```json
{ "id": "k01", "source": "Titre — URL ou référence",
  "fr": "…", "en": "…", "ar": "…", "mots": ["…"] }
```

## 4. Couleurs et design

Style sobre et épuré, proche des assistants conversationnels actuels : fond neutre, une seule couleur d'accent, discrète. Thème sombre automatique (`prefers-color-scheme: dark`).

| Rôle | Clair | Sombre |
| --- | --- | --- |
| Fond | `#FFFFFF` | `#212121` |
| Barre de saisie, bulles de l'utilisateur, langue choisie | `#F4F4F4` | `#2F2F2F` |
| Survol des boutons à icône | `#ECECEC` | `#3A3A3A` |
| Texte | `#0D0D0D` | `#ECECEC` |
| Texte secondaire (ligne sous les réponses, statut, aide) | `#5D5D5D` | `#B4B4B4` |
| Bordures (pastilles, avatar) | `#E5E5E5` | `#3A3A3A` |
| **Accent** (points d'état, curseur, barre de progression ; jamais du texte) | `#10A37F` | `#10A37F` |
| Focus (contours, bord de la barre de saisie) | `#0D8A6B` (même vert, plus foncé : 3:1 sur `#F4F4F4`) | `#10A37F` |
| Bouton Envoyer (flèche) | `#0D0D0D` (flèche blanche) | `#ECECEC` (flèche `#0D0D0D`) |
| Envoyer désactivé | `#D7D7D7` | `#4A4A4A` |
| Micro pendant l'écoute | `#DC2626` (icône blanche) | `#DC2626` |
| Point « Local » (réponse calculée sur l'appareil) | `#5D5D5D` | `#B4B4B4` |
| Point « En ligne » (Gemini) / statut « Gemini prêt » | `#10A37F` | `#10A37F` |
| Point « IA locale » (Ollama) | `#7C3AED` | `#A78BFA` |
| Point « pas sûr » / statut « Gemini indisponible » | `#D97706` | `#F59E0B` |
| Point « hors sujet » / statut « chargement » | `#8E8E8E` | `#8E8E8E` |

Les variables CSS sont dans style.css (`--fond`, `--surface`, `--survol`, `--texte`, `--texte-2`, `--bord`, `--accent`, `--focus`, `--bouton`, `--bouton-texte`, `--inactif`, `--ecoute`, `--mode-*`).

Contrastes (WCAG 2.1) :

| Couple | Clair | Sombre |
| --- | --- | --- |
| Texte / fond | 19,4:1 | 13,6:1 |
| Texte / barre de saisie et bulles | 17,7:1 | 11,3:1 |
| Texte secondaire / fond | 6,6:1 | 7,8:1 |
| Texte secondaire / barre de saisie | 6,0:1 | 6,5:1 |
| Flèche du bouton Envoyer | 19,4:1 | 16,5:1 |
| Icône blanche du micro en écoute | 4,8:1 | 4,8:1 |
| Focus / fond (3:1 demandé) | 4,3:1 | 5,0:1 |
| Focus / barre de saisie (3:1 demandé) | 3,9:1 | 4,2:1 |
| Points d'état / fond (3:1 demandé, et toujours suivis d'un texte) | 3,2 à 5,7:1 | 4,9 à 7,5:1 |

Le vert `#10A37F` ne fait que 2,9:1 sur `#F4F4F4` : en clair, le focus utilise donc `#0D8A6B`.

Mise en page :

- Conversation centrée, 768 px de large au plus.
- Utilisateur : bulle arrondie `#F4F4F4`, à droite (à gauche en arabe). Assistant : sans bulle, petit avatar rond à côté.
- Sous chaque réponse, une ligne discrète en gris : 🔊 (icône), source, temps de réponse, mémoire, point coloré + mode (Local / En ligne / IA locale). Au survol : moteur, temps, mémoire, données envoyées.
- Suggestions : pastilles arrondies à bordure fine.
- En-tête minimal, collé en haut : nom à gauche ; à droite, point d'état + texte (« En ligne · Gemini prêt », « En ligne · Gemini indisponible », « Hors ligne »), puis le bouton ⚙️ (40 px). Le menu ⚙️ contient Langue, Thème (Clair / Sombre / Auto) et l'interrupteur « Utiliser l'IA en ligne ». Il s'ouvre et se ferme au clavier (Échap), avec aria-expanded.
- Barre de saisie collée en bas, arrondie (26 px), qui grandit avec le texte (12 rem au plus). Entrée envoie, Maj+Entrée va à la ligne. Deux boutons ronds à icône SVG seule : micro (rouge et pulsation pendant l'écoute) et Envoyer (inactif quand le champ est vide).

Règles de design :

- Police système (`system-ui`), sans police externe, pour fonctionner hors ligne.
- Mobile d'abord (360 px) ; zones cliquables d'au moins 40 px ; contraste WCAG AA.
- Boutons à icône seule : `aria-label` et `title` dans les 3 langues, focus visible.
- Arabe : `dir="rtl"` sur la page, propriétés CSS logiques (`inline-start`…).
- Animations coupées sous `prefers-reduced-motion`.
- Thème : « Auto » (celui de l'appareil) par défaut ; « Clair » ou « Sombre » dans ⚙️ le force (`data-theme` sur `<html>`, gardé dans localStorage, appliqué par theme.js avant l'affichage).
- Langue : celle du navigateur au premier lancement, puis celle des questions ; un choix fait dans ⚙️ reste prioritaire et est gardé.
- Images et icônes en SVG uniquement.

## 5. Plan de la nuit (seul)

Une version qui marche hors ligne est en ligne avant 0 h 30 ; le reste de la nuit ajoute les bonus et prépare le rendu avant 7 h.

### Phase 1 — Sujet et cas d'usage (19 h 15 → 20 h)

- [ ] Coller le sujet national dans CLAUDE.md
- [ ] Choisir le cas d'usage de l'assistant (Fable ou Opus, mode plan)
- [ ] Écrire 3 questions qu'un vrai utilisateur poserait

### Phase 2 — Application et assistant hors ligne (20 h → 23 h)

- [ ] Pages principales de l'application du sujet national
- [ ] knowledge.json : 30 fiches en français avec leurs sources
- [ ] search.js : recherche BM25 et page de test pour fixer le seuil
- [ ] Fenêtre de chat branchée sur repondre(), source sous chaque réponse
- [ ] Réponse « Je ne suis pas sûr » sous le seuil

### Phase 3 — PWA et premier déploiement (23 h → 0 h 30)

- [ ] sw.js et manifest.json
- [ ] Test en mode avion : l'assistant répond
- [ ] Déploiement sur Vercel ou Netlify

Pause de 30 minutes (0 h 30 → 1 h).

### Phase 4 — Mode en ligne et langues (1 h → 3 h)

- [ ] server.js : mode en ligne avec l'API d'IA, bascule automatique après 5 s ou sans réseau
- [ ] Traductions en et ar des fiches, interface FR/EN/AR, arabe de droite à gauche

### Phase 5 — Accessibilité et mobile (3 h → 4 h 30)

- [ ] Clavier, contrastes, labels ARIA
- [ ] Lecture vocale des réponses
- [ ] Version mobile et test sur un vieux téléphone

### Phase 6 — Preuves pour le jury (4 h 30 → 6 h)

- [ ] mesures.md : taille, temps de réponse, mémoire, requêtes avec et sans Internet
- [ ] README.md (voir section 7)
- [ ] FICHE-TECHNIQUE.md, 2 pages maximum (voir section 7)
- [ ] Vidéo de démo de 3 minutes maximum (voir section 7)

### Phase 7 — Rendu (6 h → 7 h)

- [ ] Derniers tests et corrections
- [ ] Dépôt GitHub public (ou accès donné au jury)
- [ ] Rendu sur la plateforme officielle de la Nuit de l'Info avant la clôture : lien du dépôt, vidéo, fiche technique, lien de démo en ligne

**En retard ?** Coupe dans cet ordre : la lecture vocale, puis l'anglais (garder FR + AR), puis le mode en ligne. Le hors-ligne, les sources et la démo en mode avion ne se coupent jamais.

**Règles :** un commit après chaque étape qui marche ; à la fin de chaque phase, mettre à jour « État du projet » dans CLAUDE.md (Claude Code oublie entre les sessions) ; bloqué plus de 30 minutes → version plus simple ou étape suivante ; une version qui marche reste toujours en ligne.

## 6. Ce qui rapporte les points

Le jury note sur 100 ; les trois premiers critères pèsent 65 points, et les phases 2 et 3 les couvrent déjà.

| Critère du jury | Points | Ce qui le remplit |
| --- | --- | --- |
| Fonctionnalité et intégration au sujet national | 25 | Un cas d'usage concret, tiré du sujet, avec des fiches justes |
| Frugalité et efficacité des ressources | 20 | BM25 sans modèle, JavaScript simple, frontend < 200 Ko, mesures chiffrées |
| Robustesse et hors-ligne | 20 | PWA complète, bascule automatique, démo en mode avion |
| Accessibilité, ergonomie, inclusion | 15 | FR/EN/AR, RTL, clavier, contrastes, lecture vocale |
| Innovation et impact sociétal | 10 | Bascule en ligne / hors ligne, quelques phrases en hassaniya si possible |
| Documentation et reproductibilité | 10 | README, mesures.md, instructions de test |

**Démo attendue :** un scénario concret, une fois avec Internet puis en mode avion, avec la machine de test, le temps de réponse, la mémoire et la taille de l'application.

## 7. Rendu obligatoire (« Mode de restitution » du défi)

À déposer sur la plateforme officielle de la Nuit de l'Info avant la clôture des rendus.

**1. Dépôt GitHub ou GitLab accessible au jury**, avec :

- [ ] le code source ;
- [ ] un README qui présente le projet ;
- [ ] les instructions d'installation et d'exécution ;
- [ ] les dépendances nécessaires (ici : aucune, ou Node pour server.js) ;
- [ ] les instructions pour tester le fonctionnement hors connexion.

**2. Vidéo de démonstration, 3 minutes maximum**, qui montre :

- [ ] le problème traité ;
- [ ] la solution proposée ;
- [ ] son intégration à l'application du sujet national ;
- [ ] le fonctionnement connecté, puis hors connexion (mode avion).

Découpage conseillé : problème 0:00–0:30 · solution 0:30–1:00 · démo connectée 1:00–1:45 · démo en mode avion 1:45–2:40 · mesures 2:40–3:00.

**3. Fiche technique, 2 pages maximum (FICHE-TECHNIQUE.md, ou PDF)**, avec :

- [ ] l'architecture de la solution (schéma de la section 2) ;
- [ ] les technologies et modèles utilisés ;
- [ ] la justification de l'approche frugale ;
- [ ] les résultats des tests et mesures (reprendre mesures.md) ;
- [ ] les limites et pistes d'amélioration.

**4. Optionnel :** un lien vers la démo en ligne (Vercel ou Netlify).
