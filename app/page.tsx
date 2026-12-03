export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-neutral-950 p-8 text-center text-neutral-100">
      <h1 className="text-4xl font-semibold">xpeng-gmap</h1>
      <p className="max-w-xl text-xl text-neutral-400">
        แผนที่ยังอยู่ระหว่างพัฒนา เริ่มจากตรวจสอบ browser บนรถก่อน
      </p>
      <a
        href="/check"
        className="rounded-xl bg-blue-600 px-8 py-4 text-2xl font-medium text-white"
      >
        ตรวจสอบ browser บนรถ
      </a>
    </main>
  );
}
