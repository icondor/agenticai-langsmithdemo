// app/api/nota/route.ts
//
// ===========================================================================
// WEBHOOK: un alt sistem anunta o nota de lansare noua
// ===========================================================================
//
//   curl -X POST localhost:3000/api/nota -H "Content-Type: application/json" \
//        -d '{"idNota": 42, "text": "Rapoartele programate: ..."}'
//
//   202 { status: "acceptat" }           nota noua; agentul porneste in fundal
//   200 { status: "ignorat, duplicat" }  nota deja primita; nu facem nimic
//
// Doua decizii de design (slide 28 din Lab 16):
//   1. IDEMPOTENCY INAINTE DE ORICE APEL DE MODEL. Webhook-urile se livreaza
//      «cel putin o data»: acelasi POST poate veni de doua ori. Inregistram
//      nota atomic (lib/automatizare/note.ts); un duplicat nu costa nimic.
//   2. RASPUNS IMEDIAT. Agentul lucreaza zeci de secunde. Un expeditor care
//      asteapta atat crede ca mesajul s-a pierdut si il retrimite: exact
//      dublura pe care o evitam. Raspundem 202 si lucram dupa.
//
// after() din next/server ruleaza functia DUPA ce raspunsul a plecat. E
// varianta Next pentru «void agent.invoke(...)» de pe slide: aceeasi idee,
// dar Next stie ca mai are de lucru. In productie: o coada de mesaje
// (BullMQ, SQS), cu propriul retry.
//
// INTRAREA UNUI WEBHOOK NU E DE INCREDERE: vine din afara aplicatiei.
// CAPCANA (gasita la recitirea codului): idNota ajunge in cheie, iar cheia
// in numele fisierului publicat (lib/automatizare/cms.ts). Cu idNota
// "../../../.env.local", path.join ar fi iesit din folderul publicat/.
// De aceea idNota accepta doar cifre, litere, «-» si «_».
//
// Cine are voie sa trimita? Expeditorii reali semneaza cererea (de obicei
// HMAC-SHA256 pe corp, cu un secret comun). Aici, varianta minima, optionala:
// daca WEBHOOK_SECRET e setat, cererea trebuie sa aiba antetul
// x-webhook-secret cu aceeasi valoare. Fara variabila, demo-ul merge ca pe slide.

import { NextRequest, after } from "next/server";
import { z } from "zod";
import { inregistreazaNota } from "@/lib/automatizare/note";
import { ruleazaNota } from "@/lib/automatizare/redactie-automata";

export const runtime = "nodejs";

const Nota = z.object({
  idNota: z.union([z.number().int().nonnegative(), z.string().regex(/^[A-Za-z0-9_-]{1,40}$/)]),
  text: z.string().min(10).max(20_000),
});

export async function POST(request: NextRequest) {
  const secret = process.env.WEBHOOK_SECRET;
  if (secret && request.headers.get("x-webhook-secret") !== secret) return Response.json({ error: "Neautorizat" }, { status: 401 });

  const corp = Nota.safeParse(await request.json().catch(() => null));
  if (!corp.success) return Response.json({ error: "Cerere invalida: { idNota (cifre, litere, - sau _), text }" }, { status: 400 });

  const cheie = `nota-${corp.data.idNota}`;

  // 1. Idempotency: duplicat -> nimic, nici macar un apel de model.
  if (!(await inregistreazaNota(cheie, corp.data.text))) return Response.json({ status: "ignorat, duplicat", cheie });

  // 2. Agentul porneste dupa raspuns. thread_id = cheie (in ruleazaNota).
  after(() => ruleazaNota(cheie, corp.data.text));
  return Response.json({ status: "acceptat", cheie }, { status: 202 });
}
