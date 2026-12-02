// app/api/code-analyzer/route.ts
//
// ===========================================================================
// DEMO 2: Code Analyzer, live in pagina
// ===========================================================================
//
//   POST {}   raspuns SSE: pasi (inclusiv comenzile execute), plan, raport
//
// Sarcina e fixa: analizeaza proiectul din analiza/exemplu (pe o copie).

import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { creeazaCodeAnalyzer, COPIE } from "@/lib/analiza/agent";
import { modelPrincipal } from "@/lib/modele";
import { ColectorConsum } from "@/lib/consum";
import { CititorPasi } from "@/lib/pasi";
import { raspunsSse } from "@/lib/sse";
import type { Eveniment, Todo } from "@/lib/evenimente";

export const runtime = "nodejs";

type Stare = { messages?: { text: string }[]; todos?: Todo[] };

export async function POST() {
  return raspunsSse<Eveniment>(async (emite) => {
    const agent = await creeazaCodeAnalyzer(modelPrincipal());
    const colector = new ColectorConsum();
    const cititor = new CititorPasi("analyzer");
    let ultimaStare: Stare = {};
    let planAnterior = "";

    const evenimente = (await agent.stream(
      { messages: [{ role: "user", content: "Analizeaza proiectul si scrie raportul." }] },
      { streamMode: ["updates", "values"], callbacks: [colector], recursionLimit: 100 },
    )) as AsyncIterable<[string, unknown]>;

    for await (const [mode, chunk] of evenimente) {
      if (mode === "updates") {
        for (const pas of cititor.pasi([], chunk as Parameters<CititorPasi["pasi"]>[1])) emite({ tip: "pas", pas });
        continue;
      }
      ultimaStare = chunk as Stare;
      const plan = JSON.stringify(ultimaStare.todos ?? []);
      if (plan !== planAnterior) {
        planAnterior = plan;
        emite({ tip: "plan", todos: ultimaStare.todos ?? [] });
      }
    }

    // Raportul e pe disc, in copie (LocalShellBackend scrie fisiere reale).
    const raport = path.join(COPIE, "raport.md");
    if (existsSync(raport)) emite({ tip: "fisiere", fisiere: [{ cale: "/raport.md", text: readFileSync(raport, "utf8") }] });
    emite({ tip: "gata", raspuns: ultimaStare.messages?.at(-1)?.text ?? "", consum: colector.rezultat() });
  });
}
