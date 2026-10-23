// Общие хелперы для e2e-сценариев. Браузер: Chromium из Playwright.
// Микрофон подменяется WAV-файлом (флаги Chromium), так что запись и VAD проверяются по-настоящему.
import { chromium } from "playwright";

export const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";

export async function launch({ wav } = {}) {
  const args = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"];
  if (wav) args.push(`--use-file-for-fake-audio-capture=${wav}`);
  const browser = await chromium.launch({ args });
  // Ширина телефона: интерфейс в первую очередь для Mini App
  const ctx = await browser.newContext({ permissions: ["microphone"], viewport: { width: 400, height: 860 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error("PAGE ERROR:", e.message));
  return { browser, page };
}

/** Регистрация нового пользователя через форму (email + пароль). Логин в е2е не нужен: новый email каждый раз. */
export async function loginByEmail(page, email, password = "e2e-pass-123") {
  await page.goto(`${BASE}/login?mode=register&next=/dashboard`);
  await page.fill("#name", "E2E");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('form button[type="submit"], form button.btn-primary');
  await page.waitForURL((u) => /^\/(dashboard|consent)/.test(new URL(u).pathname), { timeout: 15000 });
}

export function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
  console.log("ok -", msg);
}
