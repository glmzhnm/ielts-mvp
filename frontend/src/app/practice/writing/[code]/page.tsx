"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { api, ApiError } from "@/lib/api";
import { clock, localTitle } from "@/lib/practice";
import { useQueryParam } from "@/lib/useQuery";
import {
  MIN_CHECK_WORDS,
  TASK_KINDS,
  countWords,
  loadText,
  saveText,
  taskLabel,
  typeLabel,
  type Quota,
  type TaskKind,
  type WritingTask,
} from "@/lib/writing";
import { RequireAuth } from "@/components/RequireAuth";
import { Container } from "@/components/Container";
import { Icon } from "@/components/Icon";
import { StateCard } from "@/components/ui";
import { WritingVisual } from "@/components/WritingVisual";
import { QuotaCard } from "@/components/WritingUi";

const MINUTES: Record<TaskKind, number> = { task2: 40, general1: 20, academic1: 20 };
const MIN_WORDS: Record<TaskKind, number> = { task2: 250, general1: 150, academic1: 150 };

function TaskCard({ task }: { task: WritingTask }) {
  return (
    <article className="card space-y-4 p-5 sm:p-7 lg:sticky lg:top-20">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip bg-brand-soft text-brand">{taskLabel(task.task)}</span>
        <span className="chip bg-surface-2 text-ink-2 ring-1 ring-line/70">{typeLabel(task.type)}</span>
      </div>
      <h1 className="font-display text-2xl font-extrabold">{localTitle(task.topic)}</h1>
      <p className="text-sm text-ink-3">{t("writing.taskMeta", { min: task.minutes, words: task.min_words })}</p>
      <div className="space-y-3 rounded-2xl bg-surface-2 p-4 text-[15px] leading-relaxed ring-1 ring-line/70">
        <p className="whitespace-pre-line font-semibold">{task.prompt}</p>
        {task.visual && <WritingVisual v={task.visual} />}
        {task.greeting && <p className="whitespace-pre-line">{`Begin your letter as follows:\n${task.greeting}`}</p>}
        <p className="whitespace-pre-line text-ink-2">{task.tail}</p>
      </div>
    </article>
  );
}

