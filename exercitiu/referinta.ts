// exercitiu/referinta.ts
//
// ===========================================================================
// REZOLVAREA TEMEI: fact-checker-ul care poate doar citi
// ===========================================================================
//
// Uitati-va abia dupa ce ati incercat. E verificata in pnpm verifica (A4).

import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { SubAgent } from "deepagents";
import { cautaSurse } from "../lib/surse";
import { creeazaRedactia, subagentiRedactie } from "../lib/redactie/agent";
import { PROMPT_EDITOR_DEMO1 } from "../lib/redactie/prompturi";

const PROMPT_FACT_CHECKER = `Esti fact-checker-ul redactiei.
Citesti /articole/articol.md. Pentru fiecare cifra din articol, cauti sursa cu cautaSurse.
Raspunsul tau final: lista cifrelor, fiecare cu id-ul sursei, sau «FARA SURSA».
Nu modifici niciun fisier.`;

// TODO 1 + TODO 3: subagentul, cu permissions doar de citire.
export const factChecker: SubAgent = {
  name: "fact-checker",
  description: "Dupa ce writer-ul a scris articolul si inainte de publicare: verifica fiecare cifra din /articole/articol.md fata de surse. Nu modifica nimic.",
  systemPrompt: PROMPT_FACT_CHECKER,
  tools: [cautaSurse],
  // Prima regula care se potriveste decide: scrierea e interzisa peste tot,
  // citirea e permisa peste tot. Ordinea dintre ele nu conteaza aici, pentru
  // ca se refera la operatii diferite.
  // Aceste reguli INLOCUIESC regulile editorului pentru fact-checker (nu se
  // adauga la ele). Aici e bine asa: «deny write /**» le acopera pe toate.
  permissions: [
    { operations: ["write"], paths: ["/**"], mode: "deny" },
    { operations: ["read"], paths: ["/**"], mode: "allow" },
  ],
};

// TODO 2: pasul nou in promptul editorului.
export const PROMPT_EDITOR_CU_FACT_CHECKER = PROMPT_EDITOR_DEMO1.replace(
  "3. Citeste /articole/articol.md",
  "3. Cere fact-checker-ului sa verifice /articole/articol.md.\n3b. Citeste /articole/articol.md",
);

export function creeazaRedactiaCuFactChecker(model: BaseChatModel, modelIeftin: BaseChatModel) {
  return creeazaRedactia({
    model,
    modelIeftin,
    systemPrompt: PROMPT_EDITOR_CU_FACT_CHECKER,
    subagenti: [...subagentiRedactie(modelIeftin), factChecker],
  });
}
