// lib/automatizare/checkpointer.ts
//
// ===========================================================================
// STAREA AGENTULUI IN POSTGRES: PostgresSaver
// ===========================================================================
//
// Fata de Lab 13 (SqliteSaver, un fisier pe disc): starea sta in Postgres,
// deci orice proces care ajunge la baza poate relua o rulare oprita. Un
// restart al serverului intre oprire si aprobare nu pierde nimic.
//
// Agentul nu stie unde sta starea: interfata checkpointer-ului e aceeasi
// (MemorySaver, SqliteSaver, PostgresSaver). Acelasi principiu ca la
// backend-urile de fisiere din Lab 15.
//
// setup() creeaza tabelele pentru checkpoint-uri. Il cheama `pnpm db`
// (scripts/db.ts), o singura data. E idempotent: a doua oara nu face nimic.
//
// CAPCANA: cu MemorySaver, starea traieste in memoria procesului. In demo3,
// un restart intre oprire si aprobare ar pierde tot: aprobarea nu s-ar mai
// putea relua.

import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { adresaBazei } from "./db";

const global = globalThis as unknown as { checkpointerLab16?: PostgresSaver };

export function checkpointer(): PostgresSaver {
  global.checkpointerLab16 ??= PostgresSaver.fromConnString(adresaBazei());
  return global.checkpointerLab16;
}
