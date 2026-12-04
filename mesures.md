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

Mesurée avec `tests/eval.json`. Ce fichier contient aujourd'hui 153 questions (51 par langue) et 99 autres phrases : 67 phrases de conversation (dont 30 insultes), 20 questions hors sujet et 12 phrases sans rapport. Les premières étapes ci-dessous ont été mesurées sur 150 questions, avec 20 phrases de conversation. Aucune de ces phrases ne figure dans les données d'entraînement : `training/entrainer.py` le vérifie avant chaque entraînement.

**Top-1** : l'assistant donne la bonne fiche.

| Méthode | fr | en | ar | Total (150) | Conversation | Hors sujet sans fiche | Mauvaise fiche donnée avec assurance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BM25 seul (avant) | 72 % | 74 % | 70 % | 72 % | 0/20 | 13/20 | 31 |
| Classifieur seul, sans seuil | 76 % | 74 % | 78 % | 76 % | 19/20 | 18/20 | — |
| Classifieur + BM25 (fusion), avant les nouvelles intentions | 92 % | 90 % | 84 % | 89 % | 19/20 | 20/20 | 8 |
| Fusion + insulte, vie privée, comment vas-tu, inconnu | 88 % | 92 % | 84 % | 88 % | voir plus bas | 20/20 | 9 |
| **Publiée (4 décembre, 153 questions, fiche k12 coupée en k12 + k61)** | **88 %** | **90 %** | **84 %** | **88 %** | **59/67** | **20/20** | **11** |

Avec la fusion :

- **Top-3** : 99 %. La bonne fiche est dans la réponse ou parmi les 3 premières classes du classifieur.
- **Pas de réponse** (« Je ne suis pas sûr ») pour 8 questions sur 153. Dans ce cas, l'assistant propose toujours 3 questions proches.
- **Interface dans une autre langue que la question** : 82 % des réponses donnent la bonne fiche, dans la langue de la question.

### Évolution pendant la boucle d'amélioration

| Étape | Top-1 | Conversation | Hors sujet | Mauvaises fiches |
| --- | --- | --- | --- | --- |
| Premier modèle (classifieur puis BM25, à la suite) | 74 % | 14/20 | 14/20 | 33 |
| Fusion des scores du classifieur et de BM25 | 81 % | 16/20 | 17/20 | 12 |
| Accord BM25 + fusion, entrées inconnues filtrées | 83 % | 16/20 | 16/20 | 14 |
| Tour 1 : 114 formulations ajoutées | 85 % | 18/20 | 18/20 | 11 |
| Tour 2 : 36 formulations ajoutées | 86 % | 19/20 | 20/20 | 12 |
| Tour 3 : seuil propre à « hors sujet » (0,4) | 88 % | 19/20 | 20/20 | 9 |
| Une seule question variante servie par langue | 89 % | 19/20 | 20/20 | 8 |
| 4 nouvelles classes (insulte, vie_privee, comment_vas_tu, inconnu), 25 000 poids | 83 % | — | 20/20 | 14 |
| + seuil inconnu 0,6, insultes « assistant / robot » et rires ajoutés | 86 % | — | 20/20 | 12 |
| + 30 000 poids au lieu de 25 000 (+10 Ko) | 88 % | — | 20/20 | 9 |
| + liste de mots d'insulte (règle) | **88 %** | — | **20/20** | **9** |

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

### Intentions ajoutées (insultes, vie privée, comment vas-tu, phrases sans rapport)

Évaluation sur des phrases absentes de l'entraînement : 30 insultes (10 par langue), 8 questions de vie privée, 9 « comment vas-tu », 12 phrases sans rapport. Les 6 phrases du test demandé (« تبا لك », « t'es nul », « you are stupid », « انت تعرفني », « how are you »…) en font partie : le script d'entraînement refuse de les apprendre.

| Mesure | Résultat |
| --- | --- |
| **Insulte → salutation** (règle absolue) | **0/30** |
| Insulte → réponse calme | 28/30 ; les 2 autres (« t'es une buse », « t'es mauvais ») reçoivent la fiche k01 « qui suis-je » |
| Phrases sans rapport → « Je ne suis pas sûr » | 12/12 |
| Conversation (toutes intentions, 67 phrases) | 59/67 |
| Hors sujet → aucune fiche | 20/20 |

Méthode :

