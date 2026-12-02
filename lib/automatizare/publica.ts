// lib/automatizare/publica.ts
//
// ===========================================================================
// TOOL-UL publica: singura cale spre publicare
// ===========================================================================
//
// Editorul il cheama cu un singur argument: titlul. Textele NU trec prin
// argumente: tool-ul le citeste din fisierele comune, din state
// (/articole/articol.md si /articole/linkedin.md). Doua avantaje:
//   - editorul nu rescrie tot articolul in tool call (tokeni de output economisiti);
//   - omul care aproba vede exact fisierele scrise de writer.
//
// Tool-ul nu publica imediat: PROGRAMEAZA (un rand in tabelul programari).
// Cron-ul publica. Si, inainte de el, interruptOn opreste agentul: un om
// aproba, editeaza titlul sau respinge (lib/automatizare/redactie-automata.ts).
//
// ToolRuntime (al doilea argument al functiei) da acces la:
//   runtime.state                    state-ul agentului, cu files
//   runtime.configurable.thread_id   id-ul rularii = cheia notei ("nota-42")

import { tool, type ToolRuntime } from "langchain";
import { z } from "zod";
import { programeaza } from "./programari";

type FisierDinState = { content: string | string[] };
type StareCuFisiere = { files?: Record<string, FisierDinState> };

/** Continutul unui fisier din state; string sau lista de linii (vezi lib/fisiere.ts). */
function textFisier(stare: StareCuFisiere, cale: string): string {
  const f = stare.files?.[cale];
  if (!f) return "";
  return Array.isArray(f.content) ? f.content.join("\n") : f.content;
}

export const publica = tool(
  async ({ titlu }, runtime: ToolRuntime) => {
    const cheie = String(runtime.configurable?.thread_id ?? "");
    const stare = runtime.state as StareCuFisiere;
    const articol = textFisier(stare, "/articole/articol.md");
    const postare = textFisier(stare, "/articole/linkedin.md");
    if (!cheie) return "Eroare: lipseste thread_id; publicarea are nevoie de cheia notei.";
    if (!articol) return "Eroare: /articole/articol.md nu exista. Cere writer-ului articolul inainte de publicare.";

    const rezultat = await programeaza({ cheie, titlu, articol, postare });
    return rezultat === "programat" ? `Programat pentru publicare: «${titlu}» (${cheie}).` : `Deja programat: ${cheie}. Nu am programat a doua oara.`;
  },
  {
    name: "publica",
    description: "Programeaza publicarea articolului din /articole/articol.md si a postarii din /articole/linkedin.md. Un om aproba inainte ca tool-ul sa ruleze.",
    schema: z.object({ titlu: z.string().describe("Titlul articolului, cel mult 60 de caractere") }),
  },
);
