# Fiche technique : Assistant Frugal AI

Frugal AI Challenge 2026 (FST, Université de Nouakchott), Nuit de l'Info. Assistant qui répond en français, en anglais et en arabe, **avec ou sans Internet**, et cite la source de chaque réponse. Code, installation et tests : [README.md](README.md). Toutes les mesures : [mesures.md](mesures.md).

## 1. Architecture

```
Question (texte, ou voix → texte)
  │
  ├─ Intention (salutation, merci, insulte, vie privée, hors sujet…) → réponse locale, jamais envoyée à un modèle
  │
  └─ Question sur les fiches : 3 fiches candidates choisies dans le navigateur
       1. Gemini, en ligne (si Internet, clé sur le serveur et accord de l'utilisateur) ─┐ échec, délai,
       2. Ollama, sur l'ordinateur (s'il est lancé)                                       ├ JE_NE_SAIS_PAS
       3. Classifieur + BM25 dans le navigateur : toujours disponible, 100 % hors ligne ◄─┘ → niveau suivant

Voix : 🎤 Web Speech en ligne → Whisper tiny (WebAssembly, dans un Web Worker) hors ligne
       🔊 synthèse vocale du navigateur, avec les voix locales de l'appareil seulement
```

- **Niveau 3 (cœur, par défaut).** Un classifieur détecte la fiche ou l'intention. Une recherche BM25 sur 3 index (fr, en, ar), avec racines, synonymes et correction des fautes, confirme ce choix. Les deux scores sont fusionnés. Sous un seuil de confiance, l'assistant répond « Je ne suis pas sûr » et propose 3 questions proches.
- **Niveaux 1 et 2 (facultatifs).** Le navigateur n'envoie que la question et les **identifiants** des 3 fiches. Le serveur relit lui-même le texte des fiches et impose les règles au modèle : 3 phrases au plus, citer `[id]`, sinon `JE_NE_SAIS_PAS`. Toute réponse qui ne cite pas l'une des 3 fiches est rejetée, et c'est la réponse locale qui s'affiche.
- **Application web progressive (PWA)** installable. Un service worker met en cache les 15 fichiers de l'application dès la première visite. Le serveur (Node.js sans dépendance, ou Netlify Functions) ne sert qu'au mode en ligne.

## 2. Technologies et modèles

| Composant | Technologie | Taille | Quand est-il chargé ? |
| --- | --- | --- | --- |
| Classifieur | TF-IDF sur n-grammes de caractères (2 à 5), 4 000 n-grammes ; régression logistique (scikit-learn 1.8, C = 20) ; 70 classes (61 fiches + 9 intentions) ; 30 000 poids codés sur 1 caractère | model.json : 88 Ko | au démarrage |
| Recherche | BM25 en JavaScript (search.js), 61 fiches sourcées en fr/en/ar | knowledge.json : 76 Ko | au démarrage |
| IA en ligne | **gemini-3.5-flash-lite** (Google), température 0,2, délai de 10 s, 20 questions par minute | 0 Mo sur l'appareil | à chaque question, si permis |
| IA locale | **qwen2.5:1.5b** avec Ollama, délai de 15 s | 986 Mo sur disque ; 1,2 Go de mémoire | seulement si Ollama est lancé |
| Voix hors ligne | **Whisper tiny q8** (Xenova, révision figée), Transformers.js 3.7.6, ONNX Runtime en WebAssembly | 63,1 Mo | **au premier appui sur 🎤 seulement** |
| Lecture à voix haute | `speechSynthesis`, voix locales | 0 | à la demande |

Entraînement : `python training/entrainer.py`, en 11 s sur le processeur, sans carte graphique.

## 3. Pourquoi l'approche est frugale

- **Cœur léger** : 285 Ko au total, soit **123 Ko compressés (gzip), téléchargés une seule fois**. Ensuite, une question ne fait **aucune requête réseau**.
- **Réponse en moins d'une milliseconde** : médiane de 0,13 à 0,26 ms dans Node, 0,1 à 2,3 ms affichées dans le navigateur. L'index et le modèle se chargent en 33 ms et occupent 2,6 Mo de mémoire.
- **100 % hors ligne** : en mode avion, la page se recharge depuis le cache et répond avec 0 requête réseau (vérifié par `tests/navigateur.mjs`).
- **Les modèles lourds sont facultatifs** et ne sont chargés qu'en cas de besoin :
  - Whisper n'est téléchargé qu'au premier appui sur 🎤, puis libéré (environ 700 Mo) après 2 minutes sans usage ;
  - Ollama n'est utilisé que s'il tourne déjà sur l'ordinateur ;
  - Gemini ne calcule rien sur l'appareil.
