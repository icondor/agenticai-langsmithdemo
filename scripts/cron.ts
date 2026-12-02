// scripts/cron.ts   (pnpm cron)
//
// Procesul de publicare, separat de serverul web. Il lasi pornit intr-un
// terminal; scrie in consola fiecare incercare, cu pauzele de retry.
//
//   CRON_PUBLICARE="*/10 * * * * *" pnpm cron   la fiecare 10 secunde (repetitie)
//   CMS_ESECURI=0 pnpm cron                      CMS-ul nu mai pica

import { pornestePublicarea } from "../lib/automatizare/publicare";

const expresie = process.env.CRON_PUBLICARE ?? "* * * * *";
pornestePublicarea(expresie);
console.log(`Cron pornit (${expresie}). CMS-ul simulat pica de ${process.env.CMS_ESECURI ?? 2} ori pe postare. Ctrl+C ca sa opresti.`);
