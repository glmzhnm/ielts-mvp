"use client";

import { useRef, useState } from "react";
import { t, getLocale } from "@/i18n";
import { api } from "@/lib/api";
import { Speaker, type SpeechItem } from "@/lib/speaker";
import { Icon } from "@/components/Icon";

export type VocabWord = {
  id: number;
  word: string;
  pos: string;
  level: string;
  definition: string;
  example: string;
  ru: string;
  kk: string;
  topic: string;
  added: boolean;
  learned: boolean;
};

export type VocabTopic = {
  code: string;
  title: Record<string, string>;
  words: number;
  added: number;
  learned: number;
};

/** Название темы на языке интерфейса. */
export function topicTitle(title: Record<string, string>): string {
  return title[getLocale()] ?? title.en;
}

/** Перевод слова: на русском и казахском интерфейсе; на английском хватает определения. */
export function translation(w: VocabWord): string | null {
  const l = getLocale();
  return l === "ru" ? w.ru : l === "kk" ? w.kk : null;
}

const LEVEL_TONE: Record<string, string> = {
  B1: "bg-mint-soft text-mint",
  B2: "bg-brand-soft text-brand",
  C1: "bg-violet-soft text-violet",
};

export function LevelChip({ level }: { level: string }) {
  return <span className={`chip text-[11px] ${LEVEL_TONE[level] ?? "bg-paper text-ink-3"}`}>{level}</span>;
}

/** Кнопка «Послушать»: озвучка с сервера (кеш в S3), без ключа TTS — голосом браузера. */
export function ListenButton({ wordId, className = "" }: { wordId: number; className?: string }) {
  const speaker = useRef<Speaker | null>(null);
  const cache = useRef<SpeechItem | null>(null);
  const [busy, setBusy] = useState(false);

  async function listen(e: React.MouseEvent) {
    e.stopPropagation();
    // unlock() — синхронно в обработчике клика, иначе iOS не даст проиграть звук после await
    speaker.current ??= new Speaker();
    speaker.current.unlock();
    setBusy(true);
    try {
      cache.current ??= await api<SpeechItem>(`/api/vocab/words/${wordId}/audio`);
      await speaker.current.play(cache.current);
    } catch {
      // нет звука — не страшно, слово и пример на экране
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={listen}
      disabled={busy}
      className={`btn btn-sm btn-secondary !px-2.5 ${className}`}
      aria-label={t("vocab.listen")}
      title={t("vocab.listen")}
    >
      <Icon name="play" className="h-4 w-4" />
    </button>
  );
}
