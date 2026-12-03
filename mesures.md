# Mesures

Mesures du 3 décembre 2026, sur la branche `main`.

## Environnement de test

| Élément | Valeur |
| --- | --- |
| Machine | PC portable, Intel Core i5-1235U (12e génération), 7,7 Go de RAM, Windows 11 Pro |
| Navigateur | Microsoft Edge (Chromium) sans interface, piloté par `tests/navigateur.mjs` |
| Node.js | 22.22.3 (évaluation et tests) |
| Entraînement | Python 3.13.2, scikit-learn 1.8.0, sur le même PC, sans carte graphique |

## Compréhension des questions

Mesurée avec `tests/eval.json`. Ce fichier contient 150 questions (50 par langue), 20 phrases de conversation (salutations, remerciements, au revoir, demandes d'aide) et 20 questions hors sujet. Aucune de ces phrases ne figure dans les données d'entraînement : `training/entrainer.py` le vérifie avant chaque entraînement.

**Top-1** : l'assistant donne la bonne fiche.

| Méthode | fr | en | ar | Total (150) | Conversation | Hors sujet sans fiche | Mauvaise fiche donnée avec assurance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BM25 seul (avant) | 72 % | 74 % | 70 % | 72 % | 0/20 | 13/20 | 31 |
| Classifieur seul, sans seuil | 76 % | 74 % | 78 % | 76 % | 19/20 | 18/20 | — |
| **Classifieur + BM25 (fusion)** | **92 %** | **90 %** | **84 %** | **89 %** | **19/20** | **20/20** | **8** |

Avec la fusion :

- **Top-3** : 99 %. La bonne fiche est dans la réponse ou parmi les 3 premières classes du classifieur.
- **Pas de réponse** (« Je ne suis pas sûr ») pour 9 questions sur 150. Dans ce cas, l'assistant propose toujours 3 questions proches.
- **Interface dans une autre langue que la question** : 85 % des réponses donnent la bonne fiche, dans la langue de la question.

### Évolution pendant la boucle d'amélioration

| Étape | Top-1 | Conversation | Hors sujet | Mauvaises fiches |
| --- | --- | --- | --- | --- |
| Premier modèle (classifieur puis BM25, à la suite) | 74 % | 14/20 | 14/20 | 33 |
| Fusion des scores du classifieur et de BM25 | 81 % | 16/20 | 17/20 | 12 |
| Accord BM25 + fusion, entrées inconnues filtrées | 83 % | 16/20 | 16/20 | 14 |
| Tour 1 : 114 formulations ajoutées | 85 % | 18/20 | 18/20 | 11 |
| Tour 2 : 36 formulations ajoutées | 86 % | 19/20 | 20/20 | 12 |
| Tour 3 : seuil propre à « hors sujet » (0,4) | 88 % | 19/20 | 20/20 | 9 |
| Une seule question variante servie par langue | **89 %** | **19/20** | **20/20** | **8** |

L'objectif était 90 %. La boucle s'est arrêtée à 89 %, au bout des 3 tours prévus.

### Précision par thème (classifieur seul, sans seuil)

| Thème | Précision |
| --- | --- |
| Utilisation de l'assistant (48 questions) | 73 % |
| Données personnelles et sécurité (27) | 70 % |
| Accessibilité (19) | 74 % |
| IA (19) | 74 % |
| Inclusion numérique (15) | 80 % |
| Mauritanie et défi (10) | 90 % |
| Environnement (8) | 88 % |
| Éthique et loi (4) | 100 % |

### Ce que ces chiffres valent

- **Le score est optimiste.** Toutes les données ont été écrites par la même personne (Claude) : l'évaluation, les fiches et les formulations. Les ajouts de la boucle ont été choisis en regardant les erreurs de l'évaluation. Aucune question n'a été recopiée, mais l'évaluation a quand même guidé les ajouts. Les seuils de `search.js` ont aussi été choisis sur cette évaluation.
- **Il faut un test à l'aveugle** : faire poser des questions par d'autres personnes, en arabe surtout.
- **8 mauvaises fiches sont données avec assurance.** Il s'agit surtout de fiches voisines :
  - « IA frugale » confondue avec « centres de données » ou « consommation de données » ;
  - « hors ligne » confondu avec « wifi public » ;
  - « vie privée » confondue avec « stockage local ».

## Taille

Tailles des fichiers de `dist/`, c'est-à-dire ce qui est publié et mis en cache.

| Fichier | Brut | gzip |
| --- | --- | --- |
| model.json (classifieur : 4 000 n-grammes, 25 000 poids) | 78,8 Ko | 43,9 Ko |
| knowledge.json (60 fiches FR/EN/AR + réponses des intentions) | 71,3 Ko | 24,7 Ko |
| search.js | 17,2 Ko | 6,4 Ko |
| app.js | 13,5 Ko | 4,6 Ko |
| icônes PNG 192 et 512 px | 15,1 Ko | 14,1 Ko |
| style.css, index.html, synonymes.json, classifier.js, sw.js, manifest.json, icon.svg | 18,3 Ko | 7,6 Ko |
| **Total** (1 Ko = 1 024 octets) | **214 Ko** | **101 Ko** |

**Ce total dépasse de 7 % la limite de 200 Ko de PLAN.md.** Les solutions possibles coûtent toutes en précision :

| Option | Gain de taille | Top-1 |
| --- | --- | --- |
| 3 500 n-grammes et 20 000 poids | − 14 Ko | 87 % |
| 3 000 n-grammes et 20 000 poids | − 18 Ko | 84 % |

Le volume réellement téléchargé, une seule fois, est d'environ 101 Ko, car le serveur compresse les fichiers. Ensuite, une question ne fait aucune requête réseau.

## Temps et mémoire

Mesures sur les 190 phrases de l'évaluation, avec Node 22.

| Mesure | Valeur |
| --- | --- |
| `repondre()` : médiane | 0,13 ms |
| `repondre()` : 95e centile | 0,35 ms |
| `repondre()` : maximum | 0,65 ms |
| Affiché dans le navigateur (Edge, hors ligne) | 0,1 à 2,3 ms par réponse |
| Chargement : lecture des 3 JSON, index BM25 et décodage du modèle | 33 ms |
| Mémoire ajoutée par l'index et le modèle | 2,6 Mo |
| Entraînement complet (`python training/entrainer.py`) | environ 11 s sur le CPU |

## Hors ligne

Mesuré par `node tests/navigateur.mjs`. Le serveur est arrêté et le réseau est coupé dans le navigateur, puis la page est rechargée.

- La page recharge depuis le cache.
- Le statut affiche « Réseau : coupé ».
- 12 fichiers sont servis par le service worker, avec 0 requête réseau.
- Réponses obtenues hors ligne, interface en français :

| Question | Badge | Réponse |
| --- | --- | --- |
| hello | Hors ligne | « Hello! I'm the Frugal AI assistant. Ask me about this app, frugal AI, accessibility, digital inclusion or online safety. » |
| bonjour | Hors ligne | « Bonjour ! Je suis l'assistant Frugal AI. Posez-moi une question sur cette application, l'IA frugale, l'accessibilité, l'inclusion numérique ou la sécurité en ligne. » |
| السلام عليكم | Hors ligne | « مرحبا! أنا مساعد الذكاء الاصطناعي المقتصد. اسألني عن هذا التطبيق … » |
| merci | Hors ligne | « Avec plaisir ! Avez-vous une autre question ? » |
| quel temps fait-il ? | Hors sujet | « Je ne peux répondre qu'aux questions sur cet assistant, l'IA frugale, l'accessibilité, l'inclusion numérique et la sécurité en ligne. Je n'ai pas d'information fiable sur ce sujet. » |
