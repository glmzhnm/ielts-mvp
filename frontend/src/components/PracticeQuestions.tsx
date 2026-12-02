"use client";

import { t, type MessageKey } from "@/i18n";
import { Icon } from "@/components/Icon";
import { firstNumber, numbersOf, type Answers, type Group, type Question } from "@/lib/practice";

type Props = {
  groups: Group[];
  answers: Answers;
  /** Нет onChange — режим разбора: поля заблокированы, под каждой группой — правильные ответы и объяснения. */
  onChange?: (n: number, value: string | string[]) => void;
  evidenceLabel?: MessageKey;
};

const TFNG = ["TRUE", "FALSE", "NOT GIVEN"];
const YNNG = ["YES", "NO", "NOT GIVEN"];

function rangeLabel(g: Group): string {
  const ns = g.questions.flatMap(numbersOf);
  const [a, b] = [Math.min(...ns), Math.max(...ns)];
  return a === b ? `${t("practice.question")} ${a}` : t("practice.questionsRange", { from: a, to: b });
}

/** Состояние вопроса в разборе: null — ещё не сдано, true/false — верно ли (для mcq_multi — все буквы). */
function verdict(q: Question): boolean | null {
  if (!q.result) return null;
  return Object.values(q.result).every(Boolean);
}

function Num({ q }: { q: Question }) {
  const v = verdict(q);
  const tone = v == null ? "bg-paper text-ink-2" : v ? "bg-mint text-white" : "bg-coral text-white";
  return (
    <span className={`flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg px-1.5 text-xs font-bold tabular-nums ${tone}`}>
      {numbersOf(q).join("–")}
    </span>
  );
}

