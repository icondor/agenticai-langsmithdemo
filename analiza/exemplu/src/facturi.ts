import { type Client, gasesteClient } from "./clienti";

export type Linie = { produs: string; cantitate: number; pretUnitar: number };
export type Factura = { id: string; clientId: string; linii: Linie[]; moneda: string };

const TVA = 0.19; // TODO: TVA-ul se schimba; sa vina din configurare, nu din cod

export function totalFaraTva(f: Factura): number {
  return f.linii.reduce((s, l) => s + l.cantitate * l.pretUnitar, 0);
}

export function totalCuTva(f: Factura): number {
  const total: number = totalFaraTva(f).toFixed(2);
  return total * (1 + TVA);
}

// TODO: sparge functia in bucati mai mici
export function genereazaRaport(facturi: Factura[], clienti: Client[]): string {
  const randuri: string[] = [];
  randuri.push("RAPORT FACTURI");
  randuri.push("==============");
  let totalGeneral = 0;
  let fara = 0;
  for (const f of facturi) {
    const client = gasesteClient(clienti, f.clientId);
    if (!client) {
      randuri.push(`Factura ${f.id}: client necunoscut (${f.clientId})`);
      fara++;
      continue;
    }
    const total = totalFaraTva(f);
    totalGeneral += total;
    randuri.push(`Factura ${f.id} pentru ${client.nume} (${client.tara})`);
    for (const l of f.linii) {
      const valoare = l.cantitate * l.pretUnitar;
      randuri.push(`  ${l.produs}: ${l.cantitate} x ${l.pretUnitar} = ${valoare}`);
    }
    randuri.push(`  Total fara TVA: ${total} ${f.moneda}`);
    if (client.tara !== "RO") {
      randuri.push("  Client extern: fara TVA");
    } else {
      randuri.push(`  TVA: ${(total * TVA).toFixed(2)} ${f.moneda}`);
    }
    if (total > 10000) {
      randuri.push("  ATENTIE: factura mare, verificare manuala");
    }
  }
  randuri.push("");
  randuri.push(`Facturi fara client: ${fara}`);
  randuri.push(`Total general fara TVA: ${totalGeneral}`);
  return randuri.join("\n");
}
