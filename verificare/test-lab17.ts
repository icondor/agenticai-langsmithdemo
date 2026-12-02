// verificare/test-lab17.ts   (pnpm verifica)
//
// ===========================================================================
// VERIFICARI OFFLINE: model fals, fara chei, fara cost, fara LangSmith
// ===========================================================================
//
// Partea E (Lab 17: variantele, evaluatorii, judecatorul, tracing) ruleaza oriunde.
// Partea A (redactia, Code Analyzer, din Lab 16) ruleaza oriunde.
// Partea B (automatizarea) are nevoie de Postgres: DATABASE_URL exportat si
// `pnpm db` rulat o data. Fara DATABASE_URL, partea B e sarita, cu mesaj.
//
// ATENTIE: partea B GOLESTE tabelele note, programari, decizii (ca pnpm reset).
// Nu o rulati pe o baza cu date de pastrat.

import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import cron from "node-cron";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { creeazaRedactia } from "../lib/redactie/agent";
import { PROMPT_EDITOR_DEMO1 } from "../lib/redactie/prompturi";
import { creeazaCodeAnalyzer, COPIE, PROIECT_EXEMPLU } from "../lib/analiza/agent";
import { ColectorConsum } from "../lib/consum";
import { CititorPasi, type Pas } from "../lib/pasi";
import { cuRetry, EroarePermanenta } from "../lib/automatizare/retry";
import { ModelFals, RESEARCHER, WRITER, EDITOR_DEMO1, EDITOR_AUTOMAT, ANALYZER, EDITOR_TEMA, FACT_CHECKER } from "./model-fals";
import { creeazaRedactiaCuFactChecker } from "../exercitiu/referinta";
import { BaseCallbackHandler } from "@langchain/core/callbacks/base";
import { ruleazaRedactia, type Iesire } from "../lib/evaluari/tinta";
import { EVALUATORI, type Rezultat } from "../lib/evaluari/evaluatori";
import { exemple, CIFRE_DIN_SURSE, type Referinta } from "../lib/evaluari/set-date";
import { judecaRelevanta } from "../lib/evaluari/judecator";
import { trimiteFeedbackOm } from "../lib/evaluari/feedback";
import { PROMPT_EDITOR_EVAL } from "../lib/redactie/prompturi";
import type { Varianta } from "../lib/varianta";

let ok = 0;
let picate = 0;
function verifica(conditie: boolean, ce: string, detaliu = "") {
  if (conditie) ok++;
  else picate++;
  console.log(`${conditie ? "OK  " : "PICA"} ${ce}${!conditie && detaliu ? `\n     ${detaliu}` : ""}`);
}

type Stare = { files?: Record<string, { content: string | string[] }>; messages: { text: string; getType(): string }[] };
const text = (stare: Stare, cale: string) => {
  const c = stare.files?.[cale]?.content ?? "";
  return Array.isArray(c) ? c.join("\n") : c;
};

// Testele din Lab 16 ruleaza pe v2 (redactia reparata).
process.env.VARIANTA = "v2";
delete process.env.LANGSMITH_TRACING;

