// evaluari/ruleaza.ts   (pnpm eval)
//
// ===========================================================================
// RULEAZA EVALUAREA: redactia pe cele 10 subiecte, notata de evaluatori
// ===========================================================================
//
//   VARIANTA=v1 pnpm eval        experimentul «redactie-v1-...» in LangSmith
//   VARIANTA=v2 pnpm eval        experimentul «redactie-v2-...»
//   pnpm eval --local            fara LangSmith: doar tabelul din terminal
//   pnpm eval --primele 3        doar primele 3 subiecte (cand platesti un model real)
//   pnpm eval --repetari 3       fiecare subiect de 3 ori (modelele reale variaza)
//   pnpm eval --nume skill       experimentul «redactie-v1-skill-...»: ce ai reparat
//
// Cu LangSmith (LANGSMITH_TRACING=true si LANGSMITH_API_KEY in profil):
//   1. creeaza setul de date «lab17-redactie-subiecte», doar daca nu exista.
//      Daca il modifici in interfata (un exemplu nou), scriptul nu-l rescrie.
//   2. evaluate(): ruleaza tinta pe fiecare exemplu, apoi fiecare evaluator.
//      Fiecare rulare e un trace complet (editor, subagenti, tools); fiecare
//      scor e o coloana in experiment.
//   3. In interfata: Datasets & Experiments -> setul -> bifezi doua
//      experimente -> Compare. Vezi exemplu cu exemplu ce s-a schimbat.
//
// Fara LangSmith: aceleasi functii (tinta + evaluatori), rezultat in terminal.
// Merge si pentru teste, si cand nu ai cont.

import { Client } from "langsmith";
import { evaluate } from "langsmith/evaluation";
import { NUME_SET, SUBIECTE, exemple, type Intrare, type Referinta } from "../lib/evaluari/set-date";
import { ruleazaRedactia } from "../lib/evaluari/tinta";
import { EVALUATORI, type Rezultat } from "../lib/evaluari/evaluatori";
import { varianta } from "../lib/varianta";
import { numeModele } from "../lib/modele";

const arg = (nume: string) => {
  const i = process.argv.indexOf(nume);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const primele = Number(arg("--primele") ?? SUBIECTE.length);
const repetari = Number(arg("--repetari") ?? 1);
const numeExperiment = arg("--nume");
const cuLangSmith = process.env.LANGSMITH_TRACING === "true" && !!process.env.LANGSMITH_API_KEY && !process.argv.includes("--local");

const v = varianta();
const modele = numeModele();
const judecator = process.env.MODEL_JUDECATOR ?? modele.principal;
console.log(`Varianta ${v} | model ${modele.principal} | ieftin ${modele.ieftin} | judecator ${judecator} | ${cuLangSmith ? "LangSmith" : "local"}`);

/** Medii pe fiecare evaluator, din randurile (exemplu, rezultate). */
function medii(randuri: Rezultat[][]) {
  const pe = new Map<string, number[]>();
  for (const r of randuri.flat()) if (r.score !== null) pe.set(r.key, [...(pe.get(r.key) ?? []), r.score]);
  return [...pe].map(([key, s]) => ({ key, media: s.reduce((a, b) => a + b, 0) / s.length, n: s.length }));
}

function afiseazaMedii(randuri: Rezultat[][]) {
  console.log("\nMedii:");
  for (const { key, media, n } of medii(randuri)) {
    const valoare = key === "cost_usd" ? `$${media.toFixed(5)} pe rulare` : key === "procent_cache" || key === "cache_editor" ? `${(media * 100).toFixed(0)}%` : media.toFixed(2);
    console.log(`  ${key.padEnd(22)} ${valoare}   (${n} rulari)`);
  }
}

if (cuLangSmith) {
  // -------------------------------------------------------------- LangSmith
  // Clientul citeste LANGSMITH_API_KEY si LANGSMITH_ENDPOINT din mediu.
  // CAPCANA: un cont EU are nevoie de LANGSMITH_ENDPOINT=https://eu.api.smith.langchain.com.
  // Fara el, cheia EU e trimisa la serverul US si eroarea pare de autentificare.
  const client = new Client();
  if (!(await client.hasDataset({ datasetName: NUME_SET }))) {
    const set = await client.createDataset(NUME_SET, { description: "Lab 17: subiectele pe care evaluam redactia" });
    await client.createExamples(exemple().map((e) => ({ ...e, dataset_id: set.id })));
    console.log(`Am creat setul de date ${NUME_SET} (${SUBIECTE.length} exemple).`);
  }

  // Doar primele N exemple, in ordinea din set (metadata.nr).
  const toate = [];
  for await (const e of client.listExamples({ datasetName: NUME_SET })) toate.push(e);
  const date = toate.sort((a, b) => Number(a.metadata?.nr ?? 0) - Number(b.metadata?.nr ?? 0)).slice(0, primele);

  const rezultate = await evaluate((intrare: Intrare) => ruleazaRedactia(intrare), {
    data: date,
    // Tipurile din evaluate() sunt generale (Record<string, any>); ale noastre sunt mai stricte.
    evaluators: EVALUATORI as never[],
    experimentPrefix: numeExperiment ? `redactie-${v}-${numeExperiment}` : `redactie-${v}`,
    description: `Varianta ${v}`,
    metadata: { varianta: v, model: modele.principal, model_ieftin: modele.ieftin, judecator },
    maxConcurrency: Number(process.env.EVAL_PARALEL ?? 2),
    numRepetitions: repetari,
  });
  console.log(`\nExperiment: ${rezultate.experimentName}`);
  afiseazaMedii(rezultate.results.map((r) => r.evaluationResults.results.map((x) => ({ key: x.key, score: typeof x.score === "number" ? x.score : null }))));
} else {
  // ------------------------------------------------------------------ local
  const randuri: Rezultat[][] = [];
  for (const e of exemple().slice(0, primele)) {
    for (let k = 0; k < repetari; k++) {
      const outputs = await ruleazaRedactia(e.inputs);
      const rez = await Promise.all(EVALUATORI.map((f) => f({ inputs: e.inputs, outputs, referenceOutputs: e.reference_outputs as Referinta })));
      randuri.push(rez);
      const picate = rez.filter((r) => r.score === 0 && !["cost_usd", "procent_cache", "cache_editor"].includes(r.key));
      console.log(`\n${e.metadata.nr}. ${e.inputs.subiect}`);
      console.log(`   titlu: ${outputs.titlu}`);
      for (const r of picate) console.log(`   PICA ${r.key}: ${r.comment}`);
      if (picate.length === 0) console.log("   toate verificarile trec");
    }
  }
  afiseazaMedii(randuri);
}
