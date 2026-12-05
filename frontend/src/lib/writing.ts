// Типы Writing (формат заданий — seed/practice/writing/tasks.json) и хелперы для страниц.
import { t, type MessageKey } from "@/i18n";

export type TaskKind = "task2" | "general1" | "academic1";
export const TASK_KINDS: TaskKind[] = ["task2", "general1", "academic1"];
export type Visual = {
  type: "bar" | "line" | "table";
  title: string;
  unit: string;
  categories: string[];
  series: { name: string; values: number[] }[];
};
export type WritingTask = {
  code: string;
  task: TaskKind;
  type: string;
  topic: Record<string, string>;
  prompt: string;
  tail: string;
  visual: Visual | null;
  greeting: string | null;
  minutes: number;
  min_words: number;
  best?: { check_id: string; overall: number } | null;
};
export type Quota = { used: number; limit: number; left: number; next_at: string | null; paying: boolean; paid_limit: number };
export type CheckStatus = "queued" | "checking" | "done" | "failed";
export type CheckRow = {
  id: string;
  task: TaskKind;
  task_code: string | null;
  topic: Record<string, string> | null;
  prompt_preview: string;
  status: CheckStatus;
  overall: number | null;
  words: number;
  created_at: string;
};
export type Criterion = { band: number; comment: string; evidence: string[] };
export type Issue = { fragment: string; correction: string; category: string; explanation: string; start: number | null; end: number | null };
export type Report = {
  criteria: Record<CriterionKey, Criterion>;
  summary: string;
  strengths: string[];
  issues: Issue[];
  vocabulary: { original: string; better: string[] }[];
  paragraphs: { paragraph: number; role: string; comment: string }[];
  improved: string;
  improved_band: number;
};
export type CriterionKey = "task_response" | "coherence" | "lexical" | "grammar";
export const CRITERIA: CriterionKey[] = ["task_response", "coherence", "lexical", "grammar"];
export type Check = CheckRow & {
  prompt: string;
  tail: string;
  visual: Visual | null;
  essay: string;
  duration_sec: number | null;
  min_words: number;
  bands: Record<CriterionKey, number> | null;
  report: Report | null;
  checked_at: string | null;
  can_retry: boolean;
};

/** Минимум слов, с которого бэкенд принимает текст на проверку (MIN_ESSAY_WORDS). */
export const MIN_CHECK_WORDS = 50;

/** Официальные названия критериев (на экзамене они по-английски). */
export function criterionName(key: CriterionKey, task: TaskKind): string {
  if (key === "task_response") return task === "task2" ? "Task Response" : "Task Achievement";
  return { coherence: "Coherence & Cohesion", lexical: "Lexical Resource", grammar: "Grammatical Range & Accuracy" }[key];
}

/** Подсчёт слов как на бэкенде (content.count_words): it's, well-known, 25 — по одному слову. */
export function countWords(text: string): number {
  return text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0;
}

export const taskLabel = (k: TaskKind) => t(`writing.task.${k}` as MessageKey);
export const typeLabel = (type: string) => t(`writing.type.${type}` as MessageKey);
export const categoryLabel = (c: string) => t(`writing.cat.${c}` as MessageKey);

/** Черновик текста в браузере. Хранилище может быть недоступно (приватный режим). */
export function loadText(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
export function saveText(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // без черновика
  }
}
