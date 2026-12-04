# Assistant Frugal AI

| Bureau, français, thème clair | Bureau, arabe, thème sombre |
| --- | --- |
| ![Conversation en français sur ordinateur, thème clair : réponse sourcée, puis « Je ne suis pas sûr » avec 3 questions proposées](docs/captures/bureau-fr-clair.png) | ![La même conversation en arabe, de droite à gauche, en thème sombre](docs/captures/bureau-ar-sombre.png) |

| Mobile, français, thème clair | Mobile, arabe, thème clair |
| --- | --- |
| <img src="docs/captures/mobile-fr-clair.png" width="300" alt="Conversation en français sur un téléphone de 360 px, barre de saisie en bas"> | <img src="docs/captures/mobile-ar-clair.png" width="300" alt="Conversation en arabe sur un téléphone de 360 px, de droite à gauche"> |

Assistant léger qui répond en français, en anglais et en arabe, **avec ou sans Internet**, et cite la source de chaque réponse. Projet de la Nuit de l'Info 2026, défi Frugal AI Challenge (FST, Université de Nouakchott).

Par défaut, tout est calculé dans le navigateur : un petit classifieur (79 Ko) et une recherche BM25 sur 60 fiches sourcées. Une réponse prend moins de 3 ms et l'application complète pèse 101 Ko compressée. Les chiffres sont dans [mesures.md](mesures.md).

Le thème suit celui de l'appareil. Le bouton lune / soleil de l'en-tête le change, et ce choix est gardé sur l'appareil.

## Lancer l'application

