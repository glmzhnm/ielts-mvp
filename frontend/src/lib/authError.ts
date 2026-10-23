import { t, type MessageKey } from "@/i18n";
import { ApiError } from "@/lib/api";

/** Код ошибки бэкенда → текст для пользователя. */
export function authError(err: unknown): string {
  const st = err instanceof ApiError ? err.status : 0;
  const detail = err instanceof ApiError && typeof err.detail === "string" ? err.detail : "";
  const byDetail: Record<string, MessageKey> = {
    invalid_credentials: "auth.invalidCredentials",
    email_taken: "auth.emailTaken",
    weak_password: "auth.weakPassword",
    name_required: "auth.nameRequired",
    invalid_email: "auth.invalidEmail",
    invalid_or_expired_link: "auth.linkInvalid",
  };
  if (byDetail[detail]) return t(byDetail[detail]);
  return st === 429 ? t("auth.tooMany") : t("common.error");
}