- **Classifieur** : 4 nouvelles classes, entraînées avec 30 à 40 formulations par langue, fautes comprises. Il y a aussi 40 phrases en hassaniya (salutations, comment vas-tu, insultes, vie privée), à faire relire par un locuteur.
- **Règle pour les insultes** : si la phrase contient l'un des quelque 80 mots de la liste (search.js, `MOTS_INSULTES`), la réponse ne peut être ni une salutation, ni « comment vas-tu », ni la fiche k01. Pour une expression comme « va te faire » ou « shut up », l'insulte l'emporte toujours. Pour un simple mot, une vraie fiche est gardée : « l'appli est nulle sans internet ? » reçoit k02.
- **Seuil des insultes** : sans mot de la liste, le classifieur doit être sûr à 0,5 (et non 0,3). Sinon, « salut l'assistant, ça roule ? » était pris pour une insulte.
- **vie_privee** dit la même chose que la fiche k07 et donne sa source. L'évaluation compte l'une pour l'autre.
- **Biais** : comme pour les tours précédents, les ajouts d'insultes avec « assistant / robot » et de rires (« hihi », « haha ») ont été choisis après avoir vu les erreurs de l'évaluation.

## Taille

Tailles des 16 fichiers de `dist/` (sans `voix/`), c'est-à-dire ce qui est publié et mis en cache. Mesure du 4 décembre 2026, après `node scripts/construire.js` ; gzip niveau 9.

| Fichier | Brut | gzip |
| --- | --- | --- |
| model.json (classifieur : 4 000 n-grammes, 30 000 poids, 70 classes) | 88,3 Ko | 49,5 Ko |
| knowledge.json (61 fiches FR/EN/AR + réponses des intentions) | 75,7 Ko | 26,5 Ko |
| app.js (interface, réglages ⚙️, cascade des moteurs) | 35,3 Ko | 11,6 Ko |
| search.js | 24,9 Ko | 9,2 Ko |
| voix.js et voix-worker.js (bouton 🎤 ; Whisper lui-même est à part, voir plus bas) | 20,0 Ko | 7,5 Ko |
| style.css | 12,8 Ko | 3,9 Ko |
| icônes (PNG 192 et 512 px, SVG) | 8,6 Ko | 7,0 Ko |
| index.html, synonymes.json, classifier.js, theme.js, sw.js, manifest.json | 19,6 Ko | 8,0 Ko |
| **Total** (1 Ko = 1 024 octets) | **285,1 Ko** | **123,1 Ko** |

Les mesures précédentes étaient de 237,5 Ko bruts et 114 Ko gzip le 3 décembre, avant la voix, le thème, le menu ⚙️ et la fiche k61.

**Ce total dépasse de 43 % la limite de 200 Ko de docs/PLAN.md** (214 Ko avant les nouvelles intentions et le mode IA locale). Les deux tiers viennent du modèle et des fiches. Les solutions possibles coûtent toutes en précision :

| Option | Gain de taille | Top-1 |
| --- | --- | --- |
| 4 000 n-grammes et 25 000 poids (réglage précédent) | − 10 Ko | 86 % |
| 3 500 n-grammes et 20 000 poids (avant les nouvelles intentions) | − 24 Ko | 87 % alors |

Le volume réellement téléchargé, une seule fois, est d'environ 123 Ko, car le serveur compresse les fichiers. Ensuite, une question ne fait aucune requête réseau.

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
| `repondre()` sur l'évaluation actuelle (`node tests/eval.mjs`, 4 décembre) | médiane 0,26 ms, maximum 1,04 ms |

## Hors ligne

Mesuré par `node tests/navigateur.mjs`. Le serveur est arrêté et le réseau est coupé dans le navigateur, puis la page est rechargée.

- La page recharge depuis le cache.
- L'état affiche « Hors ligne ».
- 13 fichiers sont servis par le service worker, avec 0 requête réseau (les icônes PNG et voix-worker.js sont en cache, mais pas demandés à ce moment-là).
- Réponses obtenues hors ligne, interface en français :

| Question | Point | Réponse |
| --- | --- | --- |
| hello | Local | « Hello! I'm the Frugal AI assistant. Ask me about this app, frugal AI, accessibility, digital inclusion or online safety. » |
| bonjour | Local | « Bonjour ! Je suis l'assistant Frugal AI. Posez-moi une question sur cette application, l'IA frugale, l'accessibilité, l'inclusion numérique ou la sécurité en ligne. » |
| السلام عليكم | Local | « مرحبا! أنا مساعد الذكاء الاصطناعي المقتصد. اسألني عن هذا التطبيق … » |
| merci | Local | « Avec plaisir ! Avez-vous une autre question ? » |
| quel temps fait-il ? | Hors sujet | « Je ne peux répondre qu'aux questions sur cet assistant, l'IA frugale, l'accessibilité, l'inclusion numérique et la sécurité en ligne. Je n'ai pas d'information fiable sur ce sujet. » |

