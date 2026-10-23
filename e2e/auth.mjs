// Сценарий: регистрация по email и паролю -> кабинет -> согласие на запись.
import { BASE, assert, launch, loginByEmail } from "./lib.mjs";

const { browser, page } = await launch();
const email = `e2e-${Date.now()}@test.kz`;
await loginByEmail(page, email);
assert(page.url().includes("/dashboard"), "после регистрации попадаем в кабинет");
await page.getByText("Доступно моков: 1").waitFor({ timeout: 10000 });
assert(true, "у нового юзера 1 бесплатный мок");

await page.goto(`${BASE}/consent?next=/dashboard`);
await page.check('input[type="checkbox"]');
await page.click("main button");
await page.waitForURL(/\/dashboard/);
const me = await page.evaluate(async () => {
  const r = await fetch("/api/me", { headers: { Authorization: `Bearer ${localStorage.getItem("ielts_token")}` } });
  return r.json();
});
assert(me.consent_recordings === true && !!me.consent_at, "согласие сохранено с временем");
await browser.close();
