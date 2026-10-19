// Сценарий: полный мок от старта до конца. Микрофон = fixtures/speech-pause.wav по кругу
// (2.5 с «речи», 6 с тишины) — так VAD сам завершает каждый ответ, как у живого человека.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BASE, assert, launch, loginByEmail } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const { browser, page } = await launch({ wav: path.join(here, "fixtures/speech-pause.wav") });
await loginByEmail(page, `mock-${Date.now()}@test.kz`);
await page.goto(`${BASE}/consent?next=/dashboard`);
await page.check('input[type="checkbox"]');
await page.click("main button");
await page.waitForURL(/\/dashboard/);
await page.getByRole("button", { name: "Начать пробный экзамен" }).click();
await page.waitForURL(/\/mock\//);
const sessionId = page.url().split("/mock/")[1];
await page.getByRole("button", { name: "Начать экзамен" }).click();

// Ждём конца экзамена, по пути отмечаем фазы
const seen = new Set();
const deadline = Date.now() + 6 * 60_000;
while (Date.now() < deadline) {
  const text = await page.textContent("main");
  if (text.includes("Подготовка") && !seen.has("prep")) {
    await page.screenshot({ path: path.join(here, "out/part2.png") });
    seen.add("prep");
    await page.fill("textarea", "book: Sapiens; history; why interesting");
    await page.getByRole("button", { name: "Начать говорить" }).click();
  }
  if (text.includes("Твой ответ")) seen.add("answer");
  if (!seen.has("repeat") && text.includes("Повторить вопрос")) {
    seen.add("repeat"); // проверяем повтор вопроса: запись сбрасывается, вопрос звучит снова
    await page.getByRole("button", { name: "Повторить вопрос" }).click();
  }
  if (text.includes("Экзаменатор говорит")) seen.add("examiner");
  if (text.includes("Экзамен завершён")) break;
  await page.waitForTimeout(500);
}
assert((await page.textContent("main")).includes("Экзамен завершён"), "экзамен дошёл до конца");
assert(seen.has("prep") && seen.has("answer") && seen.has("repeat"), `фазы: ${[...seen].join(",")}`);

const state = await page.evaluate(async (id) => {
  const h = { Authorization: `Bearer ${localStorage.getItem("ielts_token")}` };
  return (await fetch(`/api/mocks`, { headers: h })).json().then((l) => l.find((m) => m.id === id));
}, sessionId);
assert(state && state.status !== "in_progress", `статус мока после конца: ${state?.status}`);
// Отчёт: воркер оценивает мок (с моками провайдеров — за секунды)
await page.getByRole("link", { name: "Перейти к отчёту" }).click();
await page.getByText("Общий балл").waitFor({ timeout: 120_000 });
const body = await page.textContent("main");
assert(body.includes("3 главных приоритета") && body.includes("Расшифровка ответов"), "отчёт отрисован");
assert(/Fluency and Coherence\s*\d\.\d/.test(body), "есть балл по Fluency");
await page.screenshot({ path: path.join(here, "out/report.png"), fullPage: true });
console.log("session:", sessionId, "screenshot: e2e/out/report.png");
await browser.close();
