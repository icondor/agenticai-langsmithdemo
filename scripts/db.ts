// scripts/db.ts   (pnpm db)
//
// Creeaza tabelele aplicatiei (note, programari, decizii) si tabelele
// checkpointer-ului (setup()). Se ruleaza o data; a doua oara nu strica nimic.

import { creeazaTabele, db } from "../lib/automatizare/db";
import { checkpointer } from "../lib/automatizare/checkpointer";

await creeazaTabele();
await checkpointer().setup();
console.log("Tabelele sunt gata: note, programari, decizii + checkpoint-urile PostgresSaver.");
await checkpointer().end();
await db().end();
