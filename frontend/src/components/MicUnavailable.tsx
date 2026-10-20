"use client";

import { t } from "@/i18n";
import { isTelegram, openExternal } from "@/lib/telegram";
import type { MicSupport } from "@/lib/recorder";

/** Показываем, если микрофон в этом окружении не работает. В Telegram предлагаем внешний браузер. */
export function MicUnavailable({ reason, externalUrl }: { reason: MicSupport; externalUrl?: string }) {
  const text = reason === "denied" ? t("mic.denied") : reason === "no_api" ? t("mic.noApi") : t("mic.error");
  return (
    <div className="notice notice-info">
      <p>{text}</p>
      {(isTelegram() || reason === "no_api") && (
        <button
          className="btn btn-primary btn-sm mt-3"
          onClick={() => openExternal(externalUrl ?? window.location.href)}
        >
          {t("mic.openExternal")}
        </button>
      )}
    </div>
  );
}