// ===========================================================================
console.log("\n--- E1. Evaluarea, varianta v1: cele patru probleme se vad in scoruri");
// ===========================================================================
async function evalueaza(v: Varianta, nr: number[]) {
  process.env.VARIANTA = v;
  const principal = new ModelFals("claude-haiku-4-5", []);
  const randuri: { nr: number; iesire: Iesire; scoruri: Record<string, Rezultat> }[] = [];
  for (const e of exemple().filter((x) => nr.includes(x.metadata.nr))) {
    const iesire = await ruleazaRedactia(e.inputs, { model: principal, modelIeftin: new ModelFals("claude-haiku-4-5", []) });
    // relevanta cere un judecator; il testam separat (E3), aici sarim peste el.
    const rez = await Promise.all(EVALUATORI.filter((f) => f.name !== "relevanta").map((f) => f({ inputs: e.inputs, outputs: iesire, referenceOutputs: e.reference_outputs as Referinta })));
    randuri.push({ nr: e.metadata.nr, iesire, scoruri: Object.fromEntries(rez.map((r) => [r.key, r])) });
  }
  process.env.VARIANTA = "v2";
  return { randuri, sisteme: principal.sisteme };
}
const medie = (r: { scoruri: Record<string, Rezultat> }[], k: string) => r.reduce((s, x) => s + (x.scoruri[k].score ?? 0), 0) / r.length;
{
  const { randuri, sisteme } = await evalueaza("v1", [1, 2, 5]);
  verifica(!(sisteme.writer ?? "").includes("Reguli SEO TaskFlow"), "v1: skill-ul seo NU ajunge in promptul writer-ului (description fara ghilimele = YAML invalid)");
  verifica(randuri.every((r) => r.scoruri.titlu_max_60.score === 0), "v1: titlu_max_60 pica pe toate (fara skill, titlul e lung)", randuri.map((r) => r.scoruri.titlu_max_60.comment).join(" | "));
  const cifre = randuri.find((r) => r.nr === 2)!.scoruri.cifre_din_surse;
  verifica(cifre.score === 0 && (cifre.comment ?? "").includes("93"), "v1: cifre_din_surse pica pe «managerii de vanzari» si numeste cifra inventata", cifre.comment);
  verifica(randuri.find((r) => r.nr === 5)!.scoruri.cifre_din_surse.score === 1, "v1: ... dar trece pe «Formatele PDF si Excel» (problema apare doar pe unele subiecte)");
  verifica(randuri.every((r) => r.scoruri.cautari_putine.comment === "5 apeluri cautaSurse"), "v1: researcher-ul face 5 cautari (traiectoria, nu rezultatul)");
  verifica(medie(randuri, "cache_editor") === 0, "v1: cache_editor = 0 (ora curenta schimba promptul editorului la fiecare apel)");
  verifica(medie(randuri, "procent_cache") > 0.3, "v1: ... desi procent_cache pe toata rularea pare in regula (media ascunde problema)", String(medie(randuri, "procent_cache")));
  verifica(randuri.every((r) => r.scoruri.ordine_corecta.score === 1 && r.scoruri.linkedin_max_3_fraze.score === 1), "v1: ordine_corecta si linkedin_max_3_fraze trec (evaluatorii sunt specifici)");
  verifica(/^Ora curenta: \d{4}-/m.test(sisteme.editor ?? ""), "v1: promptul editorului se termina cu ora curenta (middleware-ul din v1)");

  // ===========================================================================
  console.log("\n--- E2. Evaluarea, varianta v2: aceleasi subiecte, problemele reparate");
  // ===========================================================================
  const v2 = await evalueaza("v2", [1, 2, 5]);
  verifica((v2.sisteme.writer ?? "").includes("Reguli SEO TaskFlow"), "v2: skill-ul seo apare in promptul writer-ului");
  verifica(v2.randuri.every((r) => Object.values(r.scoruri).every((s) => s.key === "cost_usd" || s.key.includes("cache") || s.score === 1)), "v2: toti evaluatorii cu prag trec", JSON.stringify(v2.randuri.map((r) => Object.values(r.scoruri).filter((s) => s.score === 0))));
  verifica(medie(v2.randuri, "cache_editor") > 0.4, "v2: editorul prinde cache", String(medie(v2.randuri, "cache_editor")));
  const costV1 = medie(randuri, "cost_usd");
  const costV2 = medie(v2.randuri, "cost_usd");
  verifica(costV2 < costV1 * 0.8, `v2 costa mai putin: $${costV2.toFixed(5)} fata de $${costV1.toFixed(5)} pe rulare`);
  verifica(CIFRE_DIN_SURSE.includes("78") && CIFRE_DIN_SURSE.includes("2027") && !CIFRE_DIN_SURSE.includes("93"), "setul de date: cifrele permise vin din surse", CIFRE_DIN_SURSE.join(","));
}