## Mode IA générative locale (Ollama, facultatif)

Mesures du 3 décembre 2026, sur le même PC (i5-1235U, 7,7 Go de RAM, sans carte graphique), avec Ollama 0.40.19 et `qwen2.5:1.5b`. Pendant les mesures, VS Code et Edge étaient ouverts : il restait entre 0,5 et 1,6 Go de RAM libre.

Commande : `node scripts/mesurer-ollama.mjs --froid`. Les 10 questions viennent de `tests/eval.json` (4 FR, 3 EN, 3 AR), donc absentes des données d'entraînement.

### Comparaison

| Mesure | Classifieur + BM25 | IA locale (Ollama) |
| --- | --- | --- |
| Temps de réponse moyen (10 questions) | 3,4 ms dans Node (0,1 à 2,3 ms dans le navigateur) | **3,7 s** (médiane 3,2 s, maximum 7,2 s) |
| 1re réponse | 12 ms (démarrage du moteur JavaScript) | 3,2 s après préchauffage ; 5,7 s si le modèle n'est pas chargé |
| Préchauffage au démarrage de `server.js` | — | 3,3 s |
| Mémoire utilisée | 2,6 Mo (index + modèle) | **1,2 Go** (`ollama ps`, contexte de 4 096 jetons) |
| Taille téléchargée | 101 Ko (gzip) le 3 décembre, 123 Ko aujourd'hui, une seule fois | 986 Mo (modèle) + environ 3,4 Go (installation d'Ollama) |
| Réseau pendant une réponse | aucun | aucun en dehors du PC : 0 connexion d'Ollama hors de 127.0.0.1 |
| Bonne fiche (10 questions) | **8/10** | 5 réponses rédigées sur 10 ; **4** citent la bonne fiche |
| Fonctionne sur téléphone ou sur Netlify | oui | non (repli automatique sur classifieur + BM25) |

Les 5 autres questions ont reçu `JE_NE_SAIS_PAS`, un refus libre ou une réponse sans fiche citée. L'application a alors affiché la réponse du classifieur + BM25.

### Réponses côte à côte

| Langue | Question | Attendu | Classifieur + BM25 | IA locale |
| --- | --- | --- | --- | --- |
| fr | ça tourne sans wifi ? | k02 | k02 ✓ | refus → réponse locale (3,2 s) |
| fr | t'es qui toi ? | k01 | k01 ✓ | k01 : « Je suis un assistant virtuel conçu pour répondre à vos questions de manière simple et rapide… » (3,2 s) |
| fr | comment je fais pour te demander un truc | k03 | Pas sûr + 3 suggestions | refus → réponse locale (2,4 s) |
| fr | je veux l'anglais | k04 | k04 ✓ | refus → réponse locale (2,6 s) |
| en | read it out loud please | k05 | k05 ✓ | k05 : « Press the "Listen" button to hear the answer read aloud… » (3,4 s) |
| en | why did you say you don't know | k06 | k06 ✓ | k06 : « …it responds with "I'm not sure" instead of guessing. » (2,4 s) |
| en | do you keep my chats | k07 | k19 ✗ | refus → réponse locale (1,9 s) |
| ar | كيف أضعه على هاتفي | k08 | k08 ✓ | refus → réponse locale (7,2 s) |
| ar | بدون فأرة كيف أتنقل | k09 | k09 ✓ | k09 : reprise presque mot pour mot de la fiche (5,4 s) |
| ar | الكتابة صغيرة جدا | k10 | k10 ✓ | **k28 ✗**, avec une phrase inventée sur les couleurs (5,1 s) |

### Deuxième passage (même commande, même PC)

Le modèle n'est pas déterministe (température 0,2) : d'un passage à l'autre, les réponses rédigées et les refus changent.

