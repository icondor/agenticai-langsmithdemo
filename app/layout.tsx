// app/layout.tsx

import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { varianta } from "@/lib/varianta";

export const metadata: Metadata = {
  title: "Lab 17: LangSmith si evals",
  description: "Observability, evaluari offline, feedback de la om",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ro">
      <body className="min-h-full antialiased">
        <nav className="flex gap-4 border-b px-6 py-3 text-sm">
          <b>Lab 17</b>
          {/* VARIANTA vine din mediu (lib/varianta.ts): v1 cu probleme, v2 reparata. */}
          <span className="rounded bg-gray-100 px-2">varianta {varianta()}</span>
          <Link href="/redactie" className="underline">Demo 1: redacția</Link>
          <Link href="/code-analyzer" className="underline">Demo 2: Code Analyzer</Link>
          <Link href="/aprobari" className="underline">Demo 3: aprobări</Link>
        </nav>
        {children}
      </body>
    </html>
  );
}
