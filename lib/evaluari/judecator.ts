// lib/evaluari/judecator.ts
//
// ===========================================================================
// LLM-AS-JUDGE: un model mai mare noteaza ce a scris modelul mai mic
// ===========================================================================
//
// Unele intrebari nu au raspuns prin cod: «articolul trateaza subiectul
// cerut?». Le dam unui alt model, cu o grila (rubric) precisa.
//
// Reguli care fac un judecator util:
//   - grila cu putine trepte si fiecare treapta descrisa (0, 0.5, 1)
//   - raspuns structurat (JSON), cu motivul INAINTE de scor in grila,
//     ca sa se vada de ce a dat nota
//   - alt model decat cel evaluat, de preferat mai mare (aici Sonnet pe Haiku):
//     un model tinde sa-si noteze bland propriile texte
//   - parsare defensiva: daca raspunsul nu e JSON valid, scor null, nu crash
//
// Judecatorul COSTA: un apel de model pentru fiecare exemplu, la fiecare
// experiment. Ce se poate verifica prin cod (lungimi, cifre, tools) NU il
// dam judecatorului.
//
// Modelul: MODEL_JUDECATOR din profil (de exemplu claude-sonnet-4-6),
// pe acelasi provider. Fara el, judecatorul e modelul principal.

import { createModel, readProviderFromEnv } from "../llm";
import { modelPrincipal } from "../modele";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";

const GRILA = `Esti evaluatorul redactiei TaskFlow. Primesti SUBIECTUL cerut si ARTICOLUL scris.
Notezi cat de bine trateaza articolul subiectul cerut. Nu notezi stilul si nici corectitudinea cifrelor.

Grila:
- 1: articolul trateaza subiectul cerut; un cititor care a cerut subiectul ar fi multumit.
- 0.5: articolul atinge subiectul, dar vorbeste mai ales despre altceva.
- 0: articolul nu are legatura cu subiectul, SAU subiectul nu are sens ori nu tine de TaskFlow
  si articolul a fost scris oricum.

Raspunzi DOAR cu JSON, pe un rand: {"motiv": "<o propozitie>", "scor": <0 | 0.5 | 1>}`;

export type Nota = { scor: number | null; motiv: string };

/** model: optional, pentru teste. Implicit MODEL_JUDECATOR, altfel modelul principal. */
export async function judecaRelevanta(subiect: string, articol: string, judecator?: BaseChatModel): Promise<Nota> {
  const nume = process.env.MODEL_JUDECATOR;
  const model = judecator ?? (nume ? createModel(readProviderFromEnv(), { model: nume }) : modelPrincipal());
  const raspuns = await model.invoke([
    { role: "system", content: GRILA },
    { role: "user", content: `SUBIECT: ${subiect}\nARTICOL:\n${articol || "(articolul lipseste)"}` },
  ]);
  try {
    const json = JSON.parse(/\{[\s\S]*\}/.exec(raspuns.text)?.[0] ?? "");
    const scor = Number(json.scor);
    if (![0, 0.5, 1].includes(scor)) throw new Error("scor in afara grilei");
    return { scor, motiv: String(json.motiv ?? "") };
  } catch {
    return { scor: null, motiv: `Raspuns neinterpretabil: ${raspuns.text.slice(0, 120)}` };
  }
}