function Choice({ label, picked, disabled, onClick, wide = false }: { label: string; picked: boolean; disabled: boolean; onClick: () => void; wide?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded-xl border px-3 py-1.5 text-sm font-semibold transition ${wide ? "w-full text-left" : ""} ${
        picked ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-2 hover:border-brand/50"
      } disabled:cursor-default`}
    >
      {label}
    </button>
  );
}

/** Поле для вписываемого ответа прямо в строке текста. */
function GapInput({ n, value, onChange, review }: { n: number; value: string; onChange?: (v: string) => void; review?: boolean | null }) {
  const tone = review == null ? "border-line focus:border-brand" : review ? "border-mint bg-mint-soft" : "border-coral bg-coral-soft";
  return (
    <span className="mx-0.5 inline-flex items-center gap-1 align-baseline">
      <span className="text-xs font-bold text-ink-3">{n}</span>
      <input
        value={value}
        disabled={!onChange}
        onChange={(e) => onChange?.(e.target.value)}
        aria-label={`${t("practice.question")} ${n}`}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        className={`w-32 rounded-lg border bg-surface px-2 py-0.5 text-sm outline-none transition ${tone}`}
      />
    </span>
  );
}

function GapLines({ g, answers, onChange }: { g: Group; answers: Answers; onChange?: Props["onChange"] }) {
  const byN = new Map(g.questions.map((q) => [firstNumber(q), q]));
  return (
    <div className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-[15px] leading-9">
      {g.title && <p className="font-display text-base font-bold leading-snug">{g.title}</p>}
      {(g.lines ?? []).map((line, i) =>
        line.startsWith("## ") ? (
          <p key={i} className="pt-1 text-xs font-bold uppercase tracking-wide text-ink-3">
            {line.slice(3)}
          </p>
        ) : (
          <p key={i}>
            {line.split(/(\{\d+\})/).map((chunk, j) => {
              const m = chunk.match(/^\{(\d+)\}$/);
              if (!m) return <span key={j}>{chunk}</span>;
              const n = Number(m[1]);
              const q = byN.get(n);
              return (
                <GapInput
                  key={j}
                  n={n}
                  value={String(answers[String(n)] ?? "")}
                  onChange={onChange && ((v) => onChange(n, v))}
                  review={q ? verdict(q) : null}
                />
              );
            })}
          </p>
        ),
      )}
    </div>
  );
}

function QuestionRow({ g, q, answers, onChange }: { g: Group; q: Question; answers: Answers; onChange?: Props["onChange"] }) {
  const n = firstNumber(q);
  const value = answers[String(n)];
  const set = (v: string | string[]) => onChange?.(n, v);
  const disabled = !onChange;

  let control: React.ReactNode = null;
  if (g.type === "tfng" || g.type === "ynng") {
    control = (
      <div className="flex flex-wrap gap-1.5">
        {(g.type === "tfng" ? TFNG : YNNG).map((o) => (
          <Choice key={o} label={o} picked={value === o} disabled={disabled} onClick={() => set(o)} />
        ))}
      </div>
    );
  } else if (g.type === "mcq" || g.type === "mcq_multi") {
    const multi = g.type === "mcq_multi";
    const picked = new Set(Array.isArray(value) ? value : value ? [value] : []);
    const limit = numbersOf(q).length;
    control = (
      <div className="space-y-1.5">
        {multi && <p className="text-xs font-semibold text-ink-3">{t("practice.chooseN", { n: limit })}</p>}
        {(q.options ?? []).map((o) => (
          <Choice
            key={o.key}
            wide
            label={`${o.key}  ${o.text}`}
            picked={picked.has(o.key)}
            disabled={disabled}
            onClick={() => {
              if (!multi) return set(o.key);
              const next = new Set(picked);
              if (next.has(o.key)) next.delete(o.key);
              else if (next.size < limit) next.add(o.key);
              set([...next].sort());
            }}
          />
        ))}
      </div>
    );
  } else if (g.type === "matching") {
    control = (
      <select
        value={String(value ?? "")}
        disabled={disabled}
        onChange={(e) => set(e.target.value)}
        aria-label={`${t("practice.question")} ${n}`}
        className="rounded-xl border border-line bg-surface px-3 py-1.5 text-sm font-semibold outline-none focus:border-brand"
      >
        <option value="">{t("practice.select")}</option>
        {(g.options ?? []).map((o) => (
          <option key={o.key} value={o.key}>
            {o.key}
          </option>
        ))}
      </select>
    );
  }

  return (
    <li className="flex gap-3">
      <Num q={q} />
      <div className="min-w-0 flex-1 space-y-2">
        {q.text && <p className="leading-relaxed">{q.text}</p>}
        {control}
      </div>
    </li>
  );
}

/** Под группой в разборе: что ответил, правильный ответ, почему и цитата из текста. */
function ReviewList({ g, evidenceLabel }: { g: Group; evidenceLabel: MessageKey }) {
  return (
    <ul className="space-y-2">
      {g.questions.map((q) => {
        const ok = verdict(q);
        const your = Array.isArray(q.your) ? q.your.join(", ") : q.your;
        return (
          <li key={firstNumber(q)} className={`rounded-xl border-l-4 bg-surface p-3.5 text-sm ${ok ? "border-mint" : "border-coral"}`}>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-bold tabular-nums">{numbersOf(q).join("–")}</span>
              <span className={ok ? "text-mint" : "text-coral"}>
                <Icon name={ok ? "check" : "x"} className="mr-1 inline h-3.5 w-3.5" strokeWidth={2.6} />
                {t("practice.your")}: <b>{your?.trim() ? your : t("practice.noAnswer")}</b>
              </span>
              {!ok && (
                <span className="text-ink-2">
                  {t("practice.correctAnswer")}: <b className="text-ink">{q.answer_display}</b>
                </span>
              )}
            </p>
            {q.explanation && <p className="mt-1.5 leading-relaxed text-ink-2">{q.explanation}</p>}
            {q.evidence && (
              <p className="mt-1.5 text-xs text-ink-3">
                {t(evidenceLabel)}: <q className="italic">{q.evidence}</q>
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function PracticeQuestions({ groups, answers, onChange, evidenceLabel = "practice.evidence" }: Props) {
  return (
    <div className="space-y-8">
      {groups.map((g, i) => (
        <section key={i} className="space-y-4">
          <div>
            <p className="eyebrow">{rangeLabel(g)}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">{g.instructions}</p>
          </div>
          {g.type === "matching" && g.options && (
            <ul className="grid gap-1 rounded-2xl border border-line bg-paper p-4 text-sm">
              {g.options.map((o) => (
                <li key={o.key} className="flex gap-3">
                  <span className="w-8 shrink-0 font-bold">{o.key}</span>
                  <span>{o.text}</span>
                </li>
              ))}
            </ul>
          )}
          {g.type === "gap" ? (
            <GapLines g={g} answers={answers} onChange={onChange} />
          ) : (
            <ol className="space-y-5">
              {g.questions.map((q) => (
                <QuestionRow key={firstNumber(q)} g={g} q={q} answers={answers} onChange={onChange} />
              ))}
            </ol>
          )}
          {!onChange && <ReviewList g={g} evidenceLabel={evidenceLabel} />}
        </section>
      ))}
    </div>
  );
}
