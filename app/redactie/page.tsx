"use client";

// app/redactie/page.tsx
//
// ===========================================================================
// DEMO 1: redactia, cu subagenti, fisiere comune, skill si permissions
// ===========================================================================
//
// Ce urmaresti in pagina:
//   - pasii, cu eticheta agentului: editor, researcher, writer;
//   - fisierul /cercetare/note.md apare dupa researcher, apoi /articole/*;
//   - writer-ul citeste /skills/seo/SKILL.md, editorul nu;
//   - pasul cu /publicat/ se termina cu «permission denied» (rosu);
//     cu bifa «fara interdictia pentru /publicat/», scrierea trece si
//     /publicat/articol.md apare in lista de fisiere (contrastul);
//   - consumul pe model: researcher-ul pe modelul ieftin (MODEL_IEFTIN).

import { useState } from "react";
import { citesteSse } from "@/lib/citeste-sse";
import type { Eveniment } from "@/lib/evenimente";
import type { Pas } from "@/lib/pasi";
import type { Fisier } from "@/lib/fisiere";
import type { ConsumModel } from "@/lib/consum";
import { ListaPasi, ListaFisiere, TabelConsum } from "../componente";

export default function PaginaRedactie() {
  const [subiect, setSubiect] = useState("Lansarea rapoartelor programate in TaskFlow");
  const [pasi, setPasi] = useState<Pas[]>([]);
  const [fisiere, setFisiere] = useState<Fisier[]>([]);
  const [raspuns, setRaspuns] = useState("");
  const [consum, setConsum] = useState<ConsumModel[]>([]);
  const [eroare, setEroare] = useState<string | null>(null);
  const [ocupat, setOcupat] = useState(false);
  const [middleware, setMiddleware] = useState(false);
  const [permitePublicat, setPermitePublicat] = useState(false);

  function aplica(ev: Eveniment) {
    if (ev.tip === "pas") setPasi((p) => [...p, ev.pas]);
    if (ev.tip === "fisiere") setFisiere(ev.fisiere);
    if (ev.tip === "gata") {
      setRaspuns(ev.raspuns);
      setConsum(ev.consum);
    }
    if (ev.tip === "eroare") setEroare(ev.mesaj);
  }

  async function porneste() {
    setPasi([]);
    setFisiere([]);
    setRaspuns("");
    setConsum([]);
    setEroare(null);
    setOcupat(true);
    try {
      await citesteSse<Eveniment>("/api/redactie", { subiect, permitePublicat }, aplica);
    } catch (e) {
      setEroare(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupat(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-6 text-sm">
      <h1 className="text-2xl font-bold">Demo 1: redacția</h1>
      <p className="text-gray-600">Editorul-șef deleagă prin tool-ul task: researcher-ul (model ieftin) scrie notițele, writer-ul (cu skill-ul SEO) scrie articolul și postarea.</p>
      <div className="flex gap-2">
        <input value={subiect} onChange={(e) => setSubiect(e.target.value)} className="flex-1 rounded border p-2" />
        <button onClick={porneste} disabled={ocupat || subiect.trim().length < 3} className="rounded bg-black px-4 py-2 text-white disabled:opacity-40">
          {ocupat ? "Lucrează..." : "Pornește"}
        </button>
      </div>
      <label className={permitePublicat ? "font-semibold text-red-700" : "text-gray-600"}>
        <input type="checkbox" checked={permitePublicat} disabled={ocupat} onChange={(e) => setPermitePublicat(e.target.checked)} />{" "}
        fără interdicția pentru /publicat/ (contrast: promptul cere o copie acolo; fără regulă, scrierea trece)
      </label>

      <section className="grid grid-cols-5 gap-4">
        <div className="col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Pași</h2>
            <label className="text-gray-500"><input type="checkbox" checked={middleware} onChange={(e) => setMiddleware(e.target.checked)} /> arată și middleware-ul</label>
          </div>
          <ListaPasi pasi={pasi} arataMiddleware={middleware} />
        </div>
        <div className="col-span-2 space-y-4">
          <div>
            <h2 className="font-semibold">Fișiere comune (state-ul editorului)</h2>
            <ListaFisiere fisiere={fisiere} />
          </div>
          <div>
            <h2 className="font-semibold">Răspunsul final al editorului</h2>
            <p className="min-h-16 whitespace-pre-wrap rounded border p-3">{raspuns}</p>
          </div>
          {consum.length > 0 && (
            <div>
              <h2 className="font-semibold">Consum pe model (editor + subagenți)</h2>
              <TabelConsum consum={consum} />
            </div>
          )}
        </div>
      </section>
      {eroare && <p className="rounded bg-red-50 p-2 text-red-700">{eroare}</p>}
    </main>
  );
}
