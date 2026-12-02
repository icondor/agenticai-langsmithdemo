"use client";

// app/aprobari/page.tsx
//
// ===========================================================================
// DEMO 3: notele primite, aprobarile in asteptare, programarile
// ===========================================================================
//
// Pagina cere GET /api/aprobari la 3 secunde. Asa vede si ce schimba alte
// procese: agentul care lucreaza in fundal (dupa webhook) si cron-ul care
// publica (pnpm cron).
//
// Butonul «Trimite nota» face exact ce face curl-ul de pe slide: un POST la
// /api/nota. Apasat de doua ori cu acelasi id: «ignorat, duplicat».
// Cu WEBHOOK_SECRET setat, butonul primeste 401 (nu trimite secretul): atunci
// folositi curl, cu antetul x-webhook-secret.

import { useEffect, useState } from "react";

type Nota = { cheie: string; status: string; eroare: string | null; primita_la: string };
type Propunere = { cheie: string; propunere: { titlu: string; articol: string; postare: string } | null };
type Programare = { id: number; cheie: string; titlu: string; status: string; incercari: number; eroare: string | null; actualizata_la: string };
type Date_ = { note: Nota[]; propuneri: Propunere[]; programari: Programare[] };

const NOTA_EXEMPLU =
  "Rapoartele programate: din 3 noiembrie, orice raport din TaskFlow se poate trimite automat pe email, zilnic, saptamanal sau lunar. Formate: PDF si Excel. Disponibil in planurile Pro si Enterprise.";

const CULOARE_STATUS: Record<string, string> = {
  in_lucru: "bg-blue-100",
  asteapta_aprobare: "bg-amber-200",
  gata: "bg-green-100",
  programat: "bg-amber-100",
  publicat: "bg-green-200",
  esuat: "bg-red-200",
};

function Status({ s }: { s: string }) {
  return <span className={`rounded px-2 py-0.5 text-xs ${CULOARE_STATUS[s] ?? "bg-gray-100"}`}>{s}</span>;
}