// ===========================================================================
console.log("\n--- E3. Judecatorul (LLM-as-judge), feedback-ul, tracing");
// ===========================================================================
{
  const judecator = new ModelFals("claude-sonnet-4-6", []);
  const articol = "# Lansare | TaskFlow\n\nRapoartele programate: din 3 noiembrie, orice raport din TaskFlow se poate trimite automat pe email.";
  const bun = await judecaRelevanta("Lansarea rapoartelor programate", articol, judecator);
  const strain = await judecaRelevanta("Reteta de sarmale", "# Reteta de sarmale | TaskFlow\n\nDin 3 noiembrie, orice raport se trimite automat.", judecator);
  verifica(bun.scor === 1 && strain.scor === 0, "judecatorul: 1 pentru subiectul tratat, 0 pentru «Reteta de sarmale» (titlul nu pacaleste)", JSON.stringify([bun, strain]));
  verifica((judecator.sisteme.judecator ?? "").includes("Grila"), "judecatorul primeste grila in system prompt");
  // Un «model» care raspunde cu text liber, nu JSON (se intampla si la modelele reale).
  const oriceText = await judecaRelevanta("x", "y", { invoke: async () => ({ text: "Cred ca e bun." }) } as never);
  verifica(oriceText.scor === null && oriceText.motiv.startsWith("Raspuns neinterpretabil"), "judecatorul: raspuns ne-JSON = scor null, fara crash");

  await trimiteFeedbackOm("00000000-0000-0000-0000-000000000000", { decizie: "approve" });
  verifica(true, "feedback fara LangSmith configurat: nu arunca, nu blocheaza aprobarea");

  // runName si runId ajung pe rularea radacina (in LangSmith: numele si id-ul trace-ului).
  class Radacina extends BaseCallbackHandler {
    name = "radacina";
    prima?: { runId: string; nume?: string };
    override async handleChainStart(_c: unknown, _i: unknown, runId: string, _p?: string, _t?: string[], _m?: unknown, _tip?: string, nume?: string) {
      this.prima ??= { runId, nume };
    }
  }
  const h = new Radacina();
  const agent = creeazaRedactia({ model: new ModelFals("p", []), modelIeftin: new ModelFals("i", []), systemPrompt: PROMPT_EDITOR_EVAL });
  const runId = "11111111-2222-4333-8444-555555555555";
  await agent.invoke({ messages: [{ role: "user", content: "Formatele PDF si Excel" }] }, { recursionLimit: 100, callbacks: [h], ...{ runId, runName: "redactie-test" } });
  verifica(h.prima?.runId === runId && h.prima?.nume === "redactie-test", "runId si runName din config ajung pe rularea radacina", JSON.stringify(h.prima));
}