| Langue | Question | Attendu | Classifieur + BM25 | Temps | IA locale (Ollama) | Temps |
| --- | --- | --- | --- | --- | --- | --- |
| fr | ça tourne sans wifi ? | k02 | k02 ✓ | 23 ms ¹ | refus → réponse locale | 3 245 ms |
| fr | t'es qui toi ? | k01 | k01 ✓ | 0,66 ms | k01 : « Je suis un assistant virtuel conçu pour répondre à vos questions de manière simple et directe. Je ne stocke aucune information personnelle… » | 3 161 ms |
| fr | comment je fais pour te demander un truc | k03 | Pas sûr + 3 suggestions | 6,1 ms | k03 ✓ : « Appuyez sur Entrée ou sur Envoyer dans le champ de votre question. » | 3 056 ms |
| fr | je veux l'anglais | k04 | k04 ✓ | 1,5 ms | k04 : « Je vais choisir l'anglais en utilisant les boutons EN. » (mal tourné) | 3 177 ms |
| en | read it out loud please | k05 | k05 ✓ | 2,1 ms | k05 : « …The voice originates from your device, **except** when a local voice is installed… » (**sens inversé**) | 4 024 ms |
| en | why did you say you don't know | k06 | k06 ✓ | 1,5 ms | k06 ✓ : « …it defaults to "I'm not sure" rather than generating a fabricated answer. » | 3 175 ms |
| en | do you keep my chats | k07 | k19 ✗ | 0,74 ms | refus → réponse locale | 2 703 ms |
| ar | كيف أضعه على هاتفي | k08 | k08 ✓ | 11,9 ms | k08 ✓ : reprise fidèle de la fiche | 8 365 ms |
| ar | بدون فأرة كيف أتنقل | k09 | k09 ✓ | 2,3 ms | k09 ✓ : reprise fidèle de la fiche | 5 144 ms |
| ar | الكتابة صغيرة جدا | k10 | k10 ✓ | 0,82 ms | refus → réponse locale | 4 710 ms |

¹ Première question du passage : le temps inclut la compilation à la volée du moteur JavaScript.

| Mesure | Classifieur + BM25 | IA locale (Ollama) |
| --- | --- | --- |
| Bonne fiche | 8/10 | 7 réponses rédigées sur 10, toutes avec la bonne fiche citée ; 3 refus → réponse locale |
| Réponse vraiment correcte | 8/10 | 5/7 : une phrase au sens inversé (k05), une mal tournée (k04) |
| Temps moyen | 5,1 ms | 4,1 s (médiane 3,2 s, max 8,4 s) |
| 1re réponse | 23 ms | 3,2 s après préchauffage (3,4 s) ; 6,1 s sans préchauffage |
| Mémoire | 2,6 Mo | 1,2 Go |

Sur les deux passages, l'IA locale a rédigé 12 réponses sur 20. Deux étaient fausses alors que la fiche citée était la bonne (k28 au 1er passage, k05 au 2e) : **citer la bonne fiche ne garantit pas une phrase juste**.

### Ce qu'il faut en retenir

- **Le mode IA locale est 1 000 fois plus lent et 500 fois plus gourmand en mémoire**, pour une précision plus faible sur ces 10 questions. Il reformule les fiches de façon plus naturelle, mais un modèle de 1,5 milliard de paramètres invente encore : sur l'exemple k10, il cite une mauvaise fiche avec une phrase fausse.
- **Les garde-fous de `server.js` limitent les dégâts** : le modèle ne voit que 3 fiches relues côté serveur, il doit citer l'une d'elles, ses refus sont détectés et le délai est de 15 s. Dans tous les autres cas, c'est la réponse classifieur + BM25 qui s'affiche.
- **Il reste des erreurs que les garde-fous ne voient pas** : une mauvaise fiche citée parmi les 3 passages fournis (k28, 1er passage), ou la bonne fiche citée avec une phrase au sens inversé (k05, 2e passage).
- **Sous pression mémoire, le temps explose** : une question en arabe a pris 286 s quand il ne restait que 0,5 Go de RAM libre. Dans l'application, elle aurait été coupée à 15 s, puis remplacée par la réponse locale.
- **Le mode par défaut reste donc classifieur + BM25.** Le mode IA locale est un bonus pour un PC qui a de la mémoire libre ; il n'est jamais nécessaire.
- **Wi-Fi coupé** : Ollama tourne sur 127.0.0.1 et n'ouvre aucune connexion vers l'extérieur pendant une réponse (vérifié avec `Get-NetTCPConnection`). Le test en vrai, Wi-Fi coupé, est décrit dans le README. Il n'a pas été fait ici, car couper le Wi-Fi aurait coupé la session de travail.

## Reconnaissance vocale hors ligne (bouton 🎤 Parler)

