"use client";

import { useState } from "react";
import { t } from "@/i18n";
import { isTelegram, openTelegramLink } from "@/lib/telegram";
import { Icon } from "@/components/Icon";

/** «Поделиться результатом»: в Telegram — штатное окно шаринга, в вебе — Web Share API или копирование. */
export function ShareButton({ band }: { band: number }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
    const url = bot ? `https://t.me/${bot}` : window.location.origin;
    const text = t("report.shareText", { band: band.toFixed(1) });
    if (isTelegram()) {
      openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
    } else if (navigator.share) {
      await navigator.share({ text, url }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
    }
  }

  return (
    <button onClick={share} className="btn btn-secondary btn-sm">
      <Icon name="share" className="h-4 w-4" />
      {copied ? t("report.copied") : t("report.share")}
    </button>
  );
}
