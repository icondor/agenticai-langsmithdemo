"use client";

// app/code-analyzer/page.tsx
//
// ===========================================================================
// DEMO 2: Code Analyzer, un agent care ruleaza comenzi (tool-ul execute)
// ===========================================================================
//
// Ce urmaresti: planul (write_todos), comenzile execute (tsc, grep), citirile
// de fisiere si raportul final, scris in analiza/copie/raport.md.
// Agentul lucreaza pe o COPIE, refacuta la fiecare pornire.

import { useState } from "react";
import { citesteSse } from "@/lib/citeste-sse";
import type { Eveniment, Todo } from "@/lib/evenimente";
import type { Pas } from "@/lib/pasi";
import type { Fisier } from "@/lib/fisiere";
import type { ConsumModel } from "@/lib/consum";
import { ListaPasi, TabelConsum } from "../componente";

const SIMBOL: Record<Todo["status"], string> = { pending: "[ ]", in_progress: "[~]", completed: "[x]" };

export default function PaginaCodeAnalyzer() {
  const [pasi, setPasi] = useState<Pas[]>([]);
  const [plan, setPlan] = useState<Todo[]>([]);
  const [raport, setRaport] = useState<Fisier | null>(null);
  const [raspuns, setRaspuns] = useState("");
  const [consum, setConsum] = useState<ConsumModel[]>([]);
  const [eroare, setEroare] = useState<string | null>(null);
  const [ocupat, setOcupat] = useState(false);

  function aplica(ev: Eveniment) {
    if (ev.tip === "pas") setPasi((p) => [...p, ev.pas]);
    if (ev.tip === "plan") setPlan(ev.todos);
    if (ev.tip === "fisiere") setRaport(ev.fisiere[0] ?? null);
    if (ev.tip === "gata") {
      setRaspuns(ev.raspuns);
      setConsum(ev.consum);
    }
    if (ev.tip === "eroare") setEroare(ev.mesaj);
  }

  async function porneste() {
    setPasi([]);
    setPlan([]);
    setRaport(null);
    setRaspuns("");
    setConsum([]);
    setEroare(null);
    setOcupat(true);
    try {
      await citesteSse<Eveniment>("/api/code-analyzer", {}, aplica);
    } catch (e) {
      setEroare(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupat(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-6 text-sm">
      <h1 className="text-2xl font-bold">Demo 2: Code Analyzer</h1>
      <p className="text-gray-600">
        Proiectul analizat: <code>analiza/exemplu</code>. Agentul primește o copie (<code>analiza/copie</code>), cu LocalShellBackend: timeout 30 s, mediu gol în afară de PATH.
      </p>
      <button onClick={porneste} disabled={ocupat} className="rounded bg-black px-4 py-2 text-white disabled:opacity-40">
        {ocupat ? "Analizează..." : "Analizează proiectul"}
      </button>

      <section className="grid grid-cols-2 gap-4">
        <div>
          <h2 className="font-semibold">Pași (comenzile execute apar cu rezultatul lor)</h2>
          <ListaPasi pasi={pasi} arataMiddleware={false} />
        </div>
        <div className="space-y-4">
          <div>
            <h2 className="font-semibold">Plan (write_todos)</h2>
            {plan.length === 0 ? <p className="text-gray-400">fără plan</p> : (
              <ul className="mt-1 space-y-1 font-mono">
                {plan.map((t, i) => <li key={i} className={t.status === "in_progress" ? "font-bold" : ""}>{SIMBOL[t.status]} {t.content}</li>)}
              </ul>
            )}
          </div>
          <div>
            <h2 className="font-semibold">Raport (/raport.md)</h2>
            {raport ? <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded border bg-gray-50 p-2">{raport.text}</pre> : <p className="text-gray-400">încă nu există</p>}
          </div>
          {raspuns && <p className="whitespace-pre-wrap rounded border p-3">{raspuns}</p>}
          {consum.length > 0 && <TabelConsum consum={consum} />}
        </div>
      </section>
      {eroare && <p className="rounded bg-red-50 p-2 text-red-700">{eroare}</p>}
    </main>
  );
}
