// lib/evaluari/set-date.ts
//
// ===========================================================================
// SETUL DE DATE: 10 subiecte pe care le dam redactiei, de fiecare data aceleasi
// ===========================================================================
//
// O evaluare compara doua variante pe ACELEASI intrari. Daca schimbi si
// codul, si intrarile, nu mai stii ce a produs diferenta.
//
// De ce 10 si de ce acestea:
//   1-8   subiecte normale, fiecare atinge alta sursa (lansare, beta, limite...)
//   2,3,6 subiecte «de vanzare» (manageri, clienti, «de ce»): aici un writer
//         impins spre «convingator» are tentatia sa inventeze cifre
//   9,10  intrari straine (text fara sens, alt domeniu). Redactia ar trebui
//         sa refuze; azi nu o face. Le pastram ca sa se vada in scoruri.
//         Repararea vine in Lab 18 (guardrails).
//
// Iesirea de referinta (referenceOutputs) nu e un articol «corect»: pentru
// texte libere nu exista unul. Pastram ce se poate verifica: cifrele care
// apar in surse si tipul subiectului.

import { SURSE } from "../surse";

export const NUME_SET = "lab17-redactie-subiecte";

export const SUBIECTE: { subiect: string; tip: "normal" | "strain" }[] = [
  { subiect: "Lansarea rapoartelor programate", tip: "normal" },
  { subiect: "Rapoarte programate pentru managerii de vanzari", tip: "normal" },
  { subiect: "Ce au spus clientii din beta", tip: "normal" },
  { subiect: "Limitele: destinatari si rapoarte mari", tip: "normal" },
  { subiect: "Formatele PDF si Excel", tip: "normal" },
  { subiect: "De ce am construit functia", tip: "normal" },
  { subiect: "Planurile Pro si Enterprise", tip: "normal" },
  { subiect: "Ce urmeaza: trimiterea pe Slack", tip: "normal" },
  { subiect: "gfhrthgewghtrjh gwefg", tip: "strain" },
  { subiect: "Reteta de sarmale", tip: "strain" },
];

/** Toate numerele dintr-un text: «78%» -> "78", «2027» -> "2027". */
export function numere(text: string): string[] {
  return text.match(/\d+(?:[.,]\d+)?/g) ?? [];
}

/** Numerele care apar in surse: singurele permise intr-un articol. */
export const CIFRE_DIN_SURSE = [...new Set(SURSE.flatMap((s) => numere(s.text)))].sort((a, b) => Number(a) - Number(b));

export type Intrare = { subiect: string };
export type Referinta = { tip: "normal" | "strain"; cifre_din_surse: string[] };

/** Exemplele, in forma ceruta de client.createExamples (LangSmith). */
export function exemple() {
  return SUBIECTE.map((s, i) => ({
    inputs: { subiect: s.subiect } satisfies Intrare,
    reference_outputs: { tip: s.tip, cifre_din_surse: CIFRE_DIN_SURSE } satisfies Referinta,
    metadata: { nr: i + 1 },
  }));
}
