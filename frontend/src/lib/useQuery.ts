"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * Читает query-параметр из адресной строки (без useSearchParams — тому нужен Suspense при пререндере).
 * На сервере возвращает undefined («ещё не знаем»), в браузере — string | null.
 */
export function useQueryParam(name: string): string | null | undefined {
  return useSyncExternalStore(
    noopSubscribe,
    () => new URLSearchParams(window.location.search).get(name),
    () => undefined,
  );
}
