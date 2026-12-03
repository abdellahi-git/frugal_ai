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

Palette inspirée de la Mauritanie (vert du drapeau, sable, or), avec des contrastes lisibles.

| Rôle | Couleur | Code |
| --- | --- | --- |
| Principale (boutons, en-tête) | Vert profond | `#0B6B3A` |
| Fond | Sable clair | `#FAF6EE` |
| Cartes et bulles de chat | Blanc | `#FFFFFF` |
| Texte | Presque noir | `#1C1917` |
| Texte secondaire | Gris chaud | `#57534E` |
| Accent (décoration seulement, jamais du texte) | Or | `#E0A800` |
| Badge « en ligne » | Vert | `#15803D` |
| Badge « hors ligne » | Orange brûlé | `#B45309` |
| Erreur / « pas sûr » | Rouge | `#B91C1C` |
| Badge « IA locale » (Ollama) | Violet | `#6D28D9` |

Variables CSS à utiliser :

```css
:root {
  --principale: #0B6B3A;
  --fond: #FAF6EE;
  --carte: #FFFFFF;
  --texte: #1C1917;
  --texte-2: #57534E;
  --accent: #E0A800;
  --en-ligne: #15803D;
  --hors-ligne: #B45309;
  --erreur: #B91C1C;
  --ia-locale: #6D28D9;
}
```

Règles de design :

- Police système, sans Google Fonts, pour fonctionner hors ligne.
- Mobile d'abord ; boutons d'au moins 44 px ; contraste WCAG AA.
- Arabe : `dir="rtl"` sur la page quand la langue est AR.
- Navigation complète au clavier, label ARIA sur chaque bouton.
- Images en SVG uniquement.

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
