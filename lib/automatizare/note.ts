// lib/automatizare/note.ts
//
// ===========================================================================
// NOTELE DE LANSARE: idempotency la intrare si statusul fiecarei note
// ===========================================================================

import { db } from "./db";

export type StatusNota = "in_lucru" | "asteapta_aprobare" | "gata" | "esuat";
export type Nota = { cheie: string; text: string; status: StatusNota; eroare: string | null; primita_la: Date };

/**
 * Inregistreaza nota DOAR daca e noua. true = noua, false = duplicat.
 *
 * CAPCANA: varianta in doi pasi, «if (await dejaProcesata(cheie)) ...; await
 * marcheaza(cheie)», are o fereastra intre cele doua apeluri. Doua livrari
 * care sosesc in aceeasi milisecunda trec amandoua de verificare si pornesc
 * doi agenti. Un singur INSERT ... ON CONFLICT DO NOTHING face verificarea
 * si marcarea atomic: baza de date garanteaza un singur castigator.
 */
export async function inregistreazaNota(cheie: string, text: string): Promise<boolean> {
  const r = await db().query("INSERT INTO note (cheie, text) VALUES ($1, $2) ON CONFLICT (cheie) DO NOTHING RETURNING cheie", [cheie, text]);
  return r.rowCount === 1;
}

export async function seteazaStatusNota(cheie: string, status: StatusNota, eroare: string | null = null) {
  await db().query("UPDATE note SET status = $2, eroare = $3, actualizata_la = now() WHERE cheie = $1", [cheie, status, eroare]);
}

/**
 * Trece nota din «asteapta_aprobare» in «in_lucru». true = am preluat-o noi.
 * Acelasi tipar ca la cron (revendica): un dublu-click pe «Aproba» sau doi
 * oameni care aproba in acelasi timp nu reiau agentul de doua ori.
 */
export async function preiaPentruDecizie(cheie: string): Promise<boolean> {
  const r = await db().query(
    "UPDATE note SET status = 'in_lucru', actualizata_la = now() WHERE cheie = $1 AND status = 'asteapta_aprobare' RETURNING cheie",
    [cheie],
  );
  return r.rowCount === 1;
}

export async function listeazaNote(): Promise<Nota[]> {
  const r = await db().query("SELECT cheie, text, status, eroare, primita_la FROM note ORDER BY primita_la DESC LIMIT 20");
  return r.rows;
}

/** [+ Lab 17] Id-ul rularii agentului (trace-ul din LangSmith) pentru nota. */
export async function seteazaRunId(cheie: string, runId: string) {
  await db().query("UPDATE note SET run_id = $2 WHERE cheie = $1", [cheie, runId]);
}

export async function runIdNota(cheie: string): Promise<string | null> {
  const r = await db().query("SELECT run_id FROM note WHERE cheie = $1", [cheie]);
  return r.rows[0]?.run_id ?? null;
}

/** Audit: cine a decis ce. Ramane si dupa ce postarea s-a publicat. */
export async function inregistreazaDecizia(d: { cheie: string; decizie: string; titlu?: string; motiv?: string; cine: string }) {
  await db().query("INSERT INTO decizii (cheie, decizie, titlu, motiv, cine) VALUES ($1, $2, $3, $4, $5)", [d.cheie, d.decizie, d.titlu ?? null, d.motiv ?? null, d.cine]);
}
