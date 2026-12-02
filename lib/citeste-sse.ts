// lib/citeste-sse.ts
//
// Citirea unui raspuns SSE in browser, ca in Lab 1, 11, 13, 14 si 15.
// Scoasa intr-o functie pentru ca o folosesc doua pagini.

export async function citesteSse<T>(url: string, corp: unknown, laEveniment: (ev: T) => void): Promise<void> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corp) });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    rest += decoder.decode(value, { stream: true });
    const bucati = rest.split("\n\n");
    rest = bucati.pop() ?? "";
    for (const b of bucati) if (b.startsWith("data: ")) laEveniment(JSON.parse(b.slice(6)) as T);
  }
}
