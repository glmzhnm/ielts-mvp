// Обёртка над Telegram WebApp API (скрипт telegram-web-app.js подключён в layout).
// Вне Telegram объект тоже существует, но initData пустая — так и определяем, где мы.

type TgWebApp = {
  initData: string;
  platform: string;
  ready: () => void;
  expand: () => void;
  openLink: (url: string, opts?: { try_instant_view?: boolean }) => void;
  openTelegramLink: (url: string) => void;
};

function webApp(): TgWebApp | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp ?? null;
}

export function isTelegram(): boolean {
  return !!webApp()?.initData;
}

export function tgInitData(): string {
  return webApp()?.initData ?? "";
}

export function tgReady() {
  const w = webApp();
  if (w?.initData) {
    w.ready();
    w.expand();
  }
}

/** Открыть ссылку во внешнем браузере (из Mini App) или в новой вкладке (в вебе). */
export function openExternal(url: string) {
  const w = webApp();
  if (w?.initData) w.openLink(url);
  else window.open(url, "_blank", "noopener");
}

export function openTelegramLink(url: string) {
  const w = webApp();
  if (w?.initData) w.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
}