Il faut seulement [Node.js](https://nodejs.org) 18 ou plus récent. Aucune autre dépendance n'est nécessaire.

```sh
node server.js
```

Ouvrir ensuite http://localhost:8080.

## Tester le fonctionnement hors connexion

1. Ouvrir l'application une première fois avec le réseau. Le statut affiche « Disponible hors ligne ».
2. Couper le réseau (mode avion), ou arrêter `server.js`.
3. Recharger la page et poser une question : l'assistant répond toujours.

Tests automatiques :

```sh
node --test                 # moteur de réponse, serveur, mode IA locale (avec un faux Ollama)
node tests/navigateur.mjs   # bout en bout dans Edge ou Chrome, en ligne puis hors ligne
```

## Poser une question à la voix (🎤 Parler)

Le bouton **🎤 Parler** (raccourci **Ctrl+Espace**) écoute la question, l'écrit dans le champ, puis l'envoie. L'écoute s'arrête après 2 secondes de silence, ou quand on appuie de nouveau sur le bouton. La langue reconnue est celle de l'interface (fr-FR, en-US ou ar-SA). Le bouton **🔊 Lire**, sous chaque réponse, la lit à voix haute.

Deux moteurs sont utilisés :

- **En ligne** : la reconnaissance du navigateur (Web Speech API). Elle peut envoyer l'audio au service du navigateur, ce que dit l'aide de l'application.
- **Hors ligne**, ou si le navigateur n'a pas de reconnaissance : **Whisper tiny quantifié**, qui tourne sur l'appareil (Transformers.js + WebAssembly). Il pèse 63 Mo. Il est téléchargé au **premier appui sur 🎤 seulement**, jamais au démarrage, avec une barre de progression. Le service worker le garde ensuite pour le hors-ligne.

Les fichiers de Whisper ne sont pas dans le dépôt. Il faut les télécharger une fois (Netlify le fait tout seul à la construction) :

```sh
node scripts/telecharger-voix.mjs   # crée voix/ (63 Mo, versions figées)
```

**Vie privée** : l'audio n'est jamais enregistré. Il reste en mémoire et il est effacé dès qu'il est transcrit.

Pour tester :

1. Ouvrir http://localhost:8080/?voix=local. Le paramètre `?voix=local` force Whisper, même en ligne.
2. Appuyer sur 🎤 et attendre la fin du téléchargement.
3. Couper le réseau, recharger la page, puis appuyer de nouveau sur 🎤 : la reconnaissance marche sans Internet.

Test automatique avec un faux micro, qui lit `tests/audio/question-fr.wav` et `question-ar.wav` :

```sh
node tests/micro.mjs   # environ 1 minute
```

## Mode IA générative locale (optionnel)

Sur un ordinateur, l'assistant peut faire rédiger ses réponses par un petit modèle de langage qui tourne **sur la machine elle-même**, avec [Ollama](https://ollama.com). Aucune donnée ne sort de l'ordinateur.

**L'application marche aussi sans ce mode.** Sans Ollama, sur un téléphone, sur Netlify, ou quand le modèle ne sait pas, l'assistant répond comme d'habitude avec le classifieur + BM25. Aucun message d'erreur ne s'affiche.

### Installer

1. Installer Ollama : https://ollama.com/download
2. Télécharger le modèle (986 Mo, une seule fois) :

   ```sh
   ollama pull qwen2.5:1.5b
   ```

3. Lancer le serveur de l'application :

   ```sh
   node server.js
   ```

   Au démarrage, le serveur charge le modèle en mémoire, pour que la première question soit rapide. Il affiche par exemple : `Ollama : qwen2.5:1.5b chargé en mémoire en 3.3 s.`

4. Ouvrir http://localhost:8080. Le statut affiche « IA locale prête ».

### Fonctionnement

- **Salutations, remerciements, demandes d'aide et questions hors sujet** : toujours traités par le classifieur, sans appeler le modèle.
- **Vraie question** : le navigateur envoie la question et les identifiants des 3 fiches les plus proches à `POST /api/ask`. Le serveur relit le texte de ces fiches et demande au modèle de répondre **seulement à partir d'elles**, en 3 phrases au plus, en citant la fiche utilisée.
- **Pendant l'attente**, l'indicateur « L'IA réfléchit… » s'affiche. La réponse porte ensuite le badge violet **IA locale** et la source de la fiche citée.
- **Le serveur rejette la réponse du modèle** si elle ne cite aucune des 3 fiches, si le modèle ne sait pas, ou s'il dépasse 15 s. L'application affiche alors la réponse du classifieur + BM25.
- **`GET /api/etat`** indique si Ollama est lancé avec le modèle.
- **Aucune question n'est enregistrée** : rien dans la console du serveur, rien dans le navigateur. Ollama n'est joint que sur 127.0.0.1.

### Réglages

| Variable | Rôle | Par défaut |
| --- | --- | --- |
| `OLLAMA_MODEL` | Modèle Ollama à utiliser | `qwen2.5:1.5b` |
| `OLLAMA_URL` | Adresse d'Ollama, qui doit rester locale | `http://127.0.0.1:11434` |
| `OLLAMA_DELAI` | Délai maximum d'une réponse, en ms | `15000` |
| `PORT` | Port de l'application | `8080` |

Exemple sous PowerShell : `$env:OLLAMA_MODEL="gemma3:1b"; node server.js`.

### Tester Wi-Fi coupé

1. Lancer Ollama et `node server.js`, puis ouvrir http://localhost:8080.
2. Couper le Wi-Fi.
3. Poser une question, par exemple « Est-ce que ça marche sans Internet ? ». La réponse porte le badge **IA locale** : le modèle tourne sur la machine.

Pour comparer les deux modes sur 10 questions : `node tests/comparer-ollama.mjs --froid`.

### Coût de ce mode

Sur un PC avec un i5-1235U et 8 Go de RAM, une réponse prend environ 3,7 s, contre 3 ms en mode classifieur + BM25. Le modèle occupe 1,2 Go de mémoire. Sur 10 questions de test, il a aussi été moins précis. C'est pourquoi ce mode reste facultatif. Le détail est dans [mesures.md](mesures.md#mode-ia-générative-locale-ollama-facultatif).
