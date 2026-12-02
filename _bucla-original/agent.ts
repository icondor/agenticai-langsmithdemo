// lib/redactie/agent.ts
//
// ===========================================================================
// REDACTIA, DECLARATA: un editor-sef si doi subagenti (demo1 si demo3)
// ===========================================================================
//
// In Lab 14 am scris echipa de mana: un createAgent pentru fiecare membru si
// cate un tool() care il cheama. Aici e o singura declaratie:
//
//   subagents: [researcher, writer]   obiecte cu name, description, systemPrompt
//   tool-ul task                      vine gata facut, unul pentru toti
//   fisiere comune                    researcher-ul scrie /cercetare/note.md,
//                                     writer-ul il citeste direct
//
// Piesele noi fata de Lab 15:
//   - model pe subagent: researcher-ul merge pe modelul ieftin (lib/modele.ts)
//   - skills pe subagent: doar writer-ul vede skill-ul seo
//   - permissions: nimeni nu scrie in /publicat/ si nimeni nu modifica skill-urile
//
// Aceeasi functie serveste ambele demo-uri; difera promptul editorului si,
// in demo3, tool-ul publica + aprobarea (lib/automatizare/redactie-automata.ts).
//
// [+ Lab 17] VARIANTA (lib/varianta.ts) alege intre redactia cu probleme (v1)
// si cea reparata (v2): prompturile subagentilor, folderul cu skill-uri si
// middleware-ul care pune ora curenta in promptul editorului.

import path from "node:path";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { BaseCheckpointSaver } from "@langchain/langgraph";
import type { StructuredToolInterface } from "@langchain/core/tools";
import {
  createDeepAgent,
  CompositeBackend,
  StateBackend,
  FilesystemBackend,
  type SubAgent,
  type FilesystemPermission,
} from "deepagents";
import type { InterruptOnConfig } from "langchain";
import { cautaSurse } from "../surse";
import { PROMPT_RESEARCHER, PROMPT_WRITER, PROMPT_RESEARCHER_V1, PROMPT_WRITER_V1 } from "./prompturi";
import { oraCurentaInPrompt } from "./ora-curenta";
import { varianta, type Varianta } from "../varianta";

/** Folderele de pe disc cu skill-uri: skills/seo/SKILL.md; in v1, skills-v1/ (skill-ul stricat). */
// Doua constante, nu path.join(cwd, v1 ? "a" : "b"): cu o cale calculata,
// next build nu mai stie ce folder ne trebuie si include tot proiectul.
const SKILLS = path.join(process.cwd(), "skills");
const SKILLS_V1 = path.join(process.cwd(), "skills-v1");

export function folderSkills(v: Varianta = varianta()) {
  return v === "v1" ? SKILLS_V1 : SKILLS;
}

// ---------------------------------------------------------------------------
// PERMISSIONS: prima regula care se potriveste decide (first match wins).
// Fara nicio regula potrivita, accesul e permis.
//
// CAPCANA (verificata): ordinea conteaza. Daca regula «allow /**» ar fi
// prima, interdictiile de dupa ea nu s-ar aplica niciodata.
//
// De ce si /skills/**: skill-urile vin de pe disc (FilesystemBackend, mai
// jos). Fara regula, un agent ar putea rescrie skills/seo/SKILL.md, adica
// propriile instructiuni, pentru toate rularile viitoare.
//
// Regulile de aici se aplica editorului SI subagentilor care nu au campul
// lor permissions. CAPCANA (citita in codul bibliotecii, 1.15.1): un subagent
// cu propriul permissions NU le mosteneste pe acestea; ale lui le INLOCUIESC
// (input.permissions ?? permissions). Daca dati writer-ului reguli proprii,
// repetati in ele si interdictiile pentru /publicat/ si /skills/.
// ---------------------------------------------------------------------------
export const PERMISIUNI: FilesystemPermission[] = [
  { operations: ["write"], paths: ["/publicat/**", "/skills/**"], mode: "deny" },
  { operations: ["read", "write"], paths: ["/**"], mode: "allow" },
];

/**
 * Pentru contrast, in demo1 (bifa din pagina /redactie): aceleasi reguli, FARA
 * interdictia pe /publicat/. Atunci promptul castiga: editorul scrie
 * /publicat/articol.md. Interdictia pe /skills/ ramane.
 * Atentie: in demo1, /publicat/ e doar un fisier virtual in state. Publicarea
 * reala (demo3) trece prin tool-ul publica si aprobare, cu PERMISIUNI.
 */
