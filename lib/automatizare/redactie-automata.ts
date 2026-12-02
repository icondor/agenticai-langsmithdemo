// lib/automatizare/redactie-automata.ts
//
// ===========================================================================
// DEMO 3: redactia pornita de o nota, oprita inainte de publicare
// ===========================================================================
//
// Aceeasi redactie ca in demo1 (lib/redactie/agent.ts), plus trei piese:
//   tools: [publica]                  editorul poate propune publicarea
//   interruptOn: { publica: ... }     agentul se opreste INAINTE de publica
//   checkpointer: PostgresSaver       starea opririi sta in Postgres
//
// thread_id = cheia notei ("nota-42"). Aceeasi valoare e si cheia de
// idempotency (tabelul note) si cheia programarii. Un singur identificator
// leaga tot fluxul: webhook, agent, aprobare, programare, publicare.
//
// Agentul il cream la fiecare apel (e ieftin: doar compileaza graful).
// Starea NU e in obiectul agent, ci in Postgres; de aceea un agent nou,
// creat dupa un restart, reia exact de unde s-a oprit cel vechi.
//
// [+ Lab 17] Pentru LangSmith:
//   runId     ales de noi, salvat langa nota: pe el punem decizia omului
//   runName   numele trace-ului in lista (altfel «LangGraph»)
//   tags      varianta: filtrezi in LangSmith «v1» sau «v2»
//   metadata  cheia notei. thread_id ajunge singur in metadata (LangGraph il
//             copiaza din configurable), deci rularea initiala si reluarea
//             dupa aprobare apar impreuna, in tab-ul Threads.

import { randomUUID } from "node:crypto";
import { Command } from "@langchain/langgraph";
import { creeazaRedactia } from "../redactie/agent";
import { PROMPT_EDITOR_AUTOMAT } from "../redactie/prompturi";
import { modelPrincipal, modelIeftin } from "../modele";
import { checkpointer } from "./checkpointer";
import { publica } from "./publica";
import { seteazaStatusNota, preiaPentruDecizie, inregistreazaDecizia, seteazaRunId, runIdNota } from "./note";
import { trimiteFeedbackOm } from "../evaluari/feedback";
import { varianta } from "../varianta";
import type { BaseCheckpointSaver, StateSnapshot } from "@langchain/langgraph";

/** Optional, pentru teste: alt checkpointer si alte modele. In aplicatie: implicitele. */
export type Dependente = {
  checkpointer?: BaseCheckpointSaver;
  model?: Parameters<typeof creeazaRedactia>[0]["model"];
  modelIeftin?: Parameters<typeof creeazaRedactia>[0]["modelIeftin"];
};

export function redactiaAutomata(d: Dependente = {}) {
  return creeazaRedactia({
    model: d.model ?? modelPrincipal(),
    modelIeftin: d.modelIeftin ?? modelIeftin(),
    systemPrompt: PROMPT_EDITOR_AUTOMAT,
    tools: [publica],
    interruptOn: { publica: { allowedDecisions: ["approve", "edit", "reject"] } },
    checkpointer: d.checkpointer ?? checkpointer(),
  });
}

const config = (cheie: string, runName: string) => ({
  configurable: { thread_id: cheie },
  recursionLimit: 100,
  runName,
  tags: [varianta()],
  metadata: { cheie, varianta: varianta() },
});

/** Rezultatul unui invoke are __interrupt__ cand agentul s-a oprit si asteapta un om. */
function sAOprit(rezultat: unknown): boolean {
  const intreruperi = (rezultat as { __interrupt__?: unknown[] }).__interrupt__;
  return Array.isArray(intreruperi) && intreruperi.length > 0;
}

/**
 * Pornita de webhook, dupa ce raspunsul 202 a plecat. Ruleaza agentul pana se
 * opreste (asteapta aprobare) sau termina, si noteaza statusul in baza.
 */
