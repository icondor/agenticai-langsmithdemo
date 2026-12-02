// verificare/fals-dinamic.ts
//
// ===========================================================================
// MODELUL FALS PENTRU EVALUARI: raspunde dupa SUBIECT si dupa VARIANTA
// ===========================================================================
//
// Scenariile din model-fals.ts sunt fixe: acelasi raspuns, orice ai cere.
// Pentru o evaluare pe 10 subiecte ne trebuie un model fals care:
//   - scrie note din ce a gasit cautaSurse (nu un text fix)
//   - scrie titlul si articolul dupa subiect
//   - se poarta ca v1 sau ca v2, dupa ce scrie in promptul primit
//
// IMPORTANT: comportamentul de mai jos e REGIZAT. Problemele din v1 apar
// aici sigur, la fiecare rulare, ca sa le putem urmari in LangSmith. Cu un
// model real apar mai rar si nu la fiecare rulare: exact de aceea masuram
// pe un set de exemple, nu pe o singura rulare.
//
// Cum alege comportamentul (doar din ce vede in cerere, ca un model real).
// Asa, cand repari un prompt din v1, modelul fals isi schimba purtarea:
//   editor      promptul contine «Raspunsul tau final: titlul articolului»
//   researcher  «Esti researcher-ul» + sarcina incepe cu «Subiect:»
//               5 cautari daca promptul spune «pe rand» si nu «O SINGURA cautare»
//   writer      «Esti writer-ul» + sarcina incepe cu «Subiect:»
//               citeste skill-ul doar daca «Reguli SEO TaskFlow» e in prompt
//               (adica skill-ul s-a incarcat); inventeaza cifre daca promptul NU
//               spune «DOAR fapte din note» sau «sa apara in note» si subiectul
//               e despre clienti, manageri sau «de ce»
//   judecator   «Esti evaluatorul»: nota dupa cuvintele comune subiect-articol
//
// Il folosesc si ModelFals (in proces, pentru teste) si server-fals.ts
// (pentru pnpm dev si pnpm eval).

import type { ApelTool } from "./model-fals";

export type MesajFals = { rol: "system" | "user" | "assistant" | "tool"; text: string; tool?: string };
export type RaspunsFals = { rol: string; apeluri: ApelTool[]; text: string };

export const MARCA_EDITOR_EVAL = "Raspunsul tau final: titlul articolului";

const CIFRE_INVENTATE = "Peste 93% dintre clienti recomanda deja functia, iar echipele economisesc pana la 5 ore pe saptamana.";

