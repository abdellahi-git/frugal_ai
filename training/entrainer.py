"""Entraîne le classifieur de l'assistant et produit les fichiers servis.

Lancer depuis la racine du projet :  python training/entrainer.py
Entrées  : training/data/fiches.json, training/data/intentions.json (entraînement), tests/eval.json (évaluation seulement).
Sorties  : knowledge.json (fiches servies, compactes), model.json (classifieur), tests/parite.json,
           puis l'évaluation de l'assistant complet (node tests/eval.mjs).

Modèle : TF-IDF sur n-grammes de caractères (2 à 5, dans chaque mot entouré d'espaces)
puis régression logistique multinomiale. Les n-grammes les moins utiles sont retirés,
le modèle est réentraîné sur ceux qui restent, puis les poids sont arrondis.
L'évaluation se fait sur le modèle exporté (arrondi), avec le même calcul que classifier.js.
"""
import io
import json
import math
import os
import re
import subprocess
import sys
import unicodedata
from collections import Counter, defaultdict

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression


RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGUES = ('fr', 'en', 'ar')
N_MIN, N_MAX = 2, 5
MAX_NGRAMMES = int(os.environ.get('MAX_NGRAMMES', 4000))  # n-grammes gardés
MAX_POIDS = int(os.environ.get('MAX_POIDS', 30000))       # poids non nuls gardés (les plus grands)
C = float(os.environ.get('C', 20))                        # régularisation (plus grand = moins régularisé)
# Poids et idf codés sur un caractère ASCII imprimable (91 niveaux), sans " ni \ : JSON compact.
ALPHABET = ''.join(chr(i) for i in range(35, 127) if i != 92)
PAS_IDF = 1 / 12                                          # idf de 1 à 8,5 environ
VARIANTES_SERVIES = int(os.environ.get('VARIANTES_SERVIES', 1))  # questions gardées par langue dans knowledge.json (BM25, suggestions)

# Thèmes des fiches, pour la précision par catégorie.
THEMES = {
    'assistant': 'k01 k02 k03 k04 k05 k06 k08 k14 k16 k17 k18 k20 k21 k60 k61',
    'ia': 'k12 k22 k23 k24 k25 k26 k27 k28 k29',
    'environnement': 'k30 k31 k32 k33',
    'accessibilite': 'k09 k10 k34 k35 k36 k37 k38 k39',
    'inclusion': 'k11 k40 k41 k42 k43 k44 k45',
    'donnees_securite': 'k07 k15 k19 k46 k47 k48 k49 k50 k51 k52 k53',
    'mauritanie_defi': 'k13 k54 k55 k56 k57',
    'ethique_loi': 'k58 k59',
}
THEME = {k: t for t, ks in THEMES.items() for k in ks.split()}
# Une intention qui dit la même chose qu'une fiche (et en donne la source) compte comme cette fiche.
EQUIVALENTS = {'k07': ['vie_privee']}


def lire(chemin):
    with io.open(os.path.join(RACINE, chemin), encoding='utf-8') as f:
        return json.load(f)


