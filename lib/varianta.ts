// lib/varianta.ts
//
// ===========================================================================
// DOUA VARIANTE ALE REDACTIEI: v1 (cu probleme) si v2 (reparata)
// ===========================================================================
//
//   export VARIANTA=v1    redactia cu patru probleme puse intentionat
//   export VARIANTA=v2    redactia reparata (implicit)
//
// Simularea din Lab 17: rulezi evaluarea pe v1, LangSmith arata problemele,
// le repari (diferenta e in lib/redactie/prompturi.ts, skills-v1/ si
// lib/redactie/ora-curenta.ts), rulezi pe v2 si compari experimentele.
//
// Cele patru probleme din v1:
//   1. skill-ul nu se incarca: description fara ghilimele (skills-v1/seo/SKILL.md)
//   2. writer-ul nu e obligat sa foloseasca doar cifre din note: inventeaza
//   3. researcher-ul cauta pe rand, cate o intrebare: 5 cautari in loc de 1
//   4. ora curenta in promptul editorului, la fiecare apel: prompt caching nu prinde

export type Varianta = "v1" | "v2";

export function varianta(): Varianta {
  return process.env.VARIANTA === "v1" ? "v1" : "v2";
}
