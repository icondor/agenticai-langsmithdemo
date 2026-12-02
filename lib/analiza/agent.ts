// lib/analiza/agent.ts
//
// ===========================================================================
// DEMO 2: CODE ANALYZER, un agent care citeste SI ruleaza un proiect
// ===========================================================================
//
// Piesa noua: un backend de tip sandbox. Cu el, Deep Agent-ul primeste
// tool-ul execute: poate rula comenzi in shell (tsc, grep...), nu doar citi
// fisiere. Asta ii permite sa-si verifice munca ruland cod, bucla care a
// ridicat scorul din experimentul LangChain de la 52,8% la 66,5% (slide 5 din Lab 16).
//
// LocalShellBackend ruleaza comenzile PE CALCULATORUL TAU, fara izolare.
// De aceea, trei masuri:
//   1. lucreaza pe o COPIE (analiza/copie), refacuta la fiecare rulare,
//      niciodata pe analiza/exemplu si niciodata pe proiectul tau;
//   2. timeout pe comanda si limita de output;
//   3. mediu gol: inheritEnv: false (implicit), plus DOAR PATH, ca sa gaseasca
//      npx si grep. Cheile de API din profilul tau nu ajung in shell.
//
// CAPCANA (verificata in codul bibliotecii): virtualMode si permissions se
// aplica DOAR tools-urilor de fisiere (read_file, write_file...). Comenzile
// din execute nu sunt limitate: `cat /etc/hosts` merge. Pentru cod pe care
// nu il controlezi: LangSmithSandbox (cloud) sau un BaseSandbox propriu
// (Docker, VM).
//
// CAPCANA: fara PATH in env, shell-ul cauta doar in /usr/bin si /bin. Pe Mac,
// npx (Homebrew, nvm) sta in alta parte, deci execute ar raspunde «command
// not found». Dam PATH-ul explicit, si nimic altceva.

import path from "node:path";
import { cpSync, rmSync } from "node:fs";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { createDeepAgent, LocalShellBackend } from "deepagents";
import { todoListMiddleware } from "langchain";

export const PROIECT_EXEMPLU = path.join(process.cwd(), "analiza", "exemplu");
export const COPIE = path.join(process.cwd(), "analiza", "copie");

const PROMPT_ANALIZA = `Esti un code analyzer pentru proiecte TypeScript.
Proiectul de analizat este in folderul curent. Ai tool-ul execute pentru comenzi.

Pasii:
1. Fa un plan cu write_todos.
2. Compileaza: npx --no-install tsc --noEmit
3. Cauta TODO-uri: grep -rn TODO src
4. Citeste fisierele din src cu read_file si gaseste functiile mai lungi de 30 de linii.
5. Scrie raportul in /raport.md, cu trei sectiuni: erori de compilare, TODO-uri, functii lungi.
   La fiecare problema: fisierul, linia si o propunere scurta de rezolvare.

Reguli: nu modifici fisierele proiectului; nu rulezi comenzi care sterg, instaleaza sau ies din folder.
Raspunsul final: cate probleme ai gasit, pe categorii.`;

/** Sterge copia veche si face una noua din analiza/exemplu. */
export function pregatesteCopia(): string {
  rmSync(COPIE, { recursive: true, force: true });
  cpSync(PROIECT_EXEMPLU, COPIE, { recursive: true });
  return COPIE;
}

export async function creeazaCodeAnalyzer(model: BaseChatModel) {
  // create() = constructor + initialize(); fara initialize, execute nu merge.
  const backend = await LocalShellBackend.create({
    rootDir: pregatesteCopia(),
    virtualMode: true, // pentru tools de fisiere: «/raport.md» = analiza/copie/raport.md
    timeout: 30, // secunde pe comanda
    maxOutputBytes: 20_000,
    inheritEnv: false, // implicit; scris ca sa se vada
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin" },
  });

  return createDeepAgent({
    model,
    systemPrompt: PROMPT_ANALIZA,
    backend,
    middleware: [todoListMiddleware()], // planul (write_todos), ca in Lab 15
  });
}
