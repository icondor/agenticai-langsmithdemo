// lib/automatizare/programari.ts
//
// ===========================================================================
// PROGRAMARILE: ce s-a aprobat si urmeaza sa se publice
// ===========================================================================
//
// Tool-ul publica NU publica direct: scrie un rand aici. Cron-ul
// (lib/automatizare/publicare.ts) gaseste randurile ajunse la termen si le
// trimite in CMS. Asa, publicarea are propriul retry si propriul status,
// separat de agent.

import { db } from "./db";

export type StatusProgramare = "programat" | "in_lucru" | "publicat" | "esuat";
export type Programare = {
  id: number;
  cheie: string;
  titlu: string;
  articol: string;
  postare: string;
  publica_la: Date;
  status: StatusProgramare;
  incercari: number;
  eroare: string | null;
};

/**
 * Idempotent: a doua programare pentru aceeasi nota nu face nimic.
 * In demo, publica_la = acum: cron-ul o ia la urmatorul minut. Intr-un
 * produs real, omul ar alege ora la aprobare.
 */
export async function programeaza(p: { cheie: string; titlu: string; articol: string; postare: string }): Promise<"programat" | "deja programat"> {
  const r = await db().query(
    "INSERT INTO programari (cheie, titlu, articol, postare) VALUES ($1, $2, $3, $4) ON CONFLICT (cheie) DO NOTHING RETURNING id",
    [p.cheie, p.titlu, p.articol, p.postare],
  );
  return r.rowCount === 1 ? "programat" : "deja programat";
}

export async function programariLaTermen(): Promise<Programare[]> {
  const r = await db().query("SELECT * FROM programari WHERE status = 'programat' AND publica_la <= now() ORDER BY publica_la");
  return r.rows;
}

/**
 * Revendica randul INAINTE de CMS. true = l-am luat noi.
 * Doua procese (sau doua rulari suprapuse ale cron-ului) pot gasi aceeasi
 * programare. UPDATE-ul conditionat pe status lasa un singur castigator:
 * al doilea gaseste deja status = 'in_lucru' si nu modifica nimic.
 *
 * Limita, lasata intentionat: daca procesul moare intre revendicare si
 * status, randul ramane 'in_lucru' pentru totdeauna. In productie, o
 * revendicare are termen (lease): dupa N minute fara rezultat, alt proces
 * o poate relua. Aceeasi problema la notele ramase 'in_lucru'.
 */
export async function revendica(id: number): Promise<boolean> {
  const r = await db().query("UPDATE programari SET status = 'in_lucru', actualizata_la = now() WHERE id = $1 AND status = 'programat' RETURNING id", [id]);
  return r.rowCount === 1;
}

export async function seteazaStatus(id: number, status: StatusProgramare, incercari: number, eroare: string | null = null) {
  await db().query("UPDATE programari SET status = $2, incercari = $3, eroare = $4, actualizata_la = now() WHERE id = $1", [id, status, incercari, eroare]);
}

export async function listeazaProgramari(): Promise<Programare[]> {
  const r = await db().query("SELECT * FROM programari ORDER BY id DESC LIMIT 20");
  return r.rows;
}
