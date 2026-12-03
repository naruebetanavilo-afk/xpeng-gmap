"use client";

import { useState } from "react";

export default function LoginPage() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    }).catch(() => null);
    if (res?.ok) {
      // Full reload so the new cookie is sent through the proxy.
      window.location.replace("/");
      return;
    }
    setBusy(false);
    setError(res ? "รหัสไม่ถูกต้อง" : "เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-950 p-6 text-neutral-100">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4">
        <h1 className="text-3xl font-semibold">ใส่รหัส PIN</h1>
        <input
          type="password"
          inputMode="numeric"
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          aria-label="รหัส PIN"
          className="rounded-xl border border-neutral-700 bg-neutral-900 px-4 py-4 text-2xl tracking-widest outline-none focus:border-blue-500"
        />
        {error && <p className="text-lg text-red-400">{error}</p>}
        <button
          type="submit"
          disabled={busy || !pin}
          className="rounded-xl bg-blue-600 px-6 py-4 text-2xl font-medium disabled:opacity-50"
        >
          {busy ? "กำลังตรวจสอบ..." : "เข้าใช้งาน"}
        </button>
      </form>
    </main>
  );
}
