// lib/modele.ts
//
// ===========================================================================
// DOUA MODELE PE ACELASI PROVIDER: principal si ieftin
// ===========================================================================
//
// Editorul-sef si writer-ul folosesc modelul principal, din profilul tau
// (ANTHROPIC_MODEL, GEMINI_MODEL, OPENAI_MODEL...). Researcher-ul face cele
// mai multe apeluri si cele mai simple (cauta si copiaza fapte), deci il
// punem pe un model mai ieftin, din variabila MODEL_IEFTIN.
//
// Exemplu de profil (~/.llm_anthropic):
//   export LLM_PROVIDER=anthropic
//   export ANTHROPIC_API_KEY=sk-ant-...
//   export ANTHROPIC_MODEL=claude-sonnet-4-6
//   export MODEL_IEFTIN=claude-haiku-4-5
//
// Fara MODEL_IEFTIN, researcher-ul primeste tot modelul principal. Totul
// merge, doar ca nu economisesti nimic.

import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { createModel, readProviderFromEnv, getActiveModelName } from "./llm";

export function modelPrincipal(): BaseChatModel {
  return createModel(readProviderFromEnv());
}

export function modelIeftin(): BaseChatModel {
  const nume = process.env.MODEL_IEFTIN;
  return nume ? createModel(readProviderFromEnv(), { model: nume }) : modelPrincipal();
}

/** Numele celor doua modele, pentru pagina. */
export function numeModele() {
  const principal = getActiveModelName(readProviderFromEnv());
  return { principal, ieftin: process.env.MODEL_IEFTIN ?? principal };
}