export default function PaginaAprobari() {
  const [date, setDate] = useState<Date_ | null>(null);
  const [eroare, setEroare] = useState<string | null>(null);
  const [idNota, setIdNota] = useState("42");
  const [raspunsWebhook, setRaspunsWebhook] = useState("");

  async function reincarca() {
    // In demo3 oprim intentionat serverul (pasul «restart»). Cat timp e oprit,
    // cererile cad; afisam asta si reincercam la urmatorul tur, fara sa stricam pagina.
    try {
      const res = await fetch("/api/aprobari", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) setEroare(json.error ?? `HTTP ${res.status}`);
      else {
        setDate(json);
        setEroare(null);
      }
    } catch {
      setEroare("Serverul nu răspunde (repornește?). Reîncerc la 3 secunde.");
    }
  }

  useEffect(() => {
    reincarca();
    const t = setInterval(reincarca, 3000);
    return () => clearInterval(t);
  }, []);

  async function trimiteNota() {
    const res = await fetch("/api/nota", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idNota, text: NOTA_EXEMPLU }) });
    setRaspunsWebhook(`HTTP ${res.status}: ${JSON.stringify(await res.json())}`);
    reincarca();
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6 text-sm">
      <h1 className="text-2xl font-bold">Demo 3: notă, agent, aprobare, publicare</h1>

      <section className="rounded border p-3">
        <h2 className="font-semibold">Webhook (în loc de curl)</h2>
        <div className="mt-2 flex items-center gap-2">
          <span>idNota</span>
          <input value={idNota} onChange={(e) => setIdNota(e.target.value)} className="w-20 rounded border p-1" />
          <button onClick={trimiteNota} className="rounded bg-black px-3 py-1 text-white">Trimite nota</button>
          <span className="font-mono text-gray-600">{raspunsWebhook}</span>
        </div>
      </section>

      {eroare && <p className="rounded bg-red-50 p-2 text-red-700">{eroare}</p>}

      <section>
        <h2 className="font-semibold">Așteaptă aprobare</h2>
        {(date?.propuneri ?? []).length === 0 && <p className="text-gray-400">nimic în așteptare</p>}
        {(date?.propuneri ?? []).map((p) => <CardAprobare key={`${p.cheie}:${p.propunere?.titlu}`} p={p} dupa={reincarca} />)}
      </section>

      <section className="grid grid-cols-2 gap-6">
        <div>
          <h2 className="font-semibold">Note primite (tabelul note)</h2>
          <table className="mt-1 w-full text-left">
            <thead className="text-gray-500"><tr><th>Cheie</th><th>Status</th><th>Primită</th></tr></thead>
            <tbody>
              {(date?.note ?? []).map((n) => (
                <tr key={n.cheie} className="border-t">
                  <td className="font-mono">{n.cheie}</td>
                  <td><Status s={n.status} /> {n.eroare && <span className="text-red-700">{n.eroare}</span>}</td>
                  <td>{new Date(n.primita_la).toLocaleTimeString("ro-RO")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h2 className="font-semibold">Programări (le publică pnpm cron)</h2>
          <table className="mt-1 w-full text-left">
            <thead className="text-gray-500"><tr><th>Cheie</th><th>Titlu</th><th>Status</th><th>Încercări</th></tr></thead>
            <tbody>
              {(date?.programari ?? []).map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="font-mono">{p.cheie}</td>
                  <td>{p.titlu}</td>
                  <td><Status s={p.status} /> {p.eroare && <span className="text-red-700">{p.eroare}</span>}</td>
                  <td>{p.incercari}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function CardAprobare({ p, dupa }: { p: Propunere; dupa: () => void }) {
  const [titlu, setTitlu] = useState(p.propunere?.titlu ?? "");
  const [motiv, setMotiv] = useState("");
  const [ocupat, setOcupat] = useState(false);
  const [mesaj, setMesaj] = useState("");

  if (!p.propunere) return <p className="text-gray-500">{p.cheie}: propunerea nu se poate citi din checkpoint.</p>;
  const original = p.propunere.titlu;

  // Cat timp agentul se reia, nota trece in «in_lucru» si cardul dispare din
  // lista la urmatorul GET; rezultatul se vede apoi in tabele.
  async function trimite(corp: object) {
    setOcupat(true);
    setMesaj("agentul se reia...");
    try {
      const res = await fetch("/api/aprobari", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cheie: p.cheie, ...corp }) });
      setMesaj(`HTTP ${res.status}: ${JSON.stringify(await res.json())}`);
    } catch (e) {
      setMesaj(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupat(false);
      dupa();
    }
  }

  return (
    <div className="mt-2 space-y-2 rounded border-2 border-amber-300 p-3">
      <div className="flex items-center gap-2">
        <span className="font-mono">{p.cheie}</span>
        <span className="text-gray-500">agentul vrea să cheme</span>
        <code>publica</code>
      </div>
      <label className="block">
        Titlu: <input value={titlu} onChange={(e) => setTitlu(e.target.value)} className="w-2/3 rounded border p-1" />
        <span className="ml-2 text-gray-500">{titlu.length}/60</span>
      </label>
      <details>
        <summary className="cursor-pointer">Articolul (/articole/articol.md)</summary>
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap bg-gray-50 p-2">{p.propunere.articol}</pre>
      </details>
      <p><b>LinkedIn:</b> {p.propunere.postare || <span className="text-gray-400">lipsește</span>}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={ocupat} onClick={() => trimite({ decizie: "approve" })} className="rounded bg-green-700 px-3 py-1 text-white disabled:opacity-40">Aprobă</button>
        <button disabled={ocupat || titlu === original || titlu.trim().length < 3} onClick={() => trimite({ decizie: "edit", titlu })} className="rounded bg-amber-600 px-3 py-1 text-white disabled:opacity-40">Aprobă cu titlul modificat</button>
        <input value={motiv} onChange={(e) => setMotiv(e.target.value)} placeholder="motivul respingerii" className="rounded border p-1" />
        <button disabled={ocupat || motiv.trim().length < 3} onClick={() => trimite({ decizie: "reject", motiv })} className="rounded bg-red-700 px-3 py-1 text-white disabled:opacity-40">Respinge</button>
        <span className="text-gray-600">{mesaj}</span>
      </div>
    </div>
  );
}
