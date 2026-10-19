// Сценарий: «купить» в режиме fake door -> оставить контакт -> админ видит заказ и подтверждает -> +моки.
import { BASE, assert, launch, loginByEmail } from "./lib.mjs";

const PASSWORD = process.env.ADMIN_PASSWORD || "change-me-admin";
const contact = `@e2e_${Date.now()}`;
const { browser, page } = await launch();
await loginByEmail(page, `buy-${Date.now()}@test.kz`);
await page.goto(`${BASE}/buy`);
await page.getByRole("button", { name: "Купить" }).nth(1).click(); // пакет из 3 моков
await page.getByText("Оплата скоро появится").waitFor();
await page.fill('input[placeholder="Telegram или email"]', contact);
await page.getByRole("button", { name: "Оставить контакт" }).click();
await page.getByText("Спасибо! Мы напишем тебе.").waitFor();
assert(true, "fake door: намерение и контакт сохранены");

const userToken = await page.evaluate(() => localStorage.getItem("ielts_token"));
await page.goto(`${BASE}/admin/orders`);
await page.fill('input[type="password"]', PASSWORD);
await page.getByRole("button", { name: "Войти" }).click();
const row = page.locator("tr", { hasText: contact });
await row.waitFor();
await row.getByRole("button", { name: "Подтвердить оплату" }).click();
await row.getByText("оплачен").waitFor();
const me = await page.evaluate(async (tok) => (await fetch("/api/me", { headers: { Authorization: `Bearer ${tok}` } })).json(), userToken);
assert(me.paid_mocks_left === 3, `после подтверждения оплачено моков: ${me.paid_mocks_left}`);
await browser.close();
