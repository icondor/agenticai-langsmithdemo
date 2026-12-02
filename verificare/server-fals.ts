// verificare/server-fals.ts   (pnpm server-fals)
//
// ===========================================================================
// UN SERVER CARE IMITA API-UL OPENAI, PENTRU REPETITIE FARA CHEI SI FARA COST
// ===========================================================================
//
// Raspunde la POST /v1/chat/completions ca un model: isi alege rolul dupa
// system prompt si pasul dupa cate raspunsuri de asistent are conversatia.
//   1. raspunsul dinamic (fals-dinamic.ts): evaluarile din Lab 17
//   2. altfel, scenariile fixe din model-fals.ts (paginile din Lab 16)
//
//   terminal 1:  pnpm server-fals
//   terminal 2:  source ~/.llm_lab17_fals    (vezi README, «Simularea»)
//                pnpm eval        sau        pnpm dev
//
// E acelasi mecanism ca la gateway (Lab 16, demo4): ChatOpenAI + OPENAI_BASE_URL.
// Numele modelului (OPENAI_MODEL=claude-haiku-4-5) e doar o eticheta: asa
// costurile se calculeaza cu preturile Anthropic din lib/cost.ts.
//
// [+ Lab 17] Raporteaza si prompt caching (prompt_tokens_details.cached_tokens):
// cat din inceputul cererii e identic cu o cerere anterioara. ChatOpenAI il
// traduce in usage_metadata.input_token_details.cache_read, ca la un model real.
//
// CAPCANA (Lab 15): fiecare raspuns trebuie sa aiba un id unic. ChatOpenAI il
// foloseste ca id al mesajului, iar reducer-ul de mesaje INLOCUIESTE un mesaj
// cu acelasi id: raspunsul final al editorului disparea.
import http from "node:http";
import { RESEARCHER, WRITER, EDITOR_DEMO1, EDITOR_AUTOMAT, ANALYZER, EDITOR_TEMA, FACT_CHECKER } from "./model-fals";
import { raspunsDinamic, caractereDinCache, type MesajFals } from "./fals-dinamic";

const SCENARII = [RESEARCHER, WRITER, EDITOR_DEMO1, EDITOR_AUTOMAT, ANALYZER, EDITOR_TEMA, FACT_CHECKER];
const PORT = Number(process.env.PORT_FALS ?? 4010);

type MesajOpenAI = { role: string; content: unknown; tool_calls?: { id: string; function: { name: string } }[]; tool_call_id?: string };
const text = (c: unknown) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p as { text?: string }).text ?? "").join("") : "");

let n = 0;
http
  .createServer((req, res) => {
    let corp = "";
    req.on("data", (c) => (corp += c));
    req.on("end", () => {
      const b = JSON.parse(corp || "{}") as { model: string; messages?: MesajOpenAI[]; tools?: unknown[] };
      const mesaje = b.messages ?? [];
      const sistem = mesaje.filter((m) => m.role === "system" || m.role === "developer").map((m) => text(m.content)).join("\n");
      const pas = mesaje.filter((m) => m.role === "assistant").length;

      // Numele tool-ului pentru fiecare raspuns de tool (OpenAI trimite doar tool_call_id).
      const numeApel = new Map(mesaje.flatMap((m) => m.tool_calls ?? []).map((a) => [a.id, a.function.name]));
      const simple: MesajFals[] = mesaje.map((m) => ({
        rol: m.role === "developer" ? "system" : (m.role as MesajFals["rol"]),
        text: text(m.content),
        tool: m.tool_call_id ? numeApel.get(m.tool_call_id) : undefined,
      }));

      const dinamic = raspunsDinamic(sistem, simple);
      const fix = dinamic ? undefined : SCENARII.find((x) => sistem.includes(x.cand));
      const rol = dinamic?.rol ?? fix?.cand ?? "?";
      const pasi = dinamic ? dinamic.apeluri : fix?.pasi[pas] ?? [];
      const final = dinamic ? dinamic.text : fix?.final ?? "necunoscut";

      const apeluri = pasi.map((a, i) => ({ id: `call_${++n}_${i}`, type: "function", function: { name: a.name, arguments: JSON.stringify(a.args) } }));
      const bucati = [JSON.stringify(b.tools ?? []), ...mesaje.map((m) => JSON.stringify(m))];
      const prompt = Math.round(bucati.reduce((s, x) => s + x.length, 0) / 4);
      const dinCache = Math.round(caractereDinCache(bucati) / 4);
      const mesaj = apeluri.length ? { role: "assistant", content: null, tool_calls: apeluri } : { role: "assistant", content: final };
      console.log(`[fals] ${b.model} ${rol} pas ${pas} -> ${apeluri.map((a) => a.function.name).join(",") || "final"}  (input ${prompt}, din cache ${dinCache})`);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          id: "chatcmpl-" + ++n,
          object: "chat.completion",
          created: 1,
          model: b.model,
          choices: [{ index: 0, message: mesaj, finish_reason: apeluri.length ? "tool_calls" : "stop" }],
          usage: { prompt_tokens: prompt, completion_tokens: 20, total_tokens: prompt + 20, prompt_tokens_details: { cached_tokens: dinCache } },
        }),
      );
    });
  })
  .listen(PORT, () => console.log(`Server fals OpenAI pe http://localhost:${PORT}/v1`));
