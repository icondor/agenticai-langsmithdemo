// lib/evaluari/tinta.ts
//
// ===========================================================================
// TINTA EVALUARII: o rulare a redactiei pentru un subiect
// ===========================================================================
//
// evaluate() din LangSmith cheama functia asta o data pentru fiecare exemplu
// din set. Intra { subiect }, iese tot ce vor sa verifice evaluatorii:
//
//   titlu, articol, postare   rezultatul vizibil
//   apeluri                   TRAIECTORIA: ce tools a chemat fiecare agent,
//                             in ordine (evaluatorii «cautari_putine», «ordine_corecta»)
//   consum                    tokeni, cati din cache, cost in dolari
//
// De ce intoarcem si traiectoria: doua rulari pot da acelasi articol, una cu
// o cautare, alta cu cinci. Din articol nu se vede diferenta; din factura da.

import { creeazaRedactia } from "../redactie/agent";
import { PROMPT_EDITOR_EVAL } from "../redactie/prompturi";
import { modelPrincipal, modelIeftin } from "../modele";
import { ColectorConsum } from "../consum";
import { CititorPasi, type ApelAgent } from "../pasi";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { Intrare } from "./set-date";

export type Iesire = {
  titlu: string;
  articol: string;
  postare: string;
  apeluri: ApelAgent[];
  /** Pe agent: editor, researcher, writer. Asa se vede CINE nu prinde cache. */
  tokeni_pe_agent: Record<string, { input: number; dinCache: number }>;
  tokeni_input: number;
  tokeni_din_cache: number;
  cost_usd: number;
};

type Stare = { messages?: { text: string }[]; files?: Record<string, { content: string | string[] }> };

/** Optional, pentru teste: alte modele. In evaluare: modelele din profil. */
export type ModeleTinta = { model?: BaseChatModel; modelIeftin?: BaseChatModel };

export async function ruleazaRedactia(intrare: Intrare, m: ModeleTinta = {}): Promise<Iesire> {
  const agent = creeazaRedactia({
    model: m.model ?? modelPrincipal(),
    modelIeftin: m.modelIeftin ?? modelIeftin(),
    systemPrompt: PROMPT_EDITOR_EVAL,
  });
  const colector = new ColectorConsum();
  const cititor = new CititorPasi("editor");
  let stare: Stare = {};

  const evenimente = (await agent.stream(
    { messages: [{ role: "user", content: intrare.subiect }] },
    { streamMode: ["updates", "values"], subgraphs: true, callbacks: [colector], recursionLimit: 100 },
  )) as AsyncIterable<[string[], string, unknown]>;
  for await (const [namespace, mode, chunk] of evenimente) {
    if (mode === "updates") cititor.pasi(namespace, chunk as Parameters<CititorPasi["pasi"]>[1]);
    else if (namespace.length === 0) stare = chunk as Stare;
  }

  const fisier = (cale: string) => {
    const c = stare.files?.[cale]?.content ?? "";
    return Array.isArray(c) ? c.join("\n") : c;
  };
  const articol = fisier("/articole/articol.md");
  const consum = colector.rezultat();
  return {
    // Titlul: primul rand al articolului («# ...»); daca lipseste, raspunsul editorului.
    titlu: (/^#\s+(.+)$/m.exec(articol)?.[1] ?? stare.messages?.at(-1)?.text ?? "").trim(),
    articol,
    postare: fisier("/articole/linkedin.md"),
    apeluri: cititor.apeluri,
    tokeni_pe_agent: cititor.tokeniPeAgent,
    tokeni_input: consum.reduce((s, c) => s + c.tokeniInput, 0),
    tokeni_din_cache: consum.reduce((s, c) => s + c.tokeniCacheCititi, 0),
    cost_usd: consum.reduce((s, c) => s + c.dolari, 0),
  };
}
