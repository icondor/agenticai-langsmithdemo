// lib/automatizare/cms.ts
//
// ===========================================================================
// CMS SIMULAT: pica de doua ori, apoi publica
// ===========================================================================
//
// In locul unui WordPress sau al API-ului LinkedIn, un CMS fals care:
//   - pica primele CMS_ESECURI apeluri pentru fiecare postare (implicit 2),
//     cu o eroare temporara, ca sa vedem retry-ul in demo;
//   - refuza o postare fara titlu cu o eroare PERMANENTA (nu se reincearca);
//   - «publica» scriind fisierul publicat/<cheie>.md, pe disc.
//
// Contorul de esecuri e in memoria procesului de cron: la repornirea
// cron-ului, CMS-ul pica din nou de doua ori.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { EroarePermanenta } from "./retry";

export const FOLDER_PUBLICAT = path.join(process.cwd(), "publicat");

const apeluri = new Map<string, number>();

export const cms = {
  async publica(p: { cheie: string; titlu: string; articol: string; postare: string }): Promise<string> {
    // Erorile permanente (date invalide) se verifica primele: nu are rost sa
    // simulam o pana pentru o cerere care oricum nu poate reusi.
    if (!p.titlu.trim()) throw new EroarePermanenta("CMS 400: postare fara titlu");
    // A doua linie de aparare (prima e validarea din webhook): fisierul trebuie
    // sa ramana in publicat/, oricum ar arata cheia.
    const fisier = path.join(FOLDER_PUBLICAT, `${p.cheie}.md`);
    if (path.dirname(fisier) !== FOLDER_PUBLICAT) throw new EroarePermanenta(`CMS 400: cheie invalida (${p.cheie})`);

    const n = (apeluri.get(p.cheie) ?? 0) + 1;
    apeluri.set(p.cheie, n);
    const esecuri = Number(process.env.CMS_ESECURI ?? 2);
    if (n <= esecuri) throw new Error(`CMS 503: indisponibil temporar (apelul ${n})`);

    mkdirSync(FOLDER_PUBLICAT, { recursive: true });
    writeFileSync(fisier, `# ${p.titlu}\n\n${p.articol}\n\n---\nLinkedIn:\n${p.postare}\n`);
    return fisier;
  },
};
