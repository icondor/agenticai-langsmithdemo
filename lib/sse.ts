// lib/sse.ts
//
// Raspuns SSE, ca in Lab 1, 11, 13, 14 si 15: linii "data: {json}\n\n".
// Scos intr-o functie pentru ca il folosesc doua rute (redactie, code-analyzer).

export function raspunsSse<T>(lucru: (emite: (ev: T) => void) => Promise<void>): Response {
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const emite = (ev: T) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
        } catch {
          // clientul a inchis pagina
        }
      };
      try {
        await lucru(emite);
      } catch (e) {
        emite({ tip: "eroare", mesaj: e instanceof Error ? e.message : String(e) } as T);
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
