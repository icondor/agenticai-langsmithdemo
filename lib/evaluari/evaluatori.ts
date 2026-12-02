// lib/evaluari/evaluatori.ts
//
// ===========================================================================
// EVALUATORII: cate o intrebare cu raspuns masurabil, pentru fiecare rulare
// ===========================================================================
//
// Forma ceruta de evaluate() din LangSmith (langsmith 0.11.1):
//
//   ({ inputs, outputs, referenceOutputs }) => ({ key, score, comment })
//
//   inputs            ce a primit tinta (subiectul)
//   outputs           ce a intors tinta (lib/evaluari/tinta.ts)
//   referenceOutputs  ce am pus in set ca referinta (set-date.ts)
//   key               numele coloanei in LangSmith
//   score             1 / 0 (trece / pica), 0..1, sau o masura (cost)
//   comment           DE CE: asta citesti cand scorul e prost
//
// Trei feluri de evaluatori, de la ieftin la scump:
//   1. reguli in cod, pe rezultat          titlu, LinkedIn, cifre
//   2. reguli in cod, pe TRAIECTORIE       cate cautari, in ce ordine
//   3. un model care judeca (judecator.ts) relevanta
// Plus doua masuri, fara prag: costul si cat din input a venit din cache.
//
// Aceleasi functii merg si fara LangSmith (pnpm eval --local).

import { numere, type Intrare, type Referinta } from "./set-date";
import { judecaRelevanta } from "./judecator";
import type { Iesire } from "./tinta";

export type Argumente = { inputs: Intrare; outputs: Iesire; referenceOutputs?: Referinta };
export type Rezultat = { key: string; score: number | null; comment?: string };

// ---------------------------------------------------------------------------
// 1. Reguli pe rezultat
// ---------------------------------------------------------------------------

/** Orice numar din articol si din postare trebuie sa apara in surse. Prinde cifrele inventate. */
export function cifreDinSurse({ outputs, referenceOutputs }: Argumente): Rezultat {
  const permise = new Set(referenceOutputs?.cifre_din_surse ?? []);
  const straine = [...new Set(numere(`${outputs.articol}\n${outputs.postare}`))].filter((n) => !permise.has(n));
  return {
    key: "cifre_din_surse",
    score: straine.length === 0 ? 1 : 0,
    comment: straine.length === 0 ? "Toate cifrele apar in surse." : `Cifre care NU apar in surse: ${straine.join(", ")}`,
  };
}

/** Regula 1 din skill-ul seo. Pica daca writer-ul nu a vazut skill-ul. */
export function titluMax60({ outputs }: Argumente): Rezultat {
  const n = outputs.titlu.length;
  return { key: "titlu_max_60", score: n > 0 && n <= 60 ? 1 : 0, comment: `${n} caractere: «${outputs.titlu}»` };
}

export function linkedinMax3Fraze({ outputs }: Argumente): Rezultat {
  const fraze = outputs.postare.split(/[.!?]+(?:\s|$)/).filter((f) => f.trim()).length;
  return { key: "linkedin_max_3_fraze", score: fraze > 0 && fraze <= 3 ? 1 : 0, comment: `${fraze} fraze` };
}

// ---------------------------------------------------------------------------
// 2. Reguli pe traiectorie: CUM a ajuns la rezultat
// ---------------------------------------------------------------------------

/** cautaSurse intoarce deja tot ce e relevant; mai mult de 2 cautari = context si bani in plus. */
export function cautariPutine({ outputs }: Argumente): Rezultat {
  const n = outputs.apeluri.filter((a) => a.tool === "cautaSurse").length;
  return { key: "cautari_putine", score: n >= 1 && n <= 2 ? 1 : 0, comment: `${n} apeluri cautaSurse` };
}

/** Editorul cheama intai researcher-ul, apoi writer-ul. */
export function ordineCorecta({ outputs }: Argumente): Rezultat {
  const subagenti = outputs.apeluri.filter((a) => a.agent === "editor" && a.tool === "task").map((a) => String(a.args.subagent_type));
  const r = subagenti.indexOf("researcher");
  const w = subagenti.indexOf("writer");
  return { key: "ordine_corecta", score: r >= 0 && w > r ? 1 : 0, comment: subagenti.join(" -> ") || "niciun subagent" };
}

// ---------------------------------------------------------------------------
// 3. Judecatorul (un apel de model; vezi judecator.ts)
// ---------------------------------------------------------------------------

export async function relevanta({ inputs, outputs }: Argumente): Promise<Rezultat> {
  const nota = await judecaRelevanta(inputs.subiect, outputs.articol);
  return { key: "relevanta", score: nota.scor, comment: nota.motiv };
}

// ---------------------------------------------------------------------------
// Masuri (fara prag): le comparam intre experimente
// ---------------------------------------------------------------------------

export function costUsd({ outputs }: Argumente): Rezultat {
  return { key: "cost_usd", score: Number(outputs.cost_usd.toFixed(6)), comment: `${outputs.tokeni_input} tokeni input` };
}

/** Ce parte din input a venit din prompt caching, pe toata rularea. */
export function procentCache({ outputs }: Argumente): Rezultat {
  const p = outputs.tokeni_input ? outputs.tokeni_din_cache / outputs.tokeni_input : 0;
  return { key: "procent_cache", score: Number(p.toFixed(3)), comment: `${outputs.tokeni_din_cache} din ${outputs.tokeni_input} tokeni din cache` };
}

/**
 * Acelasi lucru, doar pentru editor. Media pe toata rularea ascunde problema:
 * researcher-ul si writer-ul prind cache, editorul nu. 0 aici = ceva din
 * promptul editorului se schimba la fiecare apel.
 */
export function cacheEditor({ outputs }: Argumente): Rezultat {
  const e = outputs.tokeni_pe_agent.editor ?? { input: 0, dinCache: 0 };
  const p = e.input ? e.dinCache / e.input : 0;
  return { key: "cache_editor", score: Number(p.toFixed(3)), comment: `${e.dinCache} din ${e.input} tokeni ai editorului din cache` };
}

export const EVALUATORI = [cifreDinSurse, titluMax60, linkedinMax3Fraze, cautariPutine, ordineCorecta, relevanta, costUsd, procentCache, cacheEditor];
