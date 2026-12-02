// app/api/redactie/route.ts
//
// ===========================================================================
// DEMO 1: redactia (editor + researcher + writer), live in pagina
// ===========================================================================
//
//   POST { subiect, permitePublicat }   raspuns SSE (lib/sse.ts)
//
// permitePublicat (bifa din pagina): scoate interdictia pe /publicat/, ca sa
// se vada contrastul: fara regula, promptul castiga si fisierul se scrie.
//
// Diferenta fata de Lab 15: stream cu subgraphs: true, ca sa vedem si pasii
// din subagenti (lib/pasi.ts), si un callback care numara tokenii pe model,
// inclusiv in subagenti (lib/consum.ts).

import { NextRequest } from "next/server";
import { z } from "zod";
import { creeazaRedactia, PERMISIUNI, PERMISIUNI_FARA_PUBLICAT } from "@/lib/redactie/agent";
import { PROMPT_EDITOR_DEMO1 } from "@/lib/redactie/prompturi";
import { modelPrincipal, modelIeftin } from "@/lib/modele";
import { ColectorConsum } from "@/lib/consum";
import { CititorPasi } from "@/lib/pasi";
import { fisiereDinState } from "@/lib/fisiere";
import { raspunsSse } from "@/lib/sse";
import { varianta } from "@/lib/varianta";
import type { Eveniment } from "@/lib/evenimente";

export const runtime = "nodejs";

const Cerere = z.object({ subiect: z.string().min(3), permitePublicat: z.boolean().default(false) });

type Stare = { messages?: { text: string }[]; files?: Record<string, { content: string | string[] }> };

export async function POST(request: NextRequest) {
  const corp = Cerere.safeParse(await request.json().catch(() => null));
  if (!corp.success) return Response.json({ error: "Cerere invalida" }, { status: 400 });

  return raspunsSse<Eveniment>(async (emite) => {
    const agent = creeazaRedactia({
      model: modelPrincipal(),
      modelIeftin: modelIeftin(),
      systemPrompt: PROMPT_EDITOR_DEMO1,
      permisiuni: corp.data.permitePublicat ? PERMISIUNI_FARA_PUBLICAT : PERMISIUNI,
    });
    const colector = new ColectorConsum();
    const cititor = new CititorPasi("editor");
    let ultimaStare: Stare = {};
    let fisiereAnterioare = "";
    // [+ Lab 17] Cum gasesti rularea in LangSmith: nume, etichete, metadata.
    // Tipurile din createDeepAgent nu listeaza runName, dar LangGraph il
    // foloseste (e din RunnableConfig); de aceea il dam printr-un obiect separat.
    const tracing = { runName: "redactie-demo1", tags: [varianta()], metadata: { subiect: corp.data.subiect } };

    const evenimente = (await agent.stream(
      { messages: [{ role: "user", content: `Scrie articolul de blog si postarea LinkedIn. Subiect: ${corp.data.subiect}` }] },
      { streamMode: ["updates", "values"], subgraphs: true, callbacks: [colector], recursionLimit: 100, ...tracing },
    )) as AsyncIterable<[string[], string, unknown]>;

    for await (const [namespace, mode, chunk] of evenimente) {
      if (mode === "updates") {
        for (const pas of cititor.pasi(namespace, chunk as Parameters<CititorPasi["pasi"]>[1])) emite({ tip: "pas", pas });
        continue;
      }
      // "values" vin si din subagenti; fisierele comune le citim din state-ul editorului.
      if (namespace.length > 0) continue;
      ultimaStare = chunk as Stare;
      const fisiere = fisiereDinState(ultimaStare.files);
      const cheie = JSON.stringify(fisiere);
      if (cheie !== fisiereAnterioare) {
        fisiereAnterioare = cheie;
        emite({ tip: "fisiere", fisiere });
      }
    }

    emite({ tip: "gata", raspuns: ultimaStare.messages?.at(-1)?.text ?? "", consum: colector.rezultat() });
  });
}
