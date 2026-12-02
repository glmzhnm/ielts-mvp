// Типы Reading/Listening (формат — seed/practice/README.md) и хелперы для страниц теста и разбора.
import { getLocale } from "@/i18n";

export type Kind = "reading" | "listening";
export type Option = { key: string; text: string };
export type Question = {
  n?: number;
  ns?: number[];
  text?: string;
  options?: Option[];
  // есть только в разборе
  answer?: string | string[];
  explanation?: string;
  evidence?: string;
  your?: string | string[] | null;
  result?: Record<string, boolean>;
  answer_display?: string;
};
export type Group = {
  type: "tfng" | "ynng" | "mcq" | "mcq_multi" | "matching" | "gap";
  instructions: string;
  title?: string;
  options?: Option[];
  lines?: string[];
  max_words?: number;
  questions: Question[];
};
export type Paragraph = { label: string | null; heading?: string; text: string };
export type Passage = { title: string; intro?: string; paragraphs: Paragraph[] };
export type Part = {
  title: string;
  minutes?: number;
  context?: string;
  passages?: Passage[]; // Reading: обычно один текст, в секциях 1–2 General Training — несколько
  script?: { v: string; t: string }[];
  lines?: number;
  questions?: number;
  number?: number;
  groups: Group[];
};
export type Answers = Record<string, string | string[]>;

export const numbersOf = (q: Question): number[] => q.ns ?? [q.n as number];
export const firstNumber = (q: Question): number => numbersOf(q)[0];

export function partRange(part: Part): [number, number] {
  const ns = part.groups.flatMap((g) => g.questions.flatMap(numbersOf));
  return [Math.min(...ns), Math.max(...ns)];
}

/** Есть ли ответ на вопрос (для счётчика «без ответа»). */
export function isAnswered(a: Answers, q: Question): boolean {
  const v = a[String(firstNumber(q))];
  return Array.isArray(v) ? v.length > 0 : !!v?.trim();
}

export function localTitle(title: Record<string, string>): string {
  return title[getLocale()] ?? title.en;
}

/** «12:05» из секунд. */
export function clock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Черновик ответов в браузере: перезагрузка страницы не стирает ответы. Хранилище может быть недоступно. */
export function loadDraft(key: string): Answers {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}") as Answers;
  } catch {
    return {};
  }
}
export function saveDraft(key: string, a: Answers | null) {
  try {
    if (a) localStorage.setItem(key, JSON.stringify(a));
    else localStorage.removeItem(key);
  } catch {
    // приватный режим — без черновика
  }
}