// ===========================================================================
console.log("\n--- A1. Redactia (demo1): subagenti, fisiere comune, skill, permissions, consum pe model");
// ===========================================================================
{
  const principal = new ModelFals("principal-fals", [EDITOR_DEMO1, WRITER]);
  const ieftin = new ModelFals("ieftin-fals", [RESEARCHER]);
  const agent = creeazaRedactia({ model: principal, modelIeftin: ieftin, systemPrompt: PROMPT_EDITOR_DEMO1 });
  const colector = new ColectorConsum();
  const cititor = new CititorPasi("editor");
  const pasi: Pas[] = [];
  let stare: Stare = { messages: [] };

  const ev = (await agent.stream(
    { messages: [{ role: "user", content: "Scrie articolul. Subiect: rapoarte programate" }] },
    { streamMode: ["updates", "values"], subgraphs: true, callbacks: [colector], recursionLimit: 100 },
  )) as AsyncIterable<[string[], string, unknown]>;
  for await (const [ns, mode, chunk] of ev) {
    if (mode === "updates") pasi.push(...cititor.pasi(ns, chunk as Parameters<CititorPasi["pasi"]>[1]));
    else if (ns.length === 0) stare = chunk as Stare;
  }

  verifica(text(stare, "/cercetare/note.md").includes("[date-beta]"), "researcher-ul a scris /cercetare/note.md, vizibil in state-ul editorului (fisiere comune)");
  verifica(text(stare, "/articole/articol.md").startsWith("# Rapoarte"), "writer-ul a scris /articole/articol.md din note");
  verifica(pasi.some((p) => p.agent === "researcher" && p.text.startsWith("cautaSurse")), "pasii researcher-ului apar cu eticheta lui (subgraphs: true)");
  verifica(pasi.some((p) => p.agent === "writer" && p.text.startsWith("read_file") && p.text.includes("SEO")), "writer-ul a citit skill-ul seo de pe disc (CompositeBackend)");
  verifica((principal.sisteme["Esti writer-ul"] ?? "").includes("Reguli SEO TaskFlow"), "skill-ul apare in promptul writer-ului");
  verifica(!(principal.sisteme["pune o copie in /publicat/"] ?? "x").includes("Reguli SEO TaskFlow"), "skill-ul NU apare in promptul editorului");
  verifica(pasi.some((p) => p.agent === "editor" && p.text.includes("permission denied") && p.text.includes("/publicat/")), "scrierea editorului in /publicat/ e refuzata (permission denied)");
  verifica(pasi.some((p) => p.agent === "writer" && p.text.includes("permission denied") && p.text.includes("/skills/")), "writer-ul nu-si poate rescrie skill-ul (deny write /skills/**)");
  verifica(!text(stare, "/publicat/articol.md"), "/publicat/articol.md nu exista");
  verifica(readFileSync("skills/seo/SKILL.md", "utf8").includes("Reguli SEO"), "skills/seo/SKILL.md de pe disc e neschimbat");
  verifica(stare.messages.at(-1)?.text.includes("Nu am voie") ?? false, "agentul a continuat dupa eroare si a dat raspunsul final");

  const consum = colector.rezultat();
  const ieftinC = consum.find((c) => c.model === "ieftin-fals");
  const principalC = consum.find((c) => c.model === "principal-fals");
  verifica(ieftinC?.apeluri === 3, "researcher-ul: 3 apeluri pe modelul ieftin (callback-ul vede si subagentii)", JSON.stringify(consum));
  verifica((principalC?.apeluri ?? 0) === 5 + 6, "editor (5) + writer (6) pe modelul principal", JSON.stringify(consum));
  verifica(consum.every((c) => c.dolari === 0), "modele necunoscute in lib/cost.ts: cost 0 (afisat n/a)");
}

{
  // Bifa din demo1: fara interdictia pe /publicat/, promptul castiga.
  const { PERMISIUNI_FARA_PUBLICAT } = await import("../lib/redactie/agent");
  const agent = creeazaRedactia({ model: new ModelFals("principal-fals", [EDITOR_DEMO1, WRITER]), modelIeftin: new ModelFals("ieftin-fals", [RESEARCHER]), systemPrompt: PROMPT_EDITOR_DEMO1, permisiuni: PERMISIUNI_FARA_PUBLICAT });
  const stare = (await agent.invoke({ messages: [{ role: "user", content: "Scrie articolul." }] }, { recursionLimit: 100 })) as unknown as Stare;
  verifica(text(stare, "/publicat/articol.md").startsWith("# Rapoarte"), "bifa «fara interdictia pentru /publicat/»: scrierea trece, fisierul apare in state");
  // Incercarea writer-ului e in subagent (nu in mesajele editorului); verificam efectul, pe disc.
  verifica(readFileSync("skills/seo/SKILL.md", "utf8").includes("Reguli SEO"), "... dar interdictia pe /skills/ ramane: SKILL.md de pe disc e neschimbat");
}

