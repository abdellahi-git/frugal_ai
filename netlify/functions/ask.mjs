// Netlify Function : POST /api/ask (mode en ligne avec Gemini). Même règles et mêmes contrôles que server.js.
// La clé est lue dans les variables d'environnement de Netlify (GEMINI_API_KEY), jamais dans le dépôt.
// Pas d'Ollama sur Netlify : moteur « ollama » → « inconnu » (l'application garde sa réponse locale).
import IA from '../../ia-commune.cjs';

const limite = IA.limiteur(Number(process.env.GEMINI_LIMITE) || 20, 60000); // par instance de la fonction
const json = (code, objet) => new Response(JSON.stringify(objet), {
  status: code,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});

export default async function ask(req) {
  if (req.method !== 'POST') return json(405, { statut: 'erreur', erreur: 'méthode' });
  let demande;
  try {
    const texte = await req.text();
    if (texte.length > 8192) throw new Error('trop grand');
    demande = IA.lireDemande(JSON.parse(texte));
  } catch (e) { return json(400, { statut: 'erreur', erreur: 'requête invalide' }); }
  if (demande.moteur !== 'gemini') return json(200, { statut: 'inconnu' });
  const cfg = IA.configGemini(process.env);
  if (!cfg.cle) return json(503, { statut: 'erreur', erreur: 'mode en ligne indisponible' });
  if (!IA.preparer(demande)) return json(200, { statut: 'inconnu' }); // intentions : rien ne part
  if (!limite()) return json(429, { statut: 'erreur', erreur: 'trop de questions, réessayez dans une minute' });
  try {
    return json(200, await IA.demanderGemini(cfg, demande));
  } catch (e) {
    console.warn(`Gemini : ${e.code ? 'HTTP ' + e.code : e.name}`); // jamais la question ni le message de Google
    const { code, corps } = IA.erreurPublique(e);
    return json(code, corps);
  }
}

export const config = { path: '/api/ask' };