def ecrire(chemin, donnees, indent=None):
    with io.open(os.path.join(RACINE, chemin), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(donnees, f, ensure_ascii=False, indent=indent, separators=None if indent else (',', ':'))
        f.write('\n')


# --- Même normalisation que search.js (normaliser) et classifier.js (texte) ---
_RETIRES = re.compile('[̀-ͯؐ-ًؚ-ٰٟۖ-ۭـ]')


def normaliser(t):
    t = unicodedata.normalize('NFD', str(t).lower())
    t = _RETIRES.sub('', t)
    t = re.sub('[آأإٱ]', 'ا', t)
    return t.replace('ى', 'ي').replace('ة', 'ه')


def texte(t):
    """Normalise puis remplace tout ce qui n'est ni lettre ni chiffre par un espace."""
    t = ''.join(c if unicodedata.category(c)[0] in 'LN' else ' ' for c in normaliser(t))
    return ' '.join(t.split())


def ngrammes(t):
    """N-grammes de caractères de chaque mot entouré d'espaces (« ok » → « ␣o », « ok », « k␣ », « ␣ok »…)."""
    sortie = []
    for mot in t.split():
        m = ' ' + mot + ' '
        for n in range(N_MIN, N_MAX + 1):
            sortie.extend(m[i:i + n] for i in range(len(m) - n + 1))
    return sortie


# --- Données ---
def charger_donnees():
    fiches = lire('training/data/fiches.json')['fiches']
    intentions = {k: v for k, v in lire('training/data/intentions.json').items() if not k.startswith('_')}
    X, y, langue = [], [], []
    for f in fiches:
        for l in LANGUES:
            for q in f['questions'][l]:
                X.append(q); y.append(f['id']); langue.append(l)
            X.append(f[l]); y.append(f['id']); langue.append(l)  # le texte de la fiche aussi
        X.append(' '.join(f.get('mots', []))); y.append(f['id']); langue.append('mots')
    for nom, v in intentions.items():
        classe = v.get('fiche', nom)  # « identite » répond avec la fiche k01
        for l, exemples in v['exemples'].items():
            for q in exemples:
                X.append(q); y.append(classe); langue.append(l)
    return fiches, intentions, [texte(x) for x in X], np.array(y), langue


def verifier_separation(X):
    ev = lire('tests/eval.json')
    vus = set(X)
    fuites = [c['q'] for c in ev['questions'] + ev['conversation'] + ev['hors_sujet'] + ev.get('inconnu', []) if texte(c['q']) in vus]
    if fuites:
        sys.exit('Questions d\'évaluation présentes dans l\'entraînement : ' + ' | '.join(fuites))


# --- Modèle exporté et prédiction identique à classifier.js ---
def entrainer(X, y, vocabulaire=None):
    vec = TfidfVectorizer(analyzer=ngrammes, sublinear_tf=True, vocabulary=vocabulaire,
                          min_df=1 if vocabulaire else 2, norm='l2', smooth_idf=True)
    M = vec.fit_transform(X)
    clf = LogisticRegression(C=C, max_iter=3000)
    clf.fit(M, y)
    return vec, clf


def exporter(vec, clf):
    """model.json : pour chaque n-gramme, son idf (1 caractère) et ses poids non nuls
    (paires classe, poids : 2 caractères). Les MAX_POIDS plus grands poids sont gardés."""
    termes = vec.get_feature_names_out()
    W = clf.coef_.T.copy()  # (n-grammes, classes)
    if MAX_POIDS < W.size:
        W[np.abs(W) < np.sort(np.abs(W).ravel())[-MAX_POIDS]] = 0
    milieu = len(ALPHABET) // 2
    pas = float(np.abs(W).max()) / milieu
    Q = np.round(W / pas).astype(int)
    garde = [j for j in range(len(termes)) if Q[j].any()]
    poids = [''.join(ALPHABET[c] + ALPHABET[Q[j, c] + milieu] for c in np.flatnonzero(Q[j])) for j in garde]
    idf = [ALPHABET[int(round((vec.idf_[j] - 1) / PAS_IDF))] for j in garde]
    return {
        'version': 2,
        'ngrammes': [N_MIN, N_MAX],
        'alphabet': [35, 126, 92],  # premier code, dernier code, code exclu
        'pas_poids': round(pas, 6),
        'pas_idf': round(PAS_IDF, 6),
        'classes': list(clf.classes_),
        'biais': [round(float(b), 3) for b in clf.intercept_],
        'termes': '|'.join(termes[j] for j in garde),
        'idf': ''.join(idf),
        'poids': ' '.join(poids),
    }


class Modele:
    """Même calcul que classifier.js, à partir de model.json."""

    def __init__(self, m):
        self.classes = m['classes']
        code = {ch: i for i, ch in enumerate(ALPHABET)}
        milieu = len(ALPHABET) // 2
        self.biais = np.array(m['biais'])
        self.index = {t: j for j, t in enumerate(m['termes'].split('|'))}
        self.idf = np.array([1 + code[ch] * m['pas_idf'] for ch in m['idf']])
        self.poids = [[(code[p[i]], (code[p[i + 1]] - milieu) * m['pas_poids']) for i in range(0, len(p), 2)]
                      for p in m['poids'].split(' ')]

    def probas(self, question):
        tf = Counter(g for g in ngrammes(texte(question)) if g in self.index)
        x = {self.index[g]: (1 + math.log(n)) * self.idf[self.index[g]] for g, n in tf.items()}
        norme = math.sqrt(sum(v * v for v in x.values())) or 1
        s = self.biais.copy()
        for j, v in x.items():
            for c, w in self.poids[j]:
                s[c] += w * v / norme
        s = np.exp(s - s.max())
        return s / s.sum()

    def predire(self, question):
        p = self.probas(question)
        c = int(p.argmax())
        return self.classes[c], float(p[c])


def construire(X, y, bavard=False):
    """Modèle complet → n-grammes les plus utiles → réentraînement sur eux → export arrondi."""
    vec, clf = entrainer(X, y)
    utilite = np.abs(clf.coef_).sum(0)
    termes = vec.get_feature_names_out()
    gardes = sorted(termes[j] for j in np.argsort(-utilite)[:MAX_NGRAMMES])
    if bavard:
        print(f'N-grammes : {len(termes)} au départ, {len(gardes)} gardés')
    # Réentraînement sur les n-grammes gardés : idf et normes identiques à ceux du navigateur.
    return exporter(*entrainer(X, y, vocabulaire=gardes))

def evaluer(modele):
    """Classifieur seul, top-1 sans seuil, sur tests/eval.json. Le résultat de l'assistant complet
    (classifieur + BM25 + seuils de search.js) est donné ensuite par tests/eval.mjs."""
    ev = lire('tests/eval.json')
    stats, par_theme, erreurs, predictions = defaultdict(lambda: [0, 0]), defaultdict(lambda: [0, 0]), [], []

    def note(categorie, theme, q, attendu):
        c, p = modele.predire(q)
        ok = c in attendu
        stats[categorie][0] += ok; stats[categorie][1] += 1
        par_theme[theme][0] += ok; par_theme[theme][1] += 1
        if not ok:
            erreurs.append((p, q, '/'.join(sorted(attendu)), c))
        predictions.append({'q': q, 'classe': c, 'confiance': round(p, 4)})

    for c in ev['questions']:
        note(c['langue'], THEME[c['id']], c['q'], {c['id']} | set(EQUIVALENTS.get(c['id'], [])))
    for c in ev['conversation']:
        attendu = {'k01' if i == 'identite' else i for i in [c['intention']] + c.get('aussi', [])}
        note('conversation', 'conversation', c['q'], attendu)
    for c in ev['hors_sujet']:
        note('hors_sujet', 'hors_sujet', c['q'], {'hors_sujet'})
    for c in ev.get('inconnu', []):
        note('inconnu', 'inconnu', c['q'], {'inconnu', 'hors_sujet'})
    return stats, par_theme, sorted(erreurs, reverse=True), predictions


def pc(a, b):
    return f'{100 * a / b:5.1f} %' if b else '   — '


def main():
    fiches, intentions, X, y, langue = charger_donnees()
    verifier_separation(X)
    print(f'Entraînement : {len(X)} exemples, {len(set(y))} classes ({len(fiches)} fiches + intentions)')
    modele_json = construire(X, y, bavard=True)
    stats, par_theme, erreurs, predictions = evaluer(Modele(modele_json))

    print('\nClassifieur seul (top-1, sans seuil) sur tests/eval.json :')
    print('| Catégorie | Précision |\n| --- | --- |')
    for k in ('fr', 'en', 'ar', 'conversation', 'hors_sujet', 'inconnu'):
        print(f'| {k} ({stats[k][1]}) | {pc(*stats[k])} |')
    q = [stats[l] for l in LANGUES]
    print(f'| questions ({sum(b for _, b in q)}) | {pc(sum(a for a, _ in q), sum(b for _, b in q))} |')
    print('\n| Thème | Précision |\n| --- | --- |')
    for t, (a, b) in sorted(par_theme.items()):
        print(f'| {t} ({b}) | {pc(a, b)} |')
    print('\n10 pires erreurs du classifieur (les plus sûres d’abord) :')
    for p, q, attendu, dit in erreurs[:10]:
        print(f'  « {q} » attendu {attendu}, dit {dit} (confiance {p:.2f})')

    # Fichiers servis.
    ecrire('model.json', modele_json)
    servies = [{
        'id': f['id'], 'source': f['source'], 'fr': f['fr'], 'en': f['en'], 'ar': f['ar'],
        'questions': {l: f['questions'][l][:VARIANTES_SERVIES] for l in LANGUES}, 'mots': f.get('mots', []),
    } for f in fiches]
    servies += [{'id': nom, 'intention': True, **v['reponse'], **({'source_de': v['source_de']} if 'source_de' in v else {})}
                for nom, v in intentions.items() if 'reponse' in v]
    ecrire('knowledge.json', servies)
    ecrire('tests/parite.json', predictions[::3], indent=0)
    n_poids = sum(len(p) // 2 for p in modele_json['poids'].split(' '))
    print(f'\nmodel.json : {os.path.getsize(os.path.join(RACINE, "model.json")) / 1024:.1f} Ko '
          f'({len(modele_json["idf"])} n-grammes, {n_poids} poids non nuls)')
    print(f'knowledge.json : {os.path.getsize(os.path.join(RACINE, "knowledge.json")) / 1024:.1f} Ko')

    # L'assistant complet, tel qu'il tourne dans le navigateur.
    if '--sans-node' not in sys.argv:
        print('\nAssistant complet (node tests/eval.mjs) :', flush=True)
        subprocess.run(['node', os.path.join(RACINE, 'tests', 'eval.mjs')], check=False)


if __name__ == '__main__':
    main()
