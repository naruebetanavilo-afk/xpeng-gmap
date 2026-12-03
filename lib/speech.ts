// The car browser lists no Thai voice, yet still speaks Thai text when the
// utterance language is th-TH, so we set the language and only pick a voice
// when a Thai one is actually installed.
export function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "th-TH";
  const thai = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("th"));
  if (thai) u.voice = thai;
  // Drop anything still queued: a stale instruction is worse than none.
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}
