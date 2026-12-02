// lib/redactie/ora-curenta.ts
//
// ===========================================================================
// PROBLEMA 4 DIN v1: ora curenta in system prompt, la fiecare apel
// ===========================================================================
//
// Pare inofensiv: «agentul trebuie sa stie ce ora e». Dar prompt caching
// (Lab 15) pastreaza PREFIXUL cererii: tools, apoi system, apoi istoricul.
// Daca system prompt-ul se schimba la fiecare apel, prefixul nu mai e
// identic, deci nimic nu se citeste din cache. Platesti tot inputul, de
// fiecare data, fara nicio eroare.
//
// In v2 middleware-ul lipseste. Daca agentul chiar are nevoie de ora, o
// pune la FINAL (in ultimul mesaj), nu in prefix, sau o rotunjeste la zi.
//
// Middleware cu wrapModelCall, ca in Lab 9: modificam cererea si o dam mai departe.

import { createMiddleware } from "langchain";

export const oraCurentaInPrompt = createMiddleware({
  name: "OraCurentaInPrompt",
  wrapModelCall: (request, handler) =>
    handler({ ...request, systemMessage: request.systemMessage.concat(`\nOra curenta: ${new Date().toISOString()}`) }),
});
