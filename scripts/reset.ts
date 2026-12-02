// scripts/reset.ts   (pnpm reset)
//
// Inainte de demo: goleste notele, programarile, deciziile si checkpoint-urile
// lor, plus folderele publicat/ si analiza/copie/. Cheile LiteLLM nu le atinge.

import { rmSync } from "node:fs";
import { db } from "../lib/automatizare/db";
import { checkpointer } from "../lib/automatizare/checkpointer";

const note = await db().query<{ cheie: string }>("SELECT cheie FROM note");
for (const n of note.rows) await checkpointer().deleteThread(n.cheie);
await db().query("TRUNCATE note, programari, decizii RESTART IDENTITY");
for (const d of ["publicat", "analiza/copie"]) rmSync(d, { recursive: true, force: true });
console.log(`Reset: ${note.rowCount} note sterse, cu checkpoint-urile lor; publicat/ si analiza/copie/ sterse.`);
await checkpointer().end();
await db().end();
