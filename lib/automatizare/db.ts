// lib/automatizare/db.ts
//
// ===========================================================================
// BAZA DE DATE: Postgres, aceeasi in care stau si checkpoint-urile agentului
// ===========================================================================
//
// Adresa vine din DATABASE_URL, exportata in profilul din shell, ca si cheile:
//   export DATABASE_URL=postgresql://curs:curs@localhost:5432/curs
//
// Trei tabele, create de `pnpm db` (scripts/db.ts):
//   note        fiecare nota de lansare primita prin webhook. Cheia primara
//               (cheie = "nota-42") e cheia de IDEMPOTENCY.
//   programari  postarile aprobate, de publicat. UNIQUE pe cheie: aceeasi nota
//               nu se programeaza de doua ori.
//   decizii     cine a aprobat ce si cand (audit, slide 47 din Lab 16).
//
// [+ Lab 17] note.run_id: id-ul rularii agentului, ca sa legam decizia
// omului de trace-ul din LangSmith (lib/evaluari/feedback.ts). ALTER TABLE
// ... IF NOT EXISTS: merge si pe baza creata in Lab 16, fara sa pierdem date.
//
// Un singur Pool pe proces. In `next dev`, modulele se reincarca la fiecare
// modificare; tinem Pool-ul pe globalThis ca sa nu deschidem conexiuni noi
// la fiecare reincarcare.

import pg from "pg";

const global = globalThis as unknown as { poolLab16?: pg.Pool };

export function adresaBazei(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL lipseste. Exporta-l in profil, de exemplu: export DATABASE_URL=postgresql://curs:curs@localhost:5432/curs");
  return url;
}

export function db(): pg.Pool {
  global.poolLab16 ??= new pg.Pool({ connectionString: adresaBazei() });
  return global.poolLab16;
}

export async function creeazaTabele() {
  await db().query(`
    CREATE TABLE IF NOT EXISTS note (
      cheie          text PRIMARY KEY,
      text           text NOT NULL,
      status         text NOT NULL DEFAULT 'in_lucru',   -- in_lucru | asteapta_aprobare | gata | esuat
      eroare         text,
      primita_la     timestamptz NOT NULL DEFAULT now(),
      actualizata_la timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS programari (
      id             serial PRIMARY KEY,
      cheie          text NOT NULL UNIQUE,               -- o nota, cel mult o programare
      titlu          text NOT NULL,
      articol        text NOT NULL,
      postare        text NOT NULL,
      publica_la     timestamptz NOT NULL DEFAULT now(),
      status         text NOT NULL DEFAULT 'programat',  -- programat | in_lucru | publicat | esuat
      incercari      int NOT NULL DEFAULT 0,
      eroare         text,
      actualizata_la timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS decizii (
      id      serial PRIMARY KEY,
      cheie   text NOT NULL,
      decizie text NOT NULL,                             -- approve | edit | reject
      titlu   text,
      motiv   text,
      cine    text NOT NULL,
      la      timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE note ADD COLUMN IF NOT EXISTS run_id text;
  `);
}