- **Pas d'appel inutile** : les salutations, remerciements, insultes, questions sur la vie privée, « oui » / « non » et questions hors sujet ne sont **jamais envoyés** à un modèle.
- **Les échanges réseau sont minimes** : le navigateur envoie 125 à 136 octets par question ; le serveur envoie 1,1 à 1,7 Ko à Google.
- **Sobriété visible** : sous chaque réponse, l'interface affiche le temps, la mémoire et le moteur (« Local », « En ligne » ou « IA locale »).

## 4. Résultats des tests et mesures

Environnement de test : PC portable Intel Core i5-1235U, **7,7 Go de RAM**, sans carte graphique, Windows 11, Edge, Node.js 22.

| Mesure (153 questions et 99 autres phrases, toutes absentes de l'entraînement) | Résultat |
| --- | --- |
| Bonne fiche en premier (top-1) : fr / en / ar / total | 88 % / 90 % / 84 % / **88 %** |
| Bonne fiche parmi les 3 premières (top-3) | **99 %** |
| Hors sujet → aucune fiche ; phrases sans rapport → « pas sûr » | 20/20 ; 12/12 |
| Insultes → réponse calme ; insulte → salutation | 28/30 ; **0/30** |
| Conversation (salutations, merci, au revoir, aide, insultes…) | 59/67 |
| Mauvaise fiche donnée avec assurance ; « pas sûr » | 11/153 ; 8/153 |
| Classifieur + BM25 contre Ollama (10 questions, 2 passages) | 8/10 en 3 à 5 ms ; Ollama : 4/10 à 7/10 en 3,7 à 4,1 s, avec 1,2 Go de mémoire |
| Whisper tiny : phrase de 5 s | 2,8 s (fr), 2,1 s (ar), +706 Mo ; chargé en 1,7 s depuis le cache |
| Gemini, essai réel (4 questions) | bonne fiche citée 4 fois sur 4 ; de 0,5 s à 5,8 s |

Tests automatiques, tous verts :
- `node --test` : 48 tests, avec un faux Gemini et un faux Ollama ;
- `tests/navigateur.mjs` : 101 vérifications (hors ligne, clavier, langues, contrastes, mémoire) ;
- `tests/micro.mjs` : la voix avec un faux micro, en ligne puis réseau coupé.

## 5. Vie privée

- **Hors ligne, rien ne sort de l'appareil.** Aucune question n'est enregistrée : ni dans le navigateur, ni dans le journal du serveur. L'audio dicté est effacé dès qu'il est transcrit.
- **En ligne**, seule la question part vers Gemini (Google), avec 3 fiches publiques. L'identité et l'historique ne partent jamais.
- L'interrupteur **« Utiliser l'IA en ligne »** (menu ⚙️) permet de tout refuser ; ce choix est gardé.
- Le navigateur ne garde que 3 réglages : la langue, le thème et ce refus.
- **La clé API reste sur le serveur** (`.env` ou variables d'environnement de Netlify). Elle n'est envoyée qu'à `generativelanguage.googleapis.com`. Elle n'est jamais dans la page, dans Git, dans la console ni dans les messages d'erreur, ce qui est vérifié par les tests.
- Les réponses incertaines sont signalées par « Je ne suis pas sûr », plutôt qu'inventées ; chaque réponse affiche sa source.

## 6. Limites et perspectives

- **Hassaniya** : 40 phrases de conversation seulement, à faire relire par un locuteur. Whisper ne reconnaît pas le hassaniya. Il faudrait un corpus construit avec des locuteurs.
- **Téléphones modestes** : le cœur convient, mais Whisper demande 63 Mo et +706 Mo de mémoire. Sur ces téléphones, la dictée en ligne (Web Speech) reste le choix par défaut. Il reste à tester sur un vrai téléphone, en mode avion.
- **Voix** : testée seulement avec 2 phrases de synthèse. Il faut des tests avec de vraies voix et des accents locaux.
- **Score optimiste** : les données et l'évaluation ont été écrites par la même équipe. Il faut un test à l'aveugle, surtout en arabe, la langue la plus faible (84 %).
- **IA locale** : qwen2.5:1.5b refuse souvent et peut inventer une phrase alors qu'il cite la bonne fiche. Elle reste facultative.
- **Intégration au sujet national** : il suffit de remplacer les fiches de `training/data/` et de relancer `python training/entrainer.py` (11 s). Seuls knowledge.json et model.json changent ; le code, les tests et l'interface restent identiques.
