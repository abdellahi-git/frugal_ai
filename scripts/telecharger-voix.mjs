// scripts/telecharger-voix.mjs — Télécharge, une seule fois, ce qu'il faut pour la reconnaissance vocale hors ligne
// (bouton 🎤 Parler) dans voix/ : Transformers.js, le moteur ONNX Runtime (WebAssembly) et Whisper tiny quantifié.
// Ces fichiers (environ 66 Mo) ne sont pas dans le dépôt Git ; le site les sert lui-même, ce qui garde la CSP stricte.
// Ils ne sont téléchargés par le navigateur qu'au premier appui sur 🎤, jamais au démarrage.
// Usage : node scripts/telecharger-voix.mjs   (Netlify le lance avant construire.js, voir netlify.toml)
import fs from 'node:fs';
import path from 'node:path';

const RACINE = path.resolve(import.meta.dirname, '..');
const VOIX = path.join(RACINE, 'voix');
const TRANSFORMERS = '3.7.6';                                    // version figée
const WHISPER = '5332fcc35e32a33b86612b9a57a89be7906102b1';      // révision figée de Xenova/whisper-tiny
const CDN = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS}/dist/`;
const HF = `https://huggingface.co/Xenova/whisper-tiny/resolve/${WHISPER}/`;

// [destination dans voix/, adresse, taille attendue en octets]
export const FICHIERS_VOIX = [
  ['transformers.min.js', CDN + 'transformers.min.js', 876754],
  ['ort-wasm-simd-threaded.jsep.mjs', CDN + 'ort-wasm-simd-threaded.jsep.mjs', 44484],
  ['ort-wasm-simd-threaded.jsep.wasm', CDN + 'ort-wasm-simd-threaded.jsep.wasm', 21596019],
  ...['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json',
    'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx']
    .map(f => [`modeles/Xenova/whisper-tiny/${f}`, HF + f, null])
];

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  let total = 0;
  for (const [nom, url, taille] of FICHIERS_VOIX) {
    const dest = path.join(VOIX, nom);
    if (fs.existsSync(dest) && (taille === null || fs.statSync(dest).size === taille)) {
      total += fs.statSync(dest).size;
      continue;
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    process.stdout.write(`${nom} … `);
    const rep = await fetch(url);
    if (!rep.ok) { console.error(`HTTP ${rep.status} pour ${url}`); process.exit(1); }
    const octets = Buffer.from(await rep.arrayBuffer());
    if (taille !== null && octets.length !== taille) { console.error(`taille inattendue : ${octets.length} au lieu de ${taille}`); process.exit(1); }
    fs.writeFileSync(dest, octets);
    total += octets.length;
    console.log(`${(octets.length / 1048576).toFixed(1)} Mo`);
  }
  console.log(`voix/ : ${FICHIERS_VOIX.length} fichiers, ${(total / 1048576).toFixed(1)} Mo`);
}
