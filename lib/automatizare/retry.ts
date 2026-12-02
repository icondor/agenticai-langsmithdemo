// lib/automatizare/retry.ts
//
// ===========================================================================
// RETRY CU BACKOFF EXPONENTIAL SI JITTER
// ===========================================================================
//
// Doua feluri de erori (slide 25 din Lab 16):
//   temporara   trece singura: 503, timeout, 429. Merita reincercata, dupa o pauza.
//   permanenta  nu trece: date invalide, 400, 401. Reincercarea doar repeta eroarea.
//
// Pauza se dubleaza la fiecare incercare (backoff exponential): 500, 1000,
// 2000 ms. Apoi o inmultim cu un factor aleator intre 0,5 si 1,5 (jitter):
// o suta de clienti care au picat impreuna nu reincearca in aceeasi secunda.
//
// Dupa ultima incercare, eroarea merge mai departe. Cine ne cheama o pune
// intr-un loc vizibil (dead letter): la noi, status «esuat» in programari.

/** O eroare pe care nu are rost sa o reincercam. */
export class EroarePermanenta extends Error {}

export type JurnalRetry = (incercare: number, eroare: unknown, pauzaMs: number) => void;

export async function cuRetry<T>(f: () => Promise<T>, max = 4, bazaMs = 500, jurnal?: JurnalRetry): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (e instanceof EroarePermanenta) throw e; // nu reincercam: ar pica la fel
      if (i + 1 >= max) throw e; // gata: dead letter
      const pauza = Math.round(bazaMs * 2 ** i * (0.5 + Math.random())); // backoff + jitter
      jurnal?.(i + 1, e, pauza);
      await new Promise((r) => setTimeout(r, pauza));
    }
  }
}
