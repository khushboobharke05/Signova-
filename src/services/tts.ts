// Text-to-Speech synthesis service supporting English India and Hindi

export function isTTSSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakText(
  text: string,
  lang: 'en' | 'hi' = 'en',
  onEnd?: () => void
): void {
  if (!isTTSSupported()) {
    console.warn('Text-to-Speech is not supported in this browser.');
    return;
  }

  try {
    window.speechSynthesis.cancel(); // Stop any pending utterances

    const utterance = new SpeechSynthesisUtterance(text);
    const targetLang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    utterance.lang = targetLang;
    utterance.rate = 0.95; // Clear and accessible pace
    utterance.pitch = 1.0;

    // Pick a matching voice if installed
    const voices = window.speechSynthesis.getVoices();
    const matchingVoice = voices.find(
      (v) => v.lang.toLowerCase() === targetLang.toLowerCase() || v.lang.startsWith(lang)
    );
    if (matchingVoice) {
      utterance.voice = matchingVoice;
    }

    if (onEnd) {
      utterance.onend = onEnd;
      utterance.onerror = () => onEnd();
    }

    window.speechSynthesis.speak(utterance);
  } catch (e) {
    console.error('Speech synthesis error', e);
  }
}

export function stopSpeaking(): void {
  if (isTTSSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch (e) {
      // ignore
    }
  }
}