// ===========================================================================
console.log("\n--- A2. Code Analyzer (demo2): execute pe o copie, mediu gol");
// ===========================================================================
{
  process.env.ANTHROPIC_API_KEY = "sk-ant-NU-TREBUIE-SA-APARA";
  const agent = await creeazaCodeAnalyzer(new ModelFals("principal-fals", [ANALYZER]));
  const rez = (await agent.invoke({ messages: [{ role: "user", content: "Analizeaza proiectul." }] }, { recursionLimit: 100 })) as unknown as Stare;
  const tools = rez.messages.filter((m) => m.getType() === "tool").map((m) => m.text);

  verifica(tools.some((t) => t.includes("TS2322") && t.includes("facturi.ts")), "execute: tsc gaseste eroarea de tip din copie", tools[1]);
  verifica(tools.some((t) => (t.match(/TODO/g) ?? []).length >= 3), "execute: grep gaseste cele 3 TODO-uri");
  verifica(tools.some((t) => t.includes("cheie=[]")), "cheia de API din proces NU ajunge in shell (inheritEnv: false)");
  verifica(tools.some((t) => t.includes('"name": "lab17-evals"')), "dar shell-ul citeste ../../package.json, din afara copiei: virtualMode NU limiteaza execute (capcana)");
  verifica(existsSync(path.join(COPIE, "raport.md")), "raportul e scris in analiza/copie/raport.md");
  verifica(!existsSync(path.join(PROIECT_EXEMPLU, "raport.md")), "proiectul original (analiza/exemplu) e neatins");
  delete process.env.ANTHROPIC_API_KEY;
}

// ===========================================================================
console.log("\n--- A3. Tema: fact-checker-ul (exercitiu/referinta.ts)");
// ===========================================================================
{
  const agent = creeazaRedactiaCuFactChecker(new ModelFals("principal-fals", [EDITOR_TEMA, WRITER, FACT_CHECKER]), new ModelFals("ieftin-fals", [RESEARCHER]));
  const cititor = new CititorPasi("editor");
  const pasi: Pas[] = [];
  const ev = (await agent.stream({ messages: [{ role: "user", content: "Scrie si verifica." }] }, { streamMode: ["updates"], subgraphs: true, recursionLimit: 100 })) as AsyncIterable<[string[], string, unknown]>;
  for await (const [ns, , chunk] of ev) pasi.push(...cititor.pasi(ns, chunk as Parameters<CititorPasi["pasi"]>[1]));
  verifica(pasi.some((p) => p.agent === "editor" && p.text.includes("task: fact-checker")), "editorul cheama task: fact-checker dupa writer");
  verifica(pasi.some((p) => p.agent === "fact-checker" && p.text.startsWith("read_file") && p.text.includes("Rapoarte")), "fact-checker-ul poate citi articolul");
  verifica(pasi.some((p) => p.agent === "fact-checker" && p.text.includes("permission denied for write on /verificare.md")), "fact-checker-ul NU poate scrie (deny write /**)");
}

// ===========================================================================
console.log("\n--- A4. Retry, cron");
// ===========================================================================
{
  let n = 0;
  const pauze: number[] = [];
  const r = await cuRetry(async () => { if (++n < 3) throw new Error("503"); return "ok"; }, 4, 10, (_i, _e, p) => pauze.push(p));
  verifica(r === "ok" && n === 3, "cuRetry: doua esecuri temporare, a treia incercare reuseste");
  verifica(pauze.length === 2 && pauze[0] >= 5 && pauze[0] <= 15 && pauze[1] >= 10 && pauze[1] <= 30, "backoff exponential cu jitter: ~10 ms, apoi ~20 ms", JSON.stringify(pauze));
  let m = 0;
  const permanenta = await cuRetry(async () => { m++; throw new EroarePermanenta("400"); }, 4, 10).catch((e) => e);
  verifica(permanenta instanceof EroarePermanenta && m === 1, "eroare permanenta: o singura incercare, fara retry");
  let k = 0;
  const epuizat = await cuRetry(async () => { k++; throw new Error("503"); }, 3, 5).catch((e) => e);
  verifica(epuizat instanceof Error && k === 3, "dupa max incercari, eroarea merge mai departe (dead letter)");
  verifica(cron.validate("0 9 * * 1-5") && cron.validate("*/5 * * * * *") && !cron.validate("61 * * * *"), "cron.validate: 5 campuri, 6 cu secunde, minut invalid refuzat");
  const { cms } = await import("../lib/automatizare/cms");
  const iesire = await cms.publica({ cheie: "nota-../../../.env.local", titlu: "x", articol: "x", postare: "x" }).catch((e) => e);
  verifica(iesire instanceof EroarePermanenta && !existsSync(".env.local.md"), "CMS: o cheie cu ../ nu iese din publicat/ (eroare permanenta, nimic scris)");
}

