import { API_BASE, getStoredToken } from "@/lib/api";

const OFFICER_VOICE = "en-IN-PrabhatNeural";
const OFFICER_PITCH = "-8Hz";
const OFFICER_RATE = "+8%";

let lockedIndianVoice: SpeechSynthesisVoice | null = null;

export function pickIndianOfficerVoice(): SpeechSynthesisVoice | null {
  if (lockedIndianVoice) return lockedIndianVoice;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const indianVoices = voices.filter((voice) => voice.lang.toLowerCase().startsWith("en-in"));
  const byName = (hints: string[]) =>
    indianVoices.find((voice) => hints.some((hint) => voice.name.toLowerCase().includes(hint))) ||
    voices.find((voice) => hints.some((hint) => voice.name.toLowerCase().includes(hint)));

  lockedIndianVoice =
    byName(["prabhat"]) ||
    byName(["rishi", "ravi"]) ||
    indianVoices[0] ||
    null;
  return lockedIndianVoice;
}

export function stopOfficerSpeech(audio: HTMLAudioElement | null): void {
  if (audio) {
    audio.pause();
    audio.src = "";
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

async function fetchOfficerAudioUrl(text: string): Promise<string | null> {
  const cleaned = text.trim();
  if (!cleaned) return null;
  const token = getStoredToken();
  try {
    const res = await fetch(`${API_BASE}/api/v1/interview/tts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        text: cleaned,
        voice: OFFICER_VOICE,
        pitch: OFFICER_PITCH,
        rate: OFFICER_RATE,
      }),
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.size) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

function speakWithBrowserVoice(text: string, onDone: () => void): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onDone();
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-IN";
  utterance.pitch = 0.9;
  utterance.rate = 1.08;
  const voice = pickIndianOfficerVoice();
  if (voice) utterance.voice = voice;
  utterance.onend = onDone;
  utterance.onerror = onDone;
  window.speechSynthesis.speak(utterance);
}

export async function speakOfficerQuestion(
  text: string,
  audioRef: { current: HTMLAudioElement | null },
  onDone: () => void,
): Promise<void> {
  stopOfficerSpeech(audioRef.current);
  audioRef.current = null;
  const url = await fetchOfficerAudioUrl(text);
  if (!url) {
    speakWithBrowserVoice(text, onDone);
    return;
  }
  const audio = new Audio(url);
  audioRef.current = audio;
  const finish = () => {
    if (audioRef.current === audio) audioRef.current = null;
    URL.revokeObjectURL(url);
    onDone();
  };
  audio.onended = finish;
  audio.onerror = () => {
    if (audioRef.current === audio) audioRef.current = null;
    URL.revokeObjectURL(url);
    speakWithBrowserVoice(text, onDone);
  };
  try {
    await audio.play();
  } catch {
    finish();
  }
}
