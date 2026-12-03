export const PIN_COOKIE = "xg_pin";

/** The cookie stores a hash, so the PIN itself never sits in the browser. */
export async function pinToken(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`xpeng-gmap:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
