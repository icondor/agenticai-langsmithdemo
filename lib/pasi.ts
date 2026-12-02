// lib/pasi.ts
//
// ===========================================================================
// PASII UNEI RULARI, INCLUSIV CEI DIN SUBAGENTI
// ===========================================================================
//
// Rulam agentul cu stream(..., { streamMode: ["updates", "values"], subgraphs: true }).
// Cu subgraphs: true, fiecare eveniment vine ca [namespace, mode, chunk]:
//
//   namespace []                     agentul principal (editorul)
//   namespace ["tools:<id>"]         un subagent, pornit de tool-ul task
//
// Namespace-ul NU contine numele subagentului, doar un id. Numele il aflam
// din apelul task al editorului: { subagent_type: "researcher", ... }.
// Tinem o coada: fiecare task cerut de editor asteapta primul namespace nou.
// Merge cand editorul cheama subagentii pe rand, ca aici. Daca ar chema doi
// in paralel, in acelasi pas, ordinea n-ar mai fi garantata; pentru pagina
// ar fi doar o eticheta gresita, rularea nu e afectata.

export type Pas = { agent: string; text: string; middleware: boolean };
/** [+ Lab 17] Un apel de tool, intreg: cine l-a facut, ce tool, cu ce argumente. */
export type ApelAgent = { agent: string; tool: string; args: Record<string, unknown> };

type MesajDinUpdate = {
  getType(): string;
  text?: string;
  name?: string;
  tool_calls?: { name: string; args: Record<string, unknown> }[];
  usage_metadata?: { input_tokens?: number; input_token_details?: { cache_read?: number } };
};
type Update = Record<string, { messages?: MesajDinUpdate[] } | undefined>;

/** Un apel de tool, scurt: «task: researcher», «execute: npx tsc», «write_file /publicat/x.md». */
function descrieApel(a: { name: string; args: Record<string, unknown> }): string {
  if (a.name === "task") return `task: ${a.args.subagent_type}`;
  if (a.name === "execute") return `execute: ${String(a.args.command ?? "").slice(0, 60)}`;
  if (typeof a.args.file_path === "string") return `${a.name} ${a.args.file_path}`;
  return a.name;
}

export class CititorPasi {
  /** [+ Lab 17] Toate apelurile de tool, in ordine. Le folosesc evaluatorii de traiectorie. */
  apeluri: ApelAgent[] = [];
  /** [+ Lab 17] Tokeni de input pe agent si cati au venit din cache (din usage_metadata). */
  tokeniPeAgent: Record<string, { input: number; dinCache: number }> = {};
  private asteptati: string[] = [];
  private numePeNamespace = new Map<string, string>();

  constructor(private numeRadacina: string) {}

  /** Transforma un eveniment "updates" in pasi de afisat. */
  pasi(namespace: string[], update: Update): Pas[] {
    const agent = this.numeAgent(namespace);
    const rezultat: Pas[] = [];
    for (const [nod, valoare] of Object.entries(update)) {
      const mesaje = valoare?.messages ?? [];
      if (nod === "model_request") {
        const apeluri = mesaje.at(-1)?.tool_calls ?? [];
        for (const a of apeluri) if (a.name === "task") this.asteptati.push(String(a.args.subagent_type ?? "subagent"));
        for (const a of apeluri) this.apeluri.push({ agent, tool: a.name, args: a.args });
        const u = mesaje.at(-1)?.usage_metadata;
        const t = (this.tokeniPeAgent[agent] ??= { input: 0, dinCache: 0 });
        t.input += u?.input_tokens ?? 0;
        t.dinCache += u?.input_token_details?.cache_read ?? 0;
        const text = apeluri.length ? `cheama ${apeluri.map(descrieApel).join(", ")}` : "da raspunsul final";
        rezultat.push({ agent, text, middleware: false });
      } else if (nod === "tools") {
        for (const m of mesaje) {
          // Rezultatul scurt al tool-ului: asa se vede «permission denied» in pagina.
          const scurt = (m.text ?? "").replace(/\s+/g, " ").slice(0, 110);
          rezultat.push({ agent, text: `${m.name ?? "tool"}: ${scurt}`, middleware: false });
        }
      } else {
        // Hook-uri de middleware (Lab 9): "SkillsMiddleware.before_model" etc.
        rezultat.push({ agent, text: nod, middleware: true });
      }
    }
    return rezultat;
  }

  private numeAgent(namespace: string[]): string {
    if (namespace.length === 0) return this.numeRadacina;
    const cheie = namespace[0];
    if (!this.numePeNamespace.has(cheie)) this.numePeNamespace.set(cheie, this.asteptati.shift() ?? "subagent");
    return this.numePeNamespace.get(cheie)!;
  }
}
