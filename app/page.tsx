// app/page.tsx
//
// Pagina de start trimite la redactie. Evaluarile nu au pagina: se ruleaza
// din terminal (pnpm eval) si se citesc in LangSmith.

import { redirect } from "next/navigation";

export default function Home() {
  redirect("/redactie");
}