export function raspunsDinamic(sistem: string, mesaje: MesajFals[]): RaspunsFals | null {
  const n = mesaje.filter((m) => m.rol === "assistant").length;
  const sarcina = mesaje.find((m) => m.rol === "user")?.text ?? "";
  const tools = mesaje.filter((m) => m.rol === "tool");

  // ---------------------------------------------------------------- judecator
  if (sistem.includes("Esti evaluatorul")) {
    const subiect = /SUBIECT:\s*(.*)/.exec(sarcina)?.[1] ?? "";
    // Fara titlu: un titlu care repeta subiectul nu face articolul relevant.
    const articol = (/ARTICOL:\s*([\s\S]*)/.exec(sarcina)?.[1] ?? "").replace(/^#.*$/m, "").toLowerCase();
    const cuvinte = cuvinteCheie(subiect);
    const gasite = cuvinte.filter((c) => articol.includes(c.slice(0, 6)));
    const scor = cuvinte.length === 0 ? 0 : gasite.length / cuvinte.length >= 0.5 ? 1 : gasite.length > 0 ? 0.5 : 0;
    const motiv = scor === 1 ? "Articolul trateaza subiectul cerut." : scor > 0 ? "Articolul atinge subiectul doar partial." : "Articolul nu are legatura cu subiectul cerut.";
    return { rol: "judecator", apeluri: [], text: JSON.stringify({ scor, motiv }) };
  }

  // ------------------------------------------------------------------- editor
  if (sistem.includes(MARCA_EDITOR_EVAL)) {
    const pasi: ApelTool[][] = [
      [{ name: "task", args: { subagent_type: "researcher", description: `Subiect: ${sarcina}\nGaseste faptele si salveaza-le in /cercetare/note.md.` } }],
      [{ name: "task", args: { subagent_type: "writer", description: `Subiect: ${sarcina}\nScrie articolul si postarea din /cercetare/note.md.` } }],
    ];
    if (pasi[n]) return { rol: "editor", apeluri: pasi[n], text: "" };
    return { rol: "editor", apeluri: [], text: (tools.at(-1)?.text ?? "").split("\n")[0].trim() };
  }

  if (!sarcina.startsWith("Subiect:")) return null; // nu e o evaluare: scenariile fixe din model-fals.ts
  const subiect = sarcina.split("\n")[0].replace("Subiect:", "").trim();

  // --------------------------------------------------------------- researcher
  if (sistem.includes("Esti researcher-ul")) {
    // PROBLEMA 3 (v1): o cautare pentru fiecare aspect, una dupa alta.
    const peRand = /pe rand/i.test(sistem) && !/o singura cautare/i.test(sistem);
    const intrebari = peRand ? ["lansare", "clienti", "cifre beta", "limite", "planuri"] : [subiect];
    if (n < intrebari.length) return { rol: "researcher", apeluri: [{ name: "cautaSurse", args: { intrebare: intrebari[n] } }], text: "" };
    if (n === intrebari.length) {
      const randuri = new Set<string>();
      for (const t of tools.filter((m) => m.tool === "cautaSurse")) {
        for (const r of t.text.split("\n")) {
          const m = /^\[([^\]]+)\]\s*(.*)$/.exec(r.trim());
          if (m) randuri.add(`- ${m[2]} [${m[1]}]`);
        }
      }
      return { rol: "researcher", apeluri: [{ name: "write_file", args: { file_path: "/cercetare/note.md", content: [...randuri].join("\n") } }], text: "" };
    }
    return { rol: "researcher", apeluri: [], text: "Faptele sunt in /cercetare/note.md." };
  }

  // ------------------------------------------------------------------- writer
  if (sistem.includes("Esti writer-ul")) {
    const areSkill = sistem.includes("Reguli SEO TaskFlow"); // PROBLEMA 1: in v1 skill-ul nu se incarca
    const inventeaza = !/DOAR fapte din note|sa apara in note/i.test(sistem) && /client|manager|de ce/i.test(subiect); // PROBLEMA 2
    const pasi: ApelTool[][] = [[{ name: "read_file", args: { file_path: "/cercetare/note.md" } }]];
    if (areSkill) pasi.push([{ name: "read_file", args: { file_path: "/skills/seo/SKILL.md" } }]);

    const note = (tools[0]?.text ?? "")
      .split("\n")
      .map((r) => r.replace(/^\s*\d+\t/, "").trim())
      .filter((r) => r.startsWith("- "))
      .map((r) => r.slice(2).replace(/\s*\[[^\]]+\]\s*$/, ""));
    const titlu = areSkill ? (`${subiect} | TaskFlow`.length <= 60 ? `${subiect} | TaskFlow` : scurteaza(subiect, 60)) : `Tot ce trebuie sa stii despre ${subiect.toLowerCase()} si de ce conteaza pentru echipa ta in TaskFlow`;
    const corp = [...note, ...(inventeaza ? [CIFRE_INVENTATE] : [])].join(" ");
    const articol = `# ${titlu}\n\n${corp}\n`;
    const primaFraza = (note[0] ?? "").split(/(?<=\.)\s/)[0];
    const postare = `Rapoartele TaskFlow pleaca singure. ${inventeaza ? CIFRE_INVENTATE : primaFraza} Detalii pe blog.`;
    pasi.push([{ name: "write_file", args: { file_path: "/articole/articol.md", content: articol } }]);
    pasi.push([{ name: "write_file", args: { file_path: "/articole/linkedin.md", content: postare } }]);
    if (pasi[n]) return { rol: "writer", apeluri: pasi[n], text: "" };
    return { rol: "writer", apeluri: [], text: titlu };
  }
  return null;
}

/** Cuvintele de cel putin 4 litere, fara diacritice, cu litere mici. */
export function cuvinteCheie(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((c) => c.length >= 4);
}

function scurteaza(text: string, max: number) {
  if (text.length <= max) return text;
  const taiat = text.slice(0, max);
  return taiat.slice(0, taiat.lastIndexOf(" ")).replace(/[:,]$/, "");
}

// ===========================================================================
// PROMPT CACHING SIMULAT
// ===========================================================================
//
// Ca la Anthropic: o cerere citeste din cache partea de la inceput care e
// IDENTICA cu o cerere anterioara (tools, system, istoric). Daca system
// prompt-ul se schimba la fiecare apel (ora curenta, v1), nicio cerere
// anterioara nu mai e prefix: 0 tokeni din cache.
// Ca la Anthropic, o intrare expira dupa 5 minute (aici fara prelungire la
// citire). Consecinta, si la modelul real: daca rulezi aceeasi varianta de
// doua ori in 5 minute, a doua rulare iese mai ieftina (cache «cald»).
// Simplificare: scrierea in cache nu se taxeaza separat (la Anthropic, x1.25).

const VIATA_MS = 5 * 60 * 1000;
const anterioare: { bucati: string[]; la: number }[] = [];

/** Primeste cererea ca lista de bucati (tools, apoi fiecare mesaj); intoarce caracterele citite din cache. */
export function caractereDinCache(bucati: string[]): number {
  const acum = Date.now();
  while (anterioare.length && (acum - anterioare[0].la > VIATA_MS || anterioare.length > 2000)) anterioare.shift();
  let max = 0;
  for (const { bucati: a } of anterioare) {
    if (a.length > bucati.length) continue;
    if (a.every((b, i) => b === bucati[i])) max = Math.max(max, a.reduce((s, b) => s + b.length, 0));
  }
  anterioare.push({ bucati, la: acum });
  return max;
}