Mesuré par `node tests/micro.mjs` (Edge headless, faux micro qui lit `tests/audio/*.wav`, serveur local), le 4 décembre 2026, sur le même PC. Résultat : tout est vert.

### Taille de Whisper

Rien n'est téléchargé au démarrage. Les fichiers ne le sont qu'au **premier appui sur 🎤**, puis le service worker les garde (cache `frugal-ai-voix-1`).

| Fichier (dossier `voix/`) | Taille |
| --- | --- |
| Moteur ONNX Runtime (`ort-wasm-simd-threaded.jsep.wasm` + `.mjs`) | 20,6 Mo |
| Décodeur Whisper tiny quantifié q8 (`decoder_model_merged_quantized.onnx`) | 29,3 Mo |
| Encodeur Whisper tiny quantifié q8 (`encoder_model_quantized.onnx`) | 9,7 Mo |
| Tokenizer et configuration (5 fichiers JSON) | 2,6 Mo |
| Transformers.js 3.7.6 (`transformers.min.js`) | 0,8 Mo |
| **Total** | **63,1 Mo** (66,1 millions d'octets) |

L'interface affiche 62,2 Mo : c'est la somme mesurée pendant le chargement, sans les petits fichiers que la barre ne suit pas.

### Temps et mémoire

| Mesure | Résultat |
| --- | --- |
| Premier appui sur 🎤 : téléchargement et chargement de Whisper (localhost) | 3,6 s |
| Appuis suivants, réseau coupé : chargement depuis le cache | 1,7 s |
| Transcription, français (phrase de 5 s, 6,7 s d'audio enregistré) | **2,8 s** |
| Transcription, arabe (5 s d'audio enregistré) | **2,1 s** |
| Mémoire du navigateur de test | 407 Mo avant 🎤, 1 113 Mo après la transcription (**+706 Mo**) |

- Ces temps sont mesurés dans le worker. Ils ne comptent que la transcription, sans le chargement.
- Whisper tourne sur un seul fil (pas d'isolation cross-origin).
- **La mémoire est rendue** : le worker est arrêté après 2 minutes sans usage.
- Sur Internet, il faut compter le temps de téléchargement de 63 Mo. Par exemple, environ 50 s à 10 Mbit/s. Ce n'est fait qu'une fois.

### Qualité (2 phrases seulement)

| Phrase dite | Texte obtenu | Fiche donnée |
| --- | --- | --- |
| « Est-ce que l'assistant fonctionne sans connexion internet, même en mode avion ? » | « Est-ce que la système fonctionne son connection internet, même en avion? » | k02 (bonne) |
| « هل يعمل المساعد بدون إنترنت؟ » | « حالي عمل المساعدة وبدون الانترنت » | k02 (bonne) |

- Whisper tiny fait des fautes, surtout en arabe.
- Le classifieur + BM25 tolère ces fautes : les deux questions reçoivent la bonne fiche.
- Les voix de synthèse Windows (Julie, Naayf) sont plus nettes qu'une vraie voix au téléphone. Il faut encore tester avec de vrais locuteurs, et en hassaniya, que Whisper ne connaît pas.

### Problèmes trouvés et corrigés pendant ces tests

- **Test bloqué** pendant la coupure d'Internet. La cause n'était pas le réseau : le test attendait l'ouverture de la connexion au navigateur, alors qu'elle était déjà ouverte. Corrigé. Un garde-fou arrête maintenant le test à 7 min 30 et indique l'étape bloquée.
- **Début de phrase perdu** (« …son connection » au lieu de « Est-ce que… »). L'enregistrement démarrait trop tard. Il passe maintenant par MediaRecorder, branché directement sur le micro.
- **Échec après l'enregistrement** : l'audio brut était effacé alors que `decodeAudioData` l'avait déjà libéré. Corrigé. La cause d'un échec s'affiche maintenant dans la console (`[Frugal AI] voix : échec (…)`), sans l'audio ni le texte.

## Mode en ligne (Gemini)

Un seul essai réel, le 4 décembre 2026, avec `node scripts/essai-gemini.mjs` : modèle `gemini-3.5-flash-lite`, serveur local (même PC), connexion Internet domestique. Les 3 fiches envoyées sont choisies par `search.js`, comme dans le navigateur.

| Langue | Question | Fiches envoyées | Fiche citée | Temps (Gemini) |
| --- | --- | --- | --- | --- |
| fr | « Est-ce que l'assistant marche sans Internet ? » | k02, k20, k43 | k02 (bonne) | 5,8 s |
| en | « Are my questions stored somewhere? » | k07, k19, k02 | k07 (bonne) | 0,5 s |
| ar | « ما هو الذكاء الاصطناعي المقتصد؟ » | k12, k57, k22 | k12 (bonne) | 4,0 s |

Réponses obtenues :

- **fr** : « Oui, l'assistant fonctionne sans Internet. Au premier chargement, l'application et toutes les fiches sont enregistrées sur votre appareil. Ensuite, vous pouvez poser vos questions même en mode avion ou sans réseau. »
- **en** : « No, your questions are never stored. When working offline, the search happens entirely on your device, and no questions are kept in the browser's local storage either. »
- **ar** : « حسب مرجع الهيئة الفرنسية للتقييس (AFNOR SPEC 2314)، يبدأ الاقتصاد في الذكاء الاصطناعي بإعادة تحديد الحاجات. يعتمد هذا النهج على عدم استخدام نموذج كبير، بل نموذج صغير وبحث بالكلمات المفتاحية (BM25) في بطاقات قليلة. ويكون حجم الكل أقل من 200 كيلوبايت لتقييس الأثر البيئي والحد منه. »

Ce qu'il faut en retenir :

- 3 réponses sur 3 respectent les règles : bonne langue, 3 phrases au plus, fiche citée parmi les 3 envoyées, contenu tiré de la fiche.
- La réponse anglaise est exacte, mais incomplète : elle ne dit pas qu'en ligne la question part à Gemini. Elle s'en tient à la question posée.
- **Temps très variables** : de 0,5 s à 5,8 s, contre 3 ms pour le classifieur + BM25 et 3,7 s pour Ollama. La première question est passée de justesse sous le délai de 6 s. Au-delà, l'application aurait donné la réponse locale, sans message.
- La toute première connexion à Google peut être lente sur ce réseau : une sonde a dépassé 10 s, puis la suivante a répondu en 1 s. C'est pourquoi le test de joignabilité du démarrage attend jusqu'à 10 s.
- Côté appareil, ce mode ne coûte rien de plus (aucun modèle chargé). Le navigateur n'envoie que la question et 3 ids, soit 125 à 136 octets. Le serveur envoie ensuite à Google la question et les 3 fiches, soit 1,1 à 1,7 Ko.
- Mesuré sur 3 questions seulement : ce n'est pas une évaluation de qualité.

### Correction de la fiche k12 (4 décembre 2026)

La réponse arabe ci-dessus attribue nos chiffres (petit modèle, BM25, moins de 200 Ko) au référentiel AFNOR. La faute venait de la fiche : k12 mélangeait la définition AFNOR SPEC 2314 et la description de ce projet.

La fiche a été coupée en deux :
- **k12** ne garde que ce que dit la page AFNOR : redéfinir les besoins et les usages ; démontrer qu'une solution moins consommatrice ne suffisait pas ; bonnes pratiques ; limites planétaires ; méthode sur tout le cycle de vie ; 31 fiches de bonnes pratiques ;
- une nouvelle fiche, **k61**, décrit comment ce projet applique la frugalité, avec ce fichier pour source.

Vérifications :
- en local, « What is frugal AI? » donne k12, sans aucun chiffre du projet ;
- un vrai appel à Gemini cite k12 et ne donne que la définition AFNOR (3,2 s).

Évaluation : 3 questions d'évaluation de k12 portaient en fait sur le projet. Elles visent maintenant k61, et 3 questions de définition ont été ajoutées pour k12, soit 153 questions en tout. Résultat : top-1 88 %, top-3 99 %, hors sujet 20/20. Sur les 150 questions d'avant, 134 restent justes, comme avant la coupure.

### Délai et mémoire affichés (4 décembre 2026)

- Le délai Gemini passe de 6 s à **10 s** (`GEMINI_DELAI`, 11 s côté navigateur), car la première question a pris 5,8 s.
- Chaque réponse affiche son temps et sa mémoire :
  - **Local** : mémoire JavaScript de la page (`performance.memory.usedJSHeapSize`), de 4 à 15 Mo dans Edge pendant les tests ;
  - **IA locale** : taille du modèle chargé, lue dans `/api/ps` d'Ollama (environ 1,2 Go pour qwen2.5:1.5b) ;
  - **En ligne** : « 0 Mo sur l'appareil » ;
  - sous Firefox et Safari, `performance.memory` n'existe pas, et rien n'est affiché.