function CustomTaskForm({ kind, setKind, prompt, setPrompt }: { kind: TaskKind; setKind: (k: TaskKind) => void; prompt: string; setPrompt: (p: string) => void }) {
  return (
    <section className="card space-y-4 p-5 sm:p-7 lg:sticky lg:top-20">
      <h1 className="font-display text-2xl font-extrabold">{t("writing.custom")}</h1>
      <p className="text-sm text-ink-2">{t("writing.customHint")}</p>
      <div>
        <p className="mb-2 text-sm font-semibold">{t("writing.customType")}</p>
        <div className="flex flex-wrap gap-1.5">
          {TASK_KINDS.map((k) => (
            <button key={k} onClick={() => setKind(k)} className={`btn btn-sm ${k === kind ? "btn-primary" : "btn-secondary"}`}>
              {taskLabel(k)}
            </button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="mb-2 block text-sm font-semibold">{t("writing.customPrompt")}</span>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={2000}
          rows={7}
          placeholder={t("writing.customPromptPh")}
          className="input w-full resize-y leading-relaxed"
        />
      </label>
      {kind === "academic1" && <p className="rounded-xl bg-sun-soft p-3 text-sm text-[#7a5200]">{t("writing.customAcademicHint")}</p>}
    </section>
  );
}

function Editor({ task, code, initialKind }: { task: WritingTask | null; code: string; initialKind: TaskKind }) {
  const router = useRouter();
  const draftKey = `writing:${code}`;
  const [kind, setKind] = useState<TaskKind>(task?.task ?? initialKind);
  const [prompt, setPrompt] = useState(() => (task ? "" : loadText(`${draftKey}:prompt`)));
  const [text, setText] = useState(() => loadText(draftKey));
  const [quota, setQuota] = useState<Quota | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const minutes = task?.minutes ?? MINUTES[kind];
  const minWords = task?.min_words ?? MIN_WORDS[kind];
  const words = countWords(text);
  const left = minutes * 60 - Math.floor((now - startedAt) / 1000);

  useEffect(() => {
    api<{ quota: Quota }>("/api/writing").then((r) => setQuota(r.quota)).catch(() => {});
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  function edit(v: string) {
    setText(v);
    saveText(draftKey, v);
  }
  function editPrompt(v: string) {
    setPrompt(v);
    saveText(`${draftKey}:prompt`, v);
  }

  async function submit() {
    if (submitting) return;
    if (words < MIN_CHECK_WORDS) return window.alert(t("writing.errTooShort", { n: MIN_CHECK_WORDS }));
    if (!task && prompt.trim().length < 20) return window.alert(t("writing.errPrompt"));
    if (words < minWords && !window.confirm(t("writing.underMin", { n: minWords }))) return;
    setSubmitting(true);
    try {
      const body = task ? { task_code: task.code } : { task: kind, prompt };
      const r = await api<{ id: string }>("/api/writing/checks", {
        body: { ...body, essay: text, duration_sec: Math.round((Date.now() - startedAt) / 1000) },
      });
      saveText(draftKey, null);
      saveText(`${draftKey}:prompt`, null);
      router.push(`/practice/writing/check/${r.id}`);
    } catch (e) {
      setSubmitting(false);
      const detail = e instanceof ApiError ? e.detail : null;
      const msg: Record<string, string> = {
        writing_quota: t("writing.quotaOut"),
        too_short: t("writing.errTooShort", { n: MIN_CHECK_WORDS }),
        too_long: t("writing.errTooLong"),
        prompt_too_short: t("writing.errPrompt"),
      };
      window.alert(typeof detail === "string" && msg[detail] ? msg[detail] : t("common.error"));
    }
  }

  const out = quota !== null && quota.left === 0;
  return (
    <Container as="main" className="space-y-4 py-6">
      <Link href="/practice/writing" className="inline-flex items-center gap-1 text-sm font-semibold text-ink-2 hover:text-ink">
        <Icon name="chevron" className="h-4 w-4 rotate-180" />
        {t("writing.toList")}
      </Link>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        {task ? <TaskCard task={task} /> : <CustomTaskForm kind={kind} setKind={setKind} prompt={prompt} setPrompt={editPrompt} />}
        <section className="space-y-3">
          {out && quota && <QuotaCard q={quota} />}
          <div className="card overflow-hidden">
            <textarea
              value={text}
              onChange={(e) => edit(e.target.value)}
              placeholder={t("writing.placeholder")}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="sentences"
              aria-label={t("writing.yourText")}
              className="block min-h-[55dvh] w-full resize-y bg-transparent p-5 text-[16px] leading-relaxed outline-none sm:p-6"
            />
            <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur">
              <span className={`chip tabular-nums ${words >= minWords ? "bg-mint-soft text-mint" : "bg-surface-2 text-ink-2 ring-1 ring-line/70"}`}>
                {t("writing.words", { n: words })}
                <span className="font-normal opacity-75">· {t("writing.minWords", { n: minWords })}</span>
              </span>
              <span className={`chip tabular-nums ${left <= 0 ? "bg-coral-soft text-coral" : left < 300 ? "bg-sun-soft text-[#a26b00]" : "bg-surface-2 text-ink-2 ring-1 ring-line/70"}`}>
                <Icon name="clock" className="h-3.5 w-3.5" />
                {left <= 0 ? t("writing.timeOver") : clock(left)}
              </span>
              <button onClick={submit} disabled={submitting || out} className="btn btn-primary btn-sm ml-auto">
                <Icon name="sparkles" className="h-4 w-4" />
                {t("writing.submit")}
              </button>
            </div>
          </div>
          <p className="text-xs text-ink-3">{t("writing.draftSaved")}</p>
        </section>
      </div>
    </Container>
  );
}

function Page() {
  const { code } = useParams<{ code: string }>();
  const kindParam = useQueryParam("task");
  const custom = code === "custom";
  const [task, setTask] = useState<WritingTask | null | "missing" | "error">(null);
  useEffect(() => {
    if (custom) return;
    api<WritingTask>(`/api/writing/tasks/${code}`)
      .then(setTask)
      .catch((e) => setTask(e instanceof ApiError && e.status === 404 ? "missing" : "error"));
  }, [code, custom]);

  if (task === "missing" || task === "error") {
    return (
      <StateCard kind={task} onRetry={task === "error" ? () => window.location.reload() : undefined}>
        <Link href="/practice/writing" className="btn btn-secondary">
          {t("writing.toList")}
        </Link>
      </StateCard>
    );
  }
  if (kindParam === undefined || (!custom && task === null)) {
    return (
      <Container as="main" className="py-8">
        <div className="skeleton h-96" />
      </Container>
    );
  }
  const initialKind = TASK_KINDS.includes(kindParam as TaskKind) ? (kindParam as TaskKind) : "task2";
  return <Editor key={code} task={custom ? null : task} code={code} initialKind={initialKind} />;
}

export default function WritingTaskPage() {
  return (
    <RequireAuth>
      <Page />
    </RequireAuth>
  );
}
