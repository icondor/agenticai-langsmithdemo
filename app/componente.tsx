"use client";

// app/componente.tsx
//
// Bucati de interfata folosite de paginile demo1 si demo2: pasi, fisiere, consum.

import { useState } from "react";
import type { Pas } from "@/lib/pasi";
import type { Fisier } from "@/lib/fisiere";
import type { ConsumModel } from "@/lib/consum";

const CULOARE: Record<string, string> = { editor: "bg-gray-900 text-white", researcher: "bg-blue-100", writer: "bg-amber-100", analyzer: "bg-gray-900 text-white" };

export function ListaPasi({ pasi, arataMiddleware }: { pasi: Pas[]; arataMiddleware: boolean }) {
  const vizibili = pasi.filter((p) => arataMiddleware || !p.middleware);
  return (
    <ol className="mt-1 space-y-1">
      {vizibili.map((p, i) => (
        <li key={i} className={`flex gap-2 ${p.middleware ? "text-gray-400" : ""} ${p.text.includes("permission denied") ? "font-semibold text-red-700" : ""}`}>
          <span className={`shrink-0 rounded px-1 text-xs ${CULOARE[p.agent] ?? "bg-gray-100"}`}>{p.agent}</span>
          <span className="break-all">{p.text}</span>
        </li>
      ))}
    </ol>
  );
}

export function ListaFisiere({ fisiere }: { fisiere: Fisier[] }) {
  const [deschis, setDeschis] = useState<string | null>(null);
  const fisier = fisiere.find((f) => f.cale === deschis);
  if (fisiere.length === 0) return <p className="text-gray-400">niciun fișier</p>;
  return (
    <div>
      <ul className="mt-1 space-y-1 font-mono">
        {fisiere.map((f) => (
          <li key={f.cale}>
            <button onClick={() => setDeschis(deschis === f.cale ? null : f.cale)} className="underline">{f.cale}</button>
          </li>
        ))}
      </ul>
      {fisier && <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded border bg-gray-50 p-2">{fisier.text}</pre>}
    </div>
  );
}

export function TabelConsum({ consum }: { consum: ConsumModel[] }) {
  return (
    <table className="mt-1 w-full text-left">
      <thead className="text-gray-500">
        <tr><th>Model</th><th>Apeluri</th><th>Input</th><th>din cache</th><th>Output</th><th>Cost</th></tr>
      </thead>
      <tbody>
        {consum.map((c) => (
          <tr key={c.model} className="border-t">
            <td className="font-mono">{c.model}</td>
            <td>{c.apeluri}</td>
            <td>{c.tokeniInput}</td>
            <td>{c.tokeniCacheCititi}</td>
            <td>{c.tokeniOutput}</td>
            <td>{c.dolari === 0 ? "n/a" : `$${c.dolari.toFixed(5)}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
