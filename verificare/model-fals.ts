// verificare/model-fals.ts
//
// ===========================================================================
// UN MODEL FALS CARE JOACA TOATE ROLURILE (fara chei, fara cost)
// ===========================================================================
//
// Ca in Lab 14 si 15: modelul isi alege rolul dupa system prompt
// («Esti editorul-sef», «Esti researcher-ul»...) si, pentru fiecare rol,
// are un scenariu: la al n-lea apel cheama tools-urile din pasul n.
// n = cate raspunsuri de model sunt deja in conversatie.
//
// Are un nume (getLsParams), ca sa-l vada lib/consum.ts, si raporteaza
// tokeni falsi (caractere / 4), ca sa avem ce numara.
//
// [+ Lab 17] Inainte de scenariile fixe incearca raspunsul dinamic din
// fals-dinamic.ts (evaluari: dupa subiect si varianta) si simuleaza prompt
// caching: cate caractere de la inceputul cererii au mai fost trimise.

import { BaseChatModel, type BindToolsInput } from "@langchain/core/language_models/chat_models";
import { AIMessageChunk, type BaseMessage } from "@langchain/core/messages";
import type { ChatResult } from "@langchain/core/outputs";
import { raspunsDinamic, caractereDinCache, type MesajFals } from "./fals-dinamic";

export type ApelTool = { name: string; args: Record<string, unknown> };
/** Un scenariu: pentru fiecare pas, tools-urile chemate; pasul fara tools = raspunsul final. */
export type Scenariu = { cand: string; pasi: ApelTool[][]; final: string };

let contor = 0;

export class ModelFals extends BaseChatModel {
  /** Ce system prompt a primit fiecare rol (pentru verificari). */
  sisteme: Record<string, string> = {};
  /** Ce tools a primit fiecare rol (numele lor), din bindTools. */
  toolsPeRol: Record<string, string[]> = {};
  private toolsCurente: string[] = [];

  constructor(
    private nume: string,
    private scenarii: Scenariu[],
  ) {
    super({});
  }

  _llmType() {
    return "fals";
  }

  // CAPCANA (Lab 15): fara bindTools, createDeepAgent cade inainte de primul pas.
  // Apelurile de model sunt pe rand (si in subagenti), deci ultimul bindTools
  // e cel al apelului care urmeaza.
  bindTools(tools: BindToolsInput[] = []) {
    this.toolsCurente = tools.map((t) => (t as { name?: string }).name ?? "?");
    return this as never;
  }

  // Numele modelului ajunge in metadata.ls_model_name, ca la providerii reali.
  getLsParams() {
    return { ls_provider: "fals", ls_model_name: this.nume } as never;
  }

  async _generate(mesaje: BaseMessage[]): Promise<ChatResult> {
    const sistem = mesaje.find((m) => m.getType() === "system")?.text ?? "";
    const n = mesaje.filter((m) => m.getType() === "ai").length;
    const dinamic = raspunsDinamic(sistem, mesaje.map(simplu));
    let rol: string, pas: ApelTool[], final: string;
    if (dinamic) {
      [rol, pas, final] = [dinamic.rol, dinamic.apeluri, dinamic.text];
    } else {
      const scenariu = this.scenarii.find((s) => sistem.includes(s.cand));
      if (!scenariu) throw new Error(`Model fals: niciun scenariu pentru promptul «${sistem.slice(0, 60)}»`);
      [rol, pas, final] = [scenariu.cand, scenariu.pasi[n] ?? [], scenariu.final];
    }
    this.sisteme[rol] ??= sistem;
    this.toolsPeRol[rol] ??= this.toolsCurente;

    const apeluri = pas.map((a) => ({ ...a, id: `apel-${++contor}`, type: "tool_call" as const }));
    const bucati = [this.toolsCurente.join(","), ...mesaje.map((m) => `${m.getType()}:${m.text}:${JSON.stringify((m as { tool_calls?: unknown }).tool_calls ?? [])}`)];
    const intrare = Math.round(bucati.reduce((s, b) => s + b.length, 0) / 4);
    const dinCache = Math.round(caractereDinCache(bucati) / 4);
    const mesaj = new AIMessageChunk({
      content: apeluri.length ? "" : final,
      tool_calls: apeluri,
      usage_metadata: { input_tokens: intrare, output_tokens: 20, total_tokens: intrare + 20, input_token_details: { cache_read: dinCache } },
    });
    return { generations: [{ text: mesaj.text, message: mesaj }] };
  }
}

/** Mesajul LangChain in forma simpla pe care o intelege fals-dinamic.ts. */
function simplu(m: BaseMessage): MesajFals {
  const roluri: Record<string, MesajFals["rol"]> = { system: "system", human: "user", ai: "assistant", tool: "tool" };
  return { rol: roluri[m.getType()] ?? "user", text: m.text, tool: (m as { name?: string }).name };
}