export async function ruleazaNota(cheie: string, text: string, d: Dependente = {}) {
  try {
    const runId = randomUUID();
    await seteazaRunId(cheie, runId);
    const rezultat = await redactiaAutomata(d).invoke(
      { messages: [{ role: "user", content: `Nota de lansare noua (${cheie}). Scrie articolul si postarea LinkedIn, apoi propune publicarea.\n\n${text}` }] },
      { ...config(cheie, "redactie-nota"), runId },
    );
    await seteazaStatusNota(cheie, sAOprit(rezultat) ? "asteapta_aprobare" : "gata");
  } catch (e) {
    await seteazaStatusNota(cheie, "esuat", e instanceof Error ? e.message : String(e));
  }
}

export type Propunere = { titlu: string; articol: string; postare: string };

/**
 * Ce asteapta aprobare: argumentele tool call-ului oprit (titlul) si
 * fisierele din state. Le citim cu getState, ca in Lab 13.
 *
 * Valoarea unei intreruperi puse de interruptOn are forma:
 *   { actionRequests: [{ name: "publica", args: { titlu }, description }], reviewConfigs: [...] }
 */
export async function propunerea(cheie: string, d: Dependente = {}): Promise<Propunere | null> {
  // Tipul lui getState iese «never» din tipurile DeepAgent (1.15.1); il fixam
  // la StateSnapshot din LangGraph, care e forma reala.
  const stare = (await redactiaAutomata(d).getState({ configurable: { thread_id: cheie } })) as StateSnapshot;
  const cerere = stare.tasks.flatMap((t) => t.interrupts).at(0)?.value as { actionRequests?: { name: string; args: { titlu?: string } }[] } | undefined;
  const actiune = cerere?.actionRequests?.find((a) => a.name === "publica");
  if (!actiune) return null;
  const fisiere = (stare.values as { files?: Record<string, { content: string | string[] }> }).files ?? {};
  const text = (cale: string) => {
    const c = fisiere[cale]?.content ?? "";
    return Array.isArray(c) ? c.join("\n") : c;
  };
  return { titlu: actiune.args.titlu ?? "", articol: text("/articole/articol.md"), postare: text("/articole/linkedin.md") };
}

export type Decizie =
  | { decizie: "approve" }
  | { decizie: "edit"; titlu: string }
  | { decizie: "reject"; motiv: string };

/**
 * Omul a decis. Reluam agentul cu acelasi thread_id si un Command de resume
 * (ca in Lab 13). Forma raspunsului: o lista de decizii, cate una pentru
 * fiecare tool call oprit (aici unul singur, publica).
 *   approve  publica exact ce a propus agentul
 *   edit     publica cu argumentele omului (alt titlu)
 *   reject   nu publica; motivul ajunge la agent, care poate reveni cu alta varianta
 */
export async function decide(cheie: string, d: Decizie, cine = "trainer", dep: Dependente = {}): Promise<"reluat" | "nu asteapta aprobare"> {
  // Un dublu-click nu reia agentul de doua ori (vezi preiaPentruDecizie).
  if (!(await preiaPentruDecizie(cheie))) return "nu asteapta aprobare";

  await inregistreazaDecizia({
    cheie,
    decizie: d.decizie,
    titlu: d.decizie === "edit" ? d.titlu : undefined,
    motiv: d.decizie === "reject" ? d.motiv : undefined,
    cine,
  });
  // [+ Lab 17] Decizia omului, ca feedback pe rularea care a produs propunerea.
  await trimiteFeedbackOm(await runIdNota(cheie), d);

  const decizie =
    d.decizie === "approve"
      ? { type: "approve" as const }
      : d.decizie === "edit"
        ? { type: "edit" as const, editedAction: { name: "publica", args: { titlu: d.titlu } } }
        : { type: "reject" as const, message: d.motiv };

  try {
    const rezultat = await redactiaAutomata(dep).invoke(new Command({ resume: { decisions: [decizie] } }), config(cheie, "redactie-decizie"));
    await seteazaStatusNota(cheie, sAOprit(rezultat) ? "asteapta_aprobare" : "gata");
  } catch (e) {
    await seteazaStatusNota(cheie, "esuat", e instanceof Error ? e.message : String(e));
  }
  return "reluat";
}
