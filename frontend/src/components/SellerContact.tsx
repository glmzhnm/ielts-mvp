"use client";

import { t } from "@/i18n";
import { SELLER_PHONE, SELLER_TELEGRAM, sellerPhoneDisplay, sellerTelegramUrl, sellerWhatsappUrl } from "@/lib/contacts";
import { openExternal, openTelegramLink } from "@/lib/telegram";
import { Icon } from "@/components/Icon";

/** Карточка «купить мок через владельца»: Telegram, WhatsApp, телефон. */
export function SellerContact({ className = "" }: { className?: string }) {
  return (
    <div className={`card rise mx-auto max-w-xl p-6 sm:p-8 ${className}`}>
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
        <Icon name="message" className="h-6 w-6" />
      </span>
      <p className="mt-5 text-2xl font-extrabold">{t("buy.sellerTitle")}</p>
      <p className="mt-2 leading-relaxed text-ink-2">{t("buy.sellerText")}</p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <button onClick={() => openTelegramLink(sellerTelegramUrl)} className="btn btn-primary flex-1">
          <Icon name="message" className="h-4 w-4" />
          {t("buy.sellerTelegram")}
        </button>
        <button onClick={() => openExternal(sellerWhatsappUrl)} className="btn btn-secondary flex-1">
          <Icon name="phone" className="h-4 w-4" />
          {t("buy.sellerWhatsapp")}
        </button>
      </div>
      <p className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm font-semibold text-ink-2">
        <span className="select-all">@{SELLER_TELEGRAM}</span>
        <a href={`tel:${SELLER_PHONE}`} className="hover:text-ink">{sellerPhoneDisplay}</a>
      </p>
    </div>
  );
}