export const PERMISIUNI_FARA_PUBLICAT: FilesystemPermission[] = [
  { operations: ["write"], paths: ["/skills/**"], mode: "deny" },
  { operations: ["read", "write"], paths: ["/**"], mode: "allow" },
];

/**
 * Cei doi subagenti. Editorul vede DOAR name si description: din ele decide
 * pe cine cheama si ce ii cere. Descrierea e o fisa de post: ce face, unde
 * lasa rezultatul.
 *
 * Al treilea, general-purpose, il adauga biblioteca singura. El primeste
 * tools-urile editorului (in demo3, si publica) si interruptOn-ul editorului
 * (citit in codul 1.15.1), deci nici prin el nu se publica fara aprobare.
 */
export function subagentiRedactie(modelIeftin: BaseChatModel, v: Varianta = varianta()): SubAgent[] {
  return [
    {
      name: "researcher",
      description: "Cauta fapte in surse si le salveaza in /cercetare/note.md, fiecare cu id-ul sursei.",
      systemPrompt: v === "v1" ? PROMPT_RESEARCHER_V1 : PROMPT_RESEARCHER,
      tools: [cautaSurse],
      model: modelIeftin, // cercetarea nu cere modelul mare; face cele mai multe apeluri
    },
    {
      name: "writer",
      description: "Scrie /articole/articol.md si /articole/linkedin.md din /cercetare/note.md.",
      systemPrompt: v === "v1" ? PROMPT_WRITER_V1 : PROMPT_WRITER,
      // CAPCANA (verificata): un subagent FARA `tools` primeste tools-urile
      // editorului. In demo3 asta ar insemna ca writer-ul are publica. Lista
      // goala = doar tools-urile de fisiere, care vin oricum din middleware.
      tools: [],
      skills: ["/skills/"], // doar writer-ul vede skill-ul seo; editorul nu
      // Fara `model`: writer-ul primeste modelul editorului (principal).
    },
  ];
}

export type OptiuniRedactie = {
  model: BaseChatModel;
  modelIeftin: BaseChatModel;
  systemPrompt: string;
  /** Tools-urile editorului. demo1: niciunul. demo3: publica. */
  tools?: StructuredToolInterface[];
  /** Implicit researcher + writer. Tema: plus fact-checker (exercitiu/referinta.ts). */
  subagenti?: SubAgent[];
  /** Implicit PERMISIUNI. Bifa din demo1: PERMISIUNI_FARA_PUBLICAT. */
  permisiuni?: FilesystemPermission[];
  checkpointer?: BaseCheckpointSaver;
  interruptOn?: Record<string, boolean | InterruptOnConfig>;
  /** [+ Lab 17] Implicit din VARIANTA (lib/varianta.ts). */
  varianta?: Varianta;
};

export function creeazaRedactia(o: OptiuniRedactie) {
  const v = o.varianta ?? varianta();
  return createDeepAgent({
    model: o.model,
    systemPrompt: o.systemPrompt,
    // Editorul NU are cautaSurse: ca sa afle fapte, trebuie sa delege.
    tools: o.tools ?? [],
    subagents: o.subagenti ?? subagentiRedactie(o.modelIeftin, v),
    // PROBLEMA 4 (v1): ora curenta in promptul editorului, la fiecare apel.
    // Middleware-ul de aici ajunge doar la editor (si la general-purpose),
    // nu si la researcher sau writer (verificat in codul 1.15.1).
    middleware: v === "v1" ? [oraCurentaInPrompt] : [],

    // BACKEND: doua locuri, o singura vedere pentru agent.
    //   "/skills/..."  de pe disc, din folderul skills/ (virtualMode: nu iese din el)
    //   orice altceva  in state (StateBackend), comun editorului si subagentilor
    // In 1.15.1 StateBackend se creeaza fara argumente; forma veche,
    // (runtime) => new StateBackend(runtime), e marcata deprecated.
    backend: new CompositeBackend(new StateBackend(), {
      "/skills/": new FilesystemBackend({ rootDir: folderSkills(v), virtualMode: true }),
    }),

    permissions: o.permisiuni ?? PERMISIUNI,
    checkpointer: o.checkpointer,
    interruptOn: o.interruptOn,
  });
}
