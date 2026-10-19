// Запись с микрофона + простой VAD (детектор голоса) по громкости.
//
// Почему свой VAD, а не @ricky0123/vad-web: тот тянет onnxruntime-web + wasm-модель (~2 МБ),
// которые надо отдельно раздавать и которые капризны во встроенном браузере Telegram на iOS.
// Нам нужно только "человек замолчал на N секунд" — для этого хватает энергии сигнала
// с адаптивным порогом шума. Если понадобится точнее — заменить реализацию detectLoop().

export type RecorderOptions = {
  maxMs: number; // жёсткий лимит длины ответа
  silenceMs: number; // столько тишины после речи = конец ответа
  noSpeechMs?: number; // если человек так и не начал говорить — останавливаемся
  onLevel?: (level: number, speaking: boolean) => void; // для индикатора громкости
};

export type RecordingResult = {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  stoppedBy: "silence" | "max" | "manual" | "no_speech";
  hadSpeech: boolean;
};

export type MicSupport = "ok" | "no_api" | "denied" | "error";

/** Есть ли в этом окружении getUserMedia + MediaRecorder (в старых WebView нет). */
export function micApiAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof window.MediaRecorder !== "undefined"
  );
}

/** Выбираем формат, который поддерживает браузер: webm/opus (Chrome, Android), mp4 (iOS Safari). */
function pickMime(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const c of candidates) if (MediaRecorder.isTypeSupported?.(c)) return c;
  return "";
}

/** Один раз запрашиваем микрофон и переиспользуем поток весь экзамен (иначе iOS спрашивает каждый раз). */
export class Mic {
  stream: MediaStream | null = null;
  ctx: AudioContext | null = null;

  async open(): Promise<MicSupport> {
    if (!micApiAvailable()) return "no_api";
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      // AudioContext нужно создавать по клику пользователя — open() вызывается из обработчика кнопки
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      return "ok";
    } catch (e) {
      const name = (e as DOMException)?.name;
      return name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error";
    }
  }

  close() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    this.stream = null;
    this.ctx = null;
  }
}

/** Активная запись. stop() — ручная остановка (кнопка «Закончил»), cancel() — выбросить запись. */
export class Recording {
  private recorder: MediaRecorder;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private stopReason: RecordingResult["stoppedBy"] = "manual";
  private hadSpeech = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private cancelled = false;
  readonly done: Promise<RecordingResult>;

  constructor(private mic: Mic, private opts: RecorderOptions) {
    if (!mic.stream || !mic.ctx) throw new Error("mic not open");
    const mimeType = pickMime();
    this.recorder = new MediaRecorder(mic.stream, mimeType ? { mimeType } : undefined);
    this.done = new Promise((resolve, reject) => {
      this.recorder.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
      this.recorder.onerror = () => reject(new Error("recorder error"));
      this.recorder.onstop = () => {
        clearInterval(this.timer);
        if (this.cancelled) return reject(new Error("cancelled"));
        const type = this.recorder.mimeType || mimeType || "audio/webm";
        resolve({
          blob: new Blob(this.chunks, { type }),
          mimeType: type,
          durationSec: (performance.now() - this.startedAt) / 1000,
          stoppedBy: this.stopReason,
          hadSpeech: this.hadSpeech,
        });
      };
    });
    void mic.ctx.resume();
    this.startedAt = performance.now();
    this.recorder.start(250); // чанки по 250 мс, чтобы не потерять хвост при остановке
    this.detectLoop();
  }

  private detectLoop() {
    const ctx = this.mic.ctx!;
    const src = ctx.createMediaStreamSource(this.mic.stream!);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);

    // Адаптивный порог: оцениваем фон шума первые ~0.5 с и медленно подстраиваемся под тишину.
    let noiseFloor = 0.01;
    let lastVoiceAt = performance.now();
    const tick = () => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const rms = Math.sqrt(sum / buf.length);
      const now = performance.now();
      const elapsed = now - this.startedAt;
      // Голос — заметно громче фона, но не ниже абсолютного минимума
      const threshold = Math.max(noiseFloor * 3, 0.015);
      const speaking = rms > threshold;
      if (speaking) {
        lastVoiceAt = now;
        if (elapsed > 300) this.hadSpeech = true; // первые 300 мс игнорируем (щелчок микрофона)
      } else {
        noiseFloor = noiseFloor * 0.98 + rms * 0.02;
      }
      this.opts.onLevel?.(Math.min(1, rms / 0.2), speaking);

      if (elapsed >= this.opts.maxMs) this.finish("max");
      else if (this.hadSpeech && now - lastVoiceAt >= this.opts.silenceMs) this.finish("silence");
      else if (!this.hadSpeech && this.opts.noSpeechMs && elapsed >= this.opts.noSpeechMs) this.finish("no_speech");
    };
    // setInterval, а не requestAnimationFrame: rAF замирает при свёрнутом WebView
    this.timer = setInterval(tick, 50);
  }

  private finish(reason: RecordingResult["stoppedBy"]) {
    if (this.recorder.state === "inactive") return;
    this.stopReason = reason;
    this.recorder.stop();
  }

  stop() {
    this.finish("manual");
  }

  cancel() {
    this.cancelled = true;
    this.finish("manual");
  }

  get elapsedSec() {
    return (performance.now() - this.startedAt) / 1000;
  }
}
