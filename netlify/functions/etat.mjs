// Netlify Function : GET /api/etat. Gemini joignable ? (vérifié toutes les 60 s au plus, sans question)
import IA from '../../ia-commune.cjs';

let cache = { ok: false, verifie: 0 };

export default async function etat() {
  const cfg = IA.configGemini(process.env);
  const delai = Number(process.env.GEMINI_VERIF) || 60000;
  if (Date.now() - cache.verifie >= delai) cache = { ok: await IA.testerGemini(cfg), verifie: Date.now() };
  return new Response(JSON.stringify({ ollama: false, modele: null, gemini: cache.ok, modeleGemini: cfg.cle ? cfg.modele : null }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });
}

export const config = { path: '/api/etat' };
