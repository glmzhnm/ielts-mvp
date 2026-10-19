"use client";

import { t } from "@/i18n";
import { isTelegram, openExternal } from "@/lib/telegram";
import type { MicSupport } from "@/lib/recorder";

/** Показываем, если микрофон в этом окружении не работает. В Telegram предлагаем внешний браузер. */
export function MicUnavailable({ reason, externalUrl }: { reason: MicSupport; externalUrl?: string }) {
  const text = reason === "denied" ? t("mic.denied") : reason === "no_api" ? t("mic.noApi") : t("mic.error");
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
      <p>{text}</p>
      {(isTelegram() || reason === "no_api") && (
        <button
          className="mt-3 rounded-md bg-stone-900 px-4 py-2 text-white"
          onClick={() => openExternal(externalUrl ?? window.location.href)}
        >
          {t("mic.openExternal")}
        </button>
      )}
    </div>
  );
}
