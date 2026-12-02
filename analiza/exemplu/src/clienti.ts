export type Client = { id: string; nume: string; email: string; tara: string };

// TODO: validare reala de email (acum accepta orice contine @)
export function emailValid(email: string): boolean {
  return email.includes("@");
}

export function gasesteClient(clienti: Client[], id: string): Client | undefined {
  return clienti.find((c) => c.id === id);
}
