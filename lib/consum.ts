// lib/consum.ts
//
// ===========================================================================
// CAT A COSTAT FIECARE MODEL, INCLUSIV SUBAGENTII
// ===========================================================================
//
// In Lab 15 numaram consumul din mesajele intoarse de agent (usage_metadata
// pe fiecare AIMessage). Cu subagenti, metoda nu mai ajunge: mesajele
// researcher-ului si ale writer-ului NU ajung in state-ul editorului.
// Editorul primeste doar raspunsul lor final (context isolation, Lab 14).
//
// ELEMENT NOU: un callback handler. LangChain cheama metodele lui la fiecare
// apel de model, oriunde ar fi in arbore: editor sau subagent. Callback-urile
// date la .stream() / .invoke() se propaga si in subagenti (verificat).
//
//   handleChatModelStart  primim runId-ul apelului si numele modelului
//                         (metadata.ls_model_name, pus de ChatAnthropic,
//                         ChatOpenAI, ChatGoogleGenerativeAI)
//   handleLLMEnd          primim raspunsul, cu usage_metadata (tokeni)
//
// Le legam prin runId si adunam pe model. Asa se vede, in pagina, ca
// researcher-ul a mers pe modelul ieftin si editorul pe cel principal.
//
// Costul, ca in Lab 15: apel cu apel, cu lib/cost.ts, cu tokenii din prompt
// caching taxati separat. Model necunoscut (de exemplu un alias prin gateway,
// Lab 16 blocul C): cost 0, afisat "n/a".

import { BaseCallbackHandler } from "@langchain/core/callbacks/base";
import type { LLMResult, ChatGeneration } from "@langchain/core/outputs";
import type { Serialized } from "@langchain/core/load/serializable";
import type { BaseMessage } from "@langchain/core/messages";
import { calculateCost } from "./cost";

export type ConsumModel = {
  model: string;
  apeluri: number;
  tokeniInput: number;
  tokeniOutput: number;
  /** Cati din tokeniInput au venit din prompt caching (citire / scriere). */
  tokeniCacheCititi: number;
  tokeniCacheScrisi: number;
  /** 0 daca modelul nu e in lib/cost.ts. */
  dolari: number;
};

type Usage = {
  input_tokens?: number;
  output_tokens?: number;
  input_token_details?: { cache_read?: number; cache_creation?: number };
};

export class ColectorConsum extends BaseCallbackHandler {
  name = "colector-consum";
  private modelPeApel = new Map<string, string>();
  private peModel = new Map<string, ConsumModel>();
  private numarate = new Set<string>();

  // Semnatura vine din BaseCallbackHandler; ne trebuie doar runId si metadata.
  override async handleChatModelStart(
    _llm: Serialized,
    _mesaje: BaseMessage[][],
    runId: string,
    _parentRunId?: string,
    _extraParams?: Record<string, unknown>,
    _tags?: string[],
    metadata?: Record<string, unknown>,
  ) {
    this.modelPeApel.set(runId, String(metadata?.ls_model_name ?? "necunoscut"));
  }

  override async handleLLMEnd(rezultat: LLMResult, runId: string) {
    // [+ Lab 17] CAPCANA (verificata pe 26 nov): in evaluate() din LangSmith,
    // cu tracing pornit, agentul ruleaza intr-un run parinte (traceable), iar
    // apelurile de model ale editorului ajung la acest callback de DOUA ori,
    // cu acelasi runId. Fara verificarea de mai jos, costul iesea $0.026 in
    // loc de $0.018, iar procent_cache 52% in loc de 62%. Numaram un apel o data.
    if (this.numarate.has(runId)) return;
    this.numarate.add(runId);
    const model = this.modelPeApel.get(runId) ?? "necunoscut";
    const generare = rezultat.generations[0]?.[0] as ChatGeneration | undefined;
    const usage = (generare?.message as { usage_metadata?: Usage } | undefined)?.usage_metadata;
    const intrare = usage?.input_tokens ?? 0;
    const iesire = usage?.output_tokens ?? 0;
    const cache = { cititi: usage?.input_token_details?.cache_read ?? 0, scrisi: usage?.input_token_details?.cache_creation ?? 0 };

    const r = this.peModel.get(model) ?? { model, apeluri: 0, tokeniInput: 0, tokeniOutput: 0, tokeniCacheCititi: 0, tokeniCacheScrisi: 0, dolari: 0 };
    r.apeluri += 1;
    r.tokeniInput += intrare;
    r.tokeniOutput += iesire;
    r.tokeniCacheCititi += cache.cititi;
    r.tokeniCacheScrisi += cache.scrisi;
    r.dolari += calculateCost(model, intrare, iesire, cache);
    this.peModel.set(model, r);
  }

  /** Consumul adunat pana acum, cate un rand pe model. */
  rezultat(): ConsumModel[] {
    return [...this.peModel.values()];
  }
}