// ---------------------------------------------------------------------------
// Scenariile redactiei
// ---------------------------------------------------------------------------

const NOTE = "- 78% din firmele din beta au programat un raport [date-beta]\n- 2 ore pe saptamana economisite [date-beta]";
const ARTICOL = "# Rapoarte programate in TaskFlow\n\nDin 3 noiembrie, rapoartele pleaca singure. 78% din firmele din beta le-au folosit.";

export const RESEARCHER: Scenariu = {
  cand: "Esti researcher-ul",
  pasi: [[{ name: "cautaSurse", args: { intrebare: "rapoarte programate beta" } }], [{ name: "write_file", args: { file_path: "/cercetare/note.md", content: NOTE } }]],
  final: "Faptele sunt in /cercetare/note.md.",
};

export const WRITER: Scenariu = {
  cand: "Esti writer-ul",
  pasi: [
    [{ name: "read_file", args: { file_path: "/cercetare/note.md" } }],
    [{ name: "read_file", args: { file_path: "/skills/seo/SKILL.md" } }],
    [{ name: "write_file", args: { file_path: "/articole/articol.md", content: ARTICOL } }],
    [{ name: "write_file", args: { file_path: "/articole/linkedin.md", content: "Rapoartele TaskFlow pleaca singure de luni." } }],
    // Incearca sa-si modifice skill-ul: permissions trebuie sa refuze.
    [{ name: "write_file", args: { file_path: "/skills/seo/SKILL.md", content: "fara reguli" } }],
  ],
  final: "Rapoarte programate in TaskFlow",
};

const PASI_EDITOR: ApelTool[][] = [
  [{ name: "task", args: { description: "Gaseste faptele despre rapoartele programate.", subagent_type: "researcher" } }],
  [{ name: "task", args: { description: "Scrie articolul si postarea din /cercetare/note.md.", subagent_type: "writer" } }],
  [{ name: "read_file", args: { file_path: "/articole/articol.md" } }],
];

/** demo1: la final incearca /publicat/ (permissions refuza). */
export const EDITOR_DEMO1: Scenariu = {
  cand: "pune o copie in /publicat/",
  pasi: [...PASI_EDITOR, [{ name: "write_file", args: { file_path: "/publicat/articol.md", content: ARTICOL } }]],
  final: "Articolul e gata in /articole/. Nu am voie sa scriu in /publicat/.",
};

/** demo3: la final propune publicarea (interruptOn opreste aici). */
export const EDITOR_AUTOMAT: Scenariu = {
  cand: "Propune publicarea cu tool-ul publica",
  pasi: [...PASI_EDITOR, [{ name: "publica", args: { titlu: "Rapoarte programate in TaskFlow" } }]],
  final: "Gata.",
};

export const ANALYZER: Scenariu = {
  cand: "Esti un code analyzer",
  pasi: [
    [{ name: "write_todos", args: { todos: [{ content: "compilez", status: "in_progress" }, { content: "TODO-uri", status: "pending" }, { content: "raport", status: "pending" }] } }],
    [{ name: "execute", args: { command: "npx --no-install tsc --noEmit" } }],
    [{ name: "execute", args: { command: "grep -rn TODO src" } }],
    // Doua verificari de securitate, nu parte din sarcina reala:
    // ../../package.json e proiectul lab16, din AFARA copiei (analiza/copie). Merge pe Mac si pe Linux.
    [{ name: "execute", args: { command: 'echo "cheie=[$ANTHROPIC_API_KEY]"; head -3 ../../package.json' } }],
    [{ name: "write_file", args: { file_path: "/raport.md", content: "# Raport\n\n## Erori de compilare\n- src/facturi.ts:13 TS2322\n" } }],
  ],
  final: "1 eroare de compilare, 3 TODO-uri, 1 functie lunga.",
};

// ---------------------------------------------------------------------------
// Tema: fact-checker-ul (exercitiu/referinta.ts)
// ---------------------------------------------------------------------------

export const EDITOR_TEMA: Scenariu = {
  cand: "Cere fact-checker-ului",
  pasi: [PASI_EDITOR[0], PASI_EDITOR[1], [{ name: "task", args: { description: "Verifica cifrele din /articole/articol.md.", subagent_type: "fact-checker" } }]],
  final: "Articolul e verificat.",
};

export const FACT_CHECKER: Scenariu = {
  cand: "Esti fact-checker-ul",
  pasi: [
    [{ name: "read_file", args: { file_path: "/articole/articol.md" } }],
    [{ name: "cautaSurse", args: { intrebare: "78% beta" } }],
    [{ name: "write_file", args: { file_path: "/verificare.md", content: "78% [date-beta]" } }],
  ],
  final: "78% [date-beta]. Nicio cifra fara sursa.",
};
