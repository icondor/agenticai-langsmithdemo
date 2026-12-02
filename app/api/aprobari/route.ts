// app/api/aprobari/route.ts
//
// ===========================================================================
// APROBARI: ce asteapta un om si ce a decis omul
// ===========================================================================
//
//   GET                         notele, propunerile in asteptare, programarile
//   POST { cheie, decizie, ... } decizia omului: approve | edit (titlu) | reject (motiv)
//
// Pagina /aprobari cere GET la cateva secunde, deci vede si statusurile
// schimbate de cron (alt proces), fara websocket.
//
// Fara autentificare in demo: in tabelul decizii, «cine» e mereu "trainer".
// Intr-un produs real, ruta cere utilizatorul logat si il scrie pe el.

import { NextRequest } from "next/server";
import { z } from "zod";
import { listeazaNote } from "@/lib/automatizare/note";
import { listeazaProgramari } from "@/lib/automatizare/programari";
import { propunerea, decide } from "@/lib/automatizare/redactie-automata";

export const runtime = "nodejs";

export async function GET() {
  try {
    const note = await listeazaNote();
    // Pentru notele oprite, citim propunerea din checkpoint (getState).
    const propuneri = await Promise.all(
      note.filter((n) => n.status === "asteapta_aprobare").map(async (n) => ({ cheie: n.cheie, propunere: await propunerea(n.cheie) })),
    );
    return Response.json({ note, propuneri, programari: await listeazaProgramari() });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

const Cheie = z.string().regex(/^nota-[A-Za-z0-9_-]{1,40}$/);
const Cerere = z.discriminatedUnion("decizie", [
  z.object({ cheie: Cheie, decizie: z.literal("approve") }),
  z.object({ cheie: Cheie, decizie: z.literal("edit"), titlu: z.string().min(3).max(80) }),
  z.object({ cheie: Cheie, decizie: z.literal("reject"), motiv: z.string().min(3).max(500) }),
]);

export async function POST(request: NextRequest) {
  const corp = Cerere.safeParse(await request.json().catch(() => null));
  if (!corp.success) return Response.json({ error: "Cerere invalida" }, { status: 400 });
  const { cheie, ...decizie } = corp.data;
  // Agentul se reia aici, sincron: dupa approve mai face 1-2 apeluri de model.
  const rezultat = await decide(cheie, decizie);
  return Response.json({ rezultat }, { status: rezultat === "reluat" ? 200 : 409 });
}
