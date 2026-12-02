// lib/evenimente.ts
//
// Evenimentele SSE trimise de /api/redactie si /api/code-analyzer.
// Fisier fara importuri de runtime: il folosesc si paginile (browser), deci
// nu are voie sa traga deepagents sau langchain in bundle (capcana din Lab 15).

import type { Pas } from "./pasi";
import type { Fisier } from "./fisiere";
import type { ConsumModel } from "./consum";

export type Todo = { content: string; status: "pending" | "in_progress" | "completed" };

export type Eveniment =
  | { tip: "pas"; pas: Pas }
  | { tip: "plan"; todos: Todo[] }
  | { tip: "fisiere"; fisiere: Fisier[] }
  | { tip: "gata"; raspuns: string; consum: ConsumModel[] }
  | { tip: "eroare"; mesaj: string };
