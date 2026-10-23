"use client";

import { useState } from "react";
import { t } from "@/i18n";
import { Icon } from "@/components/Icon";

/** 0 — пусто, 1 — слабый, 2 — нормальный, 3 — надёжный. Грубая эвристика: длина + разнообразие символов. */
export function passwordStrength(p: string): 0 | 1 | 2 | 3 {
  if (!p) return 0;
  if (p.length < 8) return 1;
  const kinds = [/[a-zа-яё]/, /[A-ZА-ЯЁ]/, /\d/, /[^\p{L}\d]/u].filter((r) => r.test(p)).length;
  return p.length >= 12 && kinds >= 3 ? 3 : kinds >= 2 || p.length >= 12 ? 2 : 1;
}

const STRENGTH = [
  null,
  { key: "auth.strengthWeak", bar: "bg-coral", text: "text-coral" },
  { key: "auth.strengthOk", bar: "bg-sun", text: "text-[#a26b00]" },
  { key: "auth.strengthStrong", bar: "bg-mint", text: "text-mint" },
] as const;

/** Поле пароля с кнопкой «показать» и (для нового пароля) индикатором надёжности. */
export function PasswordInput({
  id,
  value,
  onChange,
  isNew = false,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  isNew?: boolean;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  const level = isNew ? passwordStrength(value) : 0;
  const s = STRENGTH[level];
  return (
    <div>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          required
          minLength={isNew ? 8 : undefined}
          maxLength={128}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={isNew ? "new-password" : "current-password"}
          className="input pr-12"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-ink-3 hover:text-ink"
          aria-label={visible ? t("auth.hidePassword") : t("auth.showPassword")}
          title={visible ? t("auth.hidePassword") : t("auth.showPassword")}
        >
          <Icon name={visible ? "eyeOff" : "eye"} className="h-5 w-5" />
        </button>
      </div>
      {s && (
        <div className="mt-2 flex items-center gap-3" aria-live="polite">
          <div className="flex flex-1 gap-1">
            {[1, 2, 3].map((i) => (
              <span key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= level ? s.bar : "bg-line"}`} />
            ))}
          </div>
          <span className={`text-xs font-semibold ${s.text}`}>{t(s.key)}</span>
        </div>
      )}
    </div>
  );
}
