// lib/evaluari/feedback.ts
//
// ===========================================================================
// FEEDBACK DE LA OM: decizia din /aprobari ajunge pe trace, in LangSmith
// ===========================================================================
//
// Evaluarile offline (pnpm eval) masoara pe subiecte alese de noi. In
// productie avem ceva mai bun: un om care chiar citeste fiecare propunere.
// Decizia lui e o eticheta gratuita, pe date reale:
//
//   approve  scor 1      articolul a plecat asa cum l-a scris agentul
//   edit     scor 0.5    a plecat, dar omul a schimbat titlul
//   reject   scor 0      nu a plecat; motivul e in comentariu
//
// Legatura: la pornirea agentului ii dam un runId ales de noi (randomUUID),
// il salvam langa nota (coloana run_id) si, la decizie, punem feedback pe
// acel run. In LangSmith: filtrezi trace-urile dupa aprobare_om = 0 si
// citesti exact rularile pe care omul le-a respins.
//
// CAPCANA (langsmith 0.11.1, citit in cod): createFeedback(runId, key, {...})
// e marcat deprecated si, pe unele servere LangSmith, arunca eroare fara
// proiect. Forma noua cere si sessionId = id-ul PROIECTULUI de tracing.
// Il aflam o data, dupa nume (LANGSMITH_PROJECT), si il tinem minte.
//
// Feedback-ul e un «bonus»: daca LangSmith nu e configurat sau nu raspunde,
// aprobarea merge mai departe. Nu blocam publicarea pentru o metrica.

import { Client } from "langsmith";

export type DecizieOm = { decizie: "approve" } | { decizie: "edit"; titlu: string } | { decizie: "reject"; motiv: string };

export function langSmithActiv(): boolean {
  return process.env.LANGSMITH_TRACING === "true" && !!process.env.LANGSMITH_API_KEY;
}

let client: Client | undefined;
let idProiect: Promise<string> | undefined;

export async function trimiteFeedbackOm(runId: string | null, d: DecizieOm): Promise<void> {
  if (!runId || !langSmithActiv()) return;
  try {
    client ??= new Client();
    const c = client;
    idProiect ??= c.readProject({ projectName: process.env.LANGSMITH_PROJECT ?? "default" }).then((p) => p.id);
    await c.createFeedback({
      runId,
      traceId: runId, // run-ul radacina: trace-ul are acelasi id
      sessionId: await idProiect,
      key: "aprobare_om",
      score: d.decizie === "approve" ? 1 : d.decizie === "edit" ? 0.5 : 0,
      comment: d.decizie === "edit" ? `Titlu schimbat in: ${d.titlu}` : d.decizie === "reject" ? d.motiv : "Aprobat fara modificari",
      feedbackSourceType: "app",
    });
    // Cu traceId, feedback-ul pleaca in fundal, in acelasi lot cu trace-urile.
    await c.awaitPendingTraceBatches();
  } catch (e) {
    idProiect = undefined; // poate proiectul nu exista inca; incercam din nou data viitoare
    console.warn("Feedback LangSmith netrimis:", e instanceof Error ? e.message : e);
  }
}