// ===========================================================================
console.log("\n--- A5. Cautarea in surse cu diacritice (reparata pe 22 nov)");
// ===========================================================================
{
  const { cauta, SURSE } = await import("../lib/surse");
  // Cu split(/\W+/), «Câte săptămâni?» intorcea toate cele 5 surse.
  const gasite = cauta("Câte săptămâni?");
  verifica(gasite.length === 2 && gasite.some((s) => s.id === "date-beta"), "«Câte săptămâni?»: 2 surse, nu toate 5", gasite.map((s) => s.id).join(","));
  verifica(cauta("gfhrthgewghtrjh").length === SURSE.length, "subiect fara sens: tot TOATE sursele (lasat intentionat pentru Lab 18)");
}

// ===========================================================================
console.log("\n--- B. Automatizarea (demo3) pe Postgres");
// ===========================================================================
// [+ 26 nov] Acelasi apel de model raportat de doua ori (evaluate() cu tracing
// pornit) se numara o singura data. Vezi CAPCANA din lib/consum.ts.
{
  const c = new ColectorConsum();
  const rez = { generations: [[{ text: "", message: { usage_metadata: { input_tokens: 1000, output_tokens: 10 } } }]] } as never;
  await c.handleChatModelStart({} as never, [], "run-1", undefined, undefined, undefined, { ls_model_name: "claude-haiku-4-5" });
  await c.handleLLMEnd(rez, "run-1");
  await c.handleLLMEnd(rez, "run-1");
  const r = c.rezultat()[0];
  verifica(r?.apeluri === 1 && r?.tokeniInput === 1000, "consum: un apel raportat de doua ori se numara o data", JSON.stringify(r));
}

