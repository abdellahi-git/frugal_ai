# Entraîner l'assistant

## En une commande

Depuis la racine du projet :

```
python training/entrainer.py
```

Cette commande demande Python 3.10 ou plus récent, avec scikit-learn et numpy : `pip install scikit-learn numpy`. Elle dure environ 10 secondes sur un portable et n'utilise pas de carte graphique.

Elle fait les étapes suivantes :

1. Elle lit les données d'entraînement : `training/data/fiches.json` et `training/data/intentions.json`.
2. Elle vérifie qu'aucune question de `tests/eval.json` ne s'y trouve. Si c'est le cas, elle s'arrête.
3. Elle entraîne le classifieur : TF-IDF sur les n-grammes de caractères (2 à 5), puis une régression logistique.
4. Elle garde les 4 000 n-grammes les plus utiles et réentraîne le modèle sur eux.
5. Elle n'exporte que les 25 000 plus grands poids, chacun codé sur un caractère.
6. Elle écrit les fichiers servis :
   - `model.json`, le classifieur ;
   - `knowledge.json`, les fiches et les réponses des intentions ;
   - `tests/parite.json`, qui sert à vérifier que JavaScript calcule comme Python.
7. Elle affiche la précision du classifieur par langue et par thème, puis ses 10 pires erreurs.
8. Elle lance `node tests/eval.mjs`, c'est-à-dire l'assistant complet, tel qu'il tourne dans le navigateur.

Après l'entraînement, lancez aussi `node --test`, puis commitez. Le hook pre-commit met à jour la version du cache dans `sw.js`.

## Ajouter une fiche

Ajoutez une entrée dans `training/data/fiches.json`, puis relancez la commande :

```json
{
  "id": "k61",
  "source": "Titre de la page — https://…",
  "fr": "Réponse en français.",
  "en": "Answer in English.",
  "ar": "الإجابة بالعربية.",
  "mots": ["mot-clé", "keyword", "كلمة"],
  "questions": {
    "fr": ["10 façons de poser la question…"],
    "en": ["…"],
    "ar": ["…"]
  }
}
```

Quelques règles :

- **Source** : une page réelle, relue. Le texte de la fiche ne dit rien de plus que cette page.
- **Questions** : environ 10 par langue. Mélangez des formulations familières, courtes, sans accents ou avec des fautes, comme les poseraient de vrais utilisateurs. La première question de chaque langue est aussi proposée quand l'assistant n'est « pas sûr ».
- **Évaluation séparée** : n'écrivez jamais une question de `tests/eval.json` dans `training/data/`. Pour évaluer la nouvelle fiche, ajoutez dans `tests/eval.json` 1 ou 2 questions par langue, formulées autrement.
- **Thème** : ajoutez l'identifiant de la fiche dans `THEMES`, en haut de `entrainer.py`.

## Ajouter une intention

Les intentions sont les phrases de conversation, comme « merci » ou « au revoir ». Pour en ajouter une, complétez `training/data/intentions.json` :

- donnez environ 30 exemples par langue, dans `exemples` ;
- donnez une réponse par langue, dans `reponse` ;
- si l'intention doit répondre avec une fiche existante, utilisez `"fiche": "k01"` à la place de `reponse`.

## Réglages

Ces variables d'environnement servent à faire des essais. Les valeurs par défaut sont celles qui sont publiées.

| Variable | Défaut | Effet |
| --- | --- | --- |
| `MAX_NGRAMMES` | 4000 | Nombre de n-grammes gardés. Plus il est grand, plus le modèle est gros. |
| `MAX_POIDS` | 25000 | Nombre de poids non nuls exportés. Compter environ 3 octets par poids. |
| `C` | 20 | Régularisation de la régression logistique. Une valeur plus grande régularise moins. |
| `VARIANTES_SERVIES` | 1 | Nombre de questions par langue copiées dans `knowledge.json`, pour BM25 et les suggestions. |

Exemple : `MAX_NGRAMMES=6000 MAX_POIDS=35000 python training/entrainer.py`.

Les seuils de décision ne sont pas réglés dans ce script. Ils sont dans `search.js` : `SEUIL_INTENTION`, `SEUIL_HORS_SUJET`, `BETA`, `SEUIL_FUSION` et `COUVERTURE_CLASSIFIEUR`.

## Format de model.json

| Champ | Contenu |
| --- | --- |
| `termes` | Les n-grammes, séparés par `|`. |
| `idf` | Un caractère par n-gramme, qui vaut `1 + (code − 35) × pas_idf`. Le code 92 (`\`) est sauté. |
| `poids` | Une chaîne par n-gramme, séparées par des espaces. Chaque poids prend 2 caractères : la classe, puis le poids, qui vaut `(code − 45) × pas_poids`. |
| `classes`, `biais` | Les 65 classes (60 fiches et 5 intentions) et leurs biais. |

`classifier.js` fait exactement le même calcul que la classe `Modele` de `entrainer.py`. Les tests le vérifient sur `tests/parite.json`.
