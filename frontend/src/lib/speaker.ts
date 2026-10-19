// Воспроизведение реплик экзаменатора. Один <audio> на весь экзамен: iOS разрешает звук только
// элементу, который хоть раз запустили по жесту пользователя, — поэтому unlock() зовём по кнопке «Начать».

export type SpeechItem = { url: string | null; text?: string };

/** Крошечный WAV с тишиной — для «разблокировки» звука на iOS. */
function silentWavUrl(): string {
  const sampleRate = 8000;
  const samples = 800; // 0.1 с
  const buf = new ArrayBuffer(44 + samples * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + samples * 2, true);
  w(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, samples * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

export class Speaker {
  private audio: HTMLAudioElement | null = null;

  /** Вызывать из обработчика клика. */
  unlock() {
    this.audio = new Audio();
    this.audio.src = silentWavUrl();
    void this.audio.play().catch(() => {});
    // speechSynthesis (мок-TTS в dev) тоже требует жеста на некоторых браузерах
    if ("speechSynthesis" in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  }

  async playAll(items: SpeechItem[]) {
    for (const it of items) await this.play(it);
  }

  play(item: SpeechItem): Promise<void> {
    if (item.url) return this.playUrl(item.url);
    return this.speakText(item.text ?? "");
  }

  private playUrl(url: string): Promise<void> {
    return new Promise((resolve) => {
      const a = this.audio ?? new Audio();
      this.audio = a;
      const done = () => {
        a.onended = a.onerror = null;
        resolve();
      };
      a.onended = done;
      a.onerror = done; // не смогли проиграть — не застреваем, экзамен идёт дальше
      a.src = url;
      a.play().catch(done);
    });
  }

  /** Озвучка текстом браузера — только когда бэкенд работает с мок-TTS (dev без ключа OpenAI). */
  private speakText(text: string): Promise<void> {
    return new Promise((resolve) => {
      // Страховка: в headless/WebView onend может не прийти — ждём не дольше «длины» текста
      const fallbackMs = Math.max(1500, text.split(/\s+/).length * 380);
      const timer = setTimeout(resolve, fallbackMs + 1500);
      if (!("speechSynthesis" in window) || !text) {
        clearTimeout(timer);
        setTimeout(resolve, text ? fallbackMs : 0);
        return;
      }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-GB";
      u.rate = 0.95;
      u.onend = u.onerror = () => {
        clearTimeout(timer);
        resolve();
      };
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    });
  }

  stop() {
    this.audio?.pause();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }
}
