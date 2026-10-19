// Сценарий: профиль (реальный экзамен) + админка (список, разметка, метрики, себестоимость).
// Пароль админки — ADMIN_PASSWORD из .env (по умолчанию в .env.example: change-me-admin).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BASE, assert, launch, loginByEmail } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const PASSWORD = process.env.ADMIN_PASSWORD || "change-me-admin";
const { browser, page } = await launch();

// Профиль: «я сдал реальный экзамен»
await loginByEmail(page, `profile-${Date.now()}@test.kz`);
await page.goto(`${BASE}/profile`);
await page.fill('input[type="date"]', "2026-09-15");
await page.locator("form select").first().selectOption("7");
await page.getByRole("button", { name: "Сохранить результат" }).click();
await page.getByText("Спасибо! Результат сохранён.").waitFor();
assert(true, "реальный результат сохранён в профиле");

// Админка
await page.goto(`${BASE}/admin`);
await page.fill('input[type="password"]', "wrong");
await page.getByRole("button", { name: "Войти" }).click();
await page.getByText("Неверный пароль").waitFor();
await page.fill('input[type="password"]', PASSWORD);
await page.getByRole("button", { name: "Войти" }).click();
await page.getByText(/Всего: \d+/).waitFor();
assert(true, "вход в админку по паролю");

// Первый оценённый мок
await page.selectOption("select", "scored");
await page.waitForTimeout(800);
await page.locator("tbody a").first().click();
await page.getByText("Оценка модели").waitFor();
await page.fill('input[placeholder="Имя оценщика"]', "e2e-teacher");
const selects = page.locator("aside form select");
for (let i = 0; i < 4; i++) await selects.nth(i).selectOption(["6", "6.5", "6", "7"][i]);
await page.getByRole("button", { name: "Сохранить" }).click();
await page.getByText("e2e-teacher").waitFor();
assert(true, "разметка human_ratings сохранена");
await page.screenshot({ path: path.join(here, "out/admin-mock.png"), fullPage: true });

await page.getByRole("link", { name: "Точность" }).click();
await page.getByText("Размечено моков").waitFor();
const metrics = await page.textContent("table");
assert(/Overall\d+/.test(metrics.replace(/\s/g, "")), "таблица метрик точности");

await page.getByRole("link", { name: "Себестоимость" }).click();
await page.getByText(/Итого: \$/).waitFor();
assert(true, "страница себестоимости");
await browser.close();