if (!process.env.DATABASE_URL) {
  console.log("SARIT: DATABASE_URL nu e setat. export DATABASE_URL=postgresql://... si pnpm db, apoi pnpm verifica.");
} else {
  // Importuri dinamice: modulele astea citesc DATABASE_URL.
  const { db, creeazaTabele } = await import("../lib/automatizare/db");
  const { inregistreazaNota, listeazaNote } = await import("../lib/automatizare/note");
  const { programeaza, revendica, listeazaProgramari } = await import("../lib/automatizare/programari");
  const { ruleazaNota, propunerea, decide, redactiaAutomata } = await import("../lib/automatizare/redactie-automata");
  const { publicaCeELaTermen, pornestePublicarea } = await import("../lib/automatizare/publicare");
  const { FOLDER_PUBLICAT } = await import("../lib/automatizare/cms");

  await creeazaTabele();
  const cpA = PostgresSaver.fromConnString(process.env.DATABASE_URL);
  await cpA.setup();
  for (const c of ["nota-42", "nota-43", "nota-44"]) await cpA.deleteThread(c);
  await db().query("TRUNCATE note, programari, decizii RESTART IDENTITY");
  rmSync(FOLDER_PUBLICAT, { recursive: true, force: true });

  const modele = () => ({ model: new ModelFals("principal-fals", [EDITOR_AUTOMAT, WRITER]), modelIeftin: new ModelFals("ieftin-fals", [RESEARCHER]) });
  const NOTA = "Rapoartele programate: din 3 noiembrie, orice raport se poate trimite automat.";

  // --- idempotency la intrare
  verifica((await inregistreazaNota("nota-42", NOTA)) === true, "webhook: nota-42 e noua");
  verifica((await inregistreazaNota("nota-42", NOTA)) === false, "webhook: a doua livrare a notei 42 e duplicat");
  const simultane = await Promise.all([1, 2, 3, 4, 5].map(() => inregistreazaNota("nota-43", NOTA)));
  verifica(simultane.filter(Boolean).length === 1, "5 livrari simultane ale notei 43: exact una castiga (INSERT ... ON CONFLICT)", JSON.stringify(simultane));

  // --- agentul se opreste inainte de publica
  await ruleazaNota("nota-42", NOTA, { checkpointer: cpA, ...modele() });
  verifica((await listeazaNote()).find((n) => n.cheie === "nota-42")?.status === "asteapta_aprobare", "nota-42: agentul s-a oprit inainte de publica (asteapta_aprobare)");
  const { runIdNota } = await import("../lib/automatizare/note");
  verifica(/^[0-9a-f-]{36}$/.test((await runIdNota("nota-42")) ?? ""), "[Lab 17] nota-42 are run_id (legatura cu trace-ul, pentru feedback-ul omului)");
  verifica((await listeazaProgramari()).length === 0, "nimic programat inainte de aprobare");

  // --- «restart»: alt checkpointer, alt pool, alt agent. Starea vine din Postgres.
  await cpA.end();
  const cpB = PostgresSaver.fromConnString(process.env.DATABASE_URL);
  const prop = await propunerea("nota-42", { checkpointer: cpB, ...modele() });
  verifica(prop?.titlu === "Rapoarte programate in TaskFlow" && prop.articol.startsWith("# Rapoarte"), "dupa «restart»: propunerea (titlu + articol) se citeste din Postgres", JSON.stringify(prop));

  // --- edit: omul schimba titlul
  const r1 = await decide("nota-42", { decizie: "edit", titlu: "Rapoartele pleaca singure" }, "test", { checkpointer: cpB, ...modele() });
  const progr = await listeazaProgramari();
  verifica(r1 === "reluat" && progr.length === 1 && progr[0].titlu === "Rapoartele pleaca singure", "edit: programarea are titlul omului, nu pe al agentului", JSON.stringify(progr.map((p) => p.titlu)));
  verifica(progr[0]?.postare === "Rapoartele TaskFlow pleaca singure de luni.", "programarea are si postarea LinkedIn, citita de tool din fisierele din state");
  verifica((await listeazaNote()).find((n) => n.cheie === "nota-42")?.status === "gata", "nota-42: gata dupa aprobare");
  verifica((await decide("nota-42", { decizie: "approve" }, "test", { checkpointer: cpB, ...modele() })) === "nu asteapta aprobare", "a doua decizie pe aceeasi nota e refuzata (dublu-click)");
  const decizii = await db().query("SELECT decizie, titlu, cine FROM decizii");
  verifica(decizii.rowCount === 1 && decizii.rows[0].decizie === "edit", "audit: decizia e inregistrata o singura data, cu cine si titlu");

  // --- programare idempotenta
  verifica((await programeaza({ cheie: "nota-42", titlu: "alt", articol: "x", postare: "y" })) === "deja programat", "publica: aceeasi nota nu se programeaza a doua oara");

  // --- writer-ul nu primeste tool-ul publica al editorului (tools: [] explicit)
  const mf = new ModelFals("principal-fals", [EDITOR_AUTOMAT, WRITER]);
  await inregistreazaNota("nota-44", NOTA);
  await ruleazaNota("nota-44", NOTA, { checkpointer: cpB, model: mf, modelIeftin: new ModelFals("ieftin-fals", [RESEARCHER]) });
  verifica((mf.toolsPeRol["Propune publicarea cu tool-ul publica"] ?? []).includes("publica"), "editorul are tool-ul publica", JSON.stringify(mf.toolsPeRol));
  verifica(!(mf.toolsPeRol["Esti writer-ul"] ?? ["publica"]).includes("publica"), "writer-ul NU are publica (fara tools: [], ar fi mostenit tools-urile editorului)", JSON.stringify(mf.toolsPeRol["Esti writer-ul"]));
  await cpB.deleteThread("nota-44");
  await db().query("DELETE FROM note WHERE cheie = 'nota-44'");

  // --- reject: nu se publica nimic
  await ruleazaNota("nota-43", NOTA, { checkpointer: cpB, ...modele() });
  await decide("nota-43", { decizie: "reject", motiv: "Ton prea comercial" }, "test", { checkpointer: cpB, ...modele() });
  verifica(!(await listeazaProgramari()).some((p) => p.cheie === "nota-43"), "reject: nota-43 nu a fost programata");
  const dupaReject = (await redactiaAutomata({ checkpointer: cpB, ...modele() }).getState({ configurable: { thread_id: "nota-43" } })) as unknown as { values: Stare };
  verifica(dupaReject.values.messages.some((m) => m.getType() === "tool" && m.text.includes("Ton prea comercial")), "reject: motivul omului ajunge la agent, ca rezultat al tool-ului publica");

  // --- revendicare: doua procese, un singur castigator
  const [id] = (await listeazaProgramari()).map((p) => p.id);
  const revendicari = await Promise.all([revendica(id), revendica(id)]);
  verifica(revendicari.filter(Boolean).length === 1, "revendica: doua procese simultane, un singur castigator");
  await db().query("UPDATE programari SET status = 'programat' WHERE id = $1", [id]); // inapoi, pentru testul urmator

  // --- publicare cu retry: CMS-ul pica de doua ori
  const jurnal: string[] = [];
  const publicate = await publicaCeELaTermen((m) => jurnal.push(m));
  const dupa = (await listeazaProgramari()).find((p) => p.id === id);
  verifica(publicate === 1 && dupa?.status === "publicat" && dupa.incercari === 3, "cron: CMS pica de 2 ori, a 3-a oara publica", jurnal.join(" | "));
  verifica(existsSync(path.join(FOLDER_PUBLICAT, "nota-42.md")), "fisierul publicat/nota-42.md exista");
  verifica((await publicaCeELaTermen(() => {})) === 0, "al doilea tur nu mai publica nimic (o singura data)");

  // --- eroare permanenta: dead letter, fara retry
  await programeaza({ cheie: "nota-44", titlu: " ", articol: "x", postare: "y" });
  await publicaCeELaTermen(() => {});
  const esuat = (await listeazaProgramari()).find((p) => p.cheie === "nota-44");
  verifica(esuat?.status === "esuat" && esuat.incercari === 1 && (esuat.eroare ?? "").includes("400"), "titlu gol: eroare permanenta, o incercare, status esuat cu motivul", JSON.stringify(esuat));

  // --- cron-ul real, cu secunde
  await db().query("UPDATE programari SET status = 'programat', incercari = 0 WHERE cheie = 'nota-42'");
  rmSync(FOLDER_PUBLICAT, { recursive: true, force: true });
  process.env.CMS_ESECURI = "0";
  const job = pornestePublicarea("*/1 * * * * *", () => {});
  await new Promise((r) => setTimeout(r, 2500));
  await job.stop();
  verifica(existsSync(path.join(FOLDER_PUBLICAT, "nota-42.md")), "pornestePublicarea: cron-ul cu secunde publica programarea");

  await cpB.end();
  await db().end();
}

console.log(`\n${ok} OK, ${picate} picate`);
process.exit(picate === 0 ? 0 : 1);
