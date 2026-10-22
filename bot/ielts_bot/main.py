"""Тонкий Telegram-бот: /start с кнопкой Mini App, /result с последним баллом и кнопкой «поделиться».

Уведомление «отчёт готов» шлёт воркер бэкенда напрямую через Bot API — боту не нужно ничего опрашивать.
Бот ходит в бэкенд по внутреннему API с общим секретом BOT_INTERNAL_TOKEN.
"""

import asyncio
import logging
import os

import httpx
from aiogram import Bot, Dispatcher
from aiogram.filters import Command, CommandStart
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, MenuButtonWebApp, Message, WebAppInfo

from ielts_bot import texts

log = logging.getLogger("bot")

TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "")
WEBAPP_URL = os.environ.get("TELEGRAM_WEBAPP_URL", "http://localhost:3000").rstrip("/")
BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:8000").rstrip("/")
BOT_INTERNAL_TOKEN = os.environ.get("BOT_INTERNAL_TOKEN", "")

dp = Dispatcher()


def app_button(text: str, path: str = "/dashboard") -> InlineKeyboardButton:
    url = f"{WEBAPP_URL}{path}"
    # Mini App открывается только по HTTPS; в локальной разработке даём обычную ссылку
    if url.startswith("https://"):
        return InlineKeyboardButton(text=text, web_app=WebAppInfo(url=url))
    return InlineKeyboardButton(text=text, url=url)


def pick_locale(data: dict | None, message: Message) -> str:
    """Язык, выбранный в приложении (бэкенд), иначе язык Telegram, иначе русский."""
    tg_lang = message.from_user.language_code if message.from_user else None
    return texts.normalize((data or {}).get("locale")) or texts.normalize(tg_lang) or "ru"


@dp.message(CommandStart())
async def start(message: Message) -> None:
    loc = pick_locale(await fetch_last_result(message.from_user.id), message)
    kb = InlineKeyboardMarkup(inline_keyboard=[[app_button(texts.get(loc, "OPEN_APP"))]])
    await message.answer(texts.get(loc, "START"), reply_markup=kb)


@dp.message(Command("help"))
async def help_cmd(message: Message) -> None:
    loc = pick_locale(await fetch_last_result(message.from_user.id), message)
    await message.answer(texts.get(loc, "HELP"))


async def fetch_last_result(telegram_id: int) -> dict | None:
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            r = await client.get(
                f"{BACKEND_URL}/api/internal/bot/last-result",
                params={"telegram_id": telegram_id},
                headers={"X-Bot-Token": BOT_INTERNAL_TOKEN},
            )
            r.raise_for_status()
            return r.json()
    except httpx.HTTPError:
        log.exception("backend request failed")
        return None


@dp.message(Command("result"))
async def result(message: Message) -> None:
    data = await fetch_last_result(message.from_user.id)
    loc = pick_locale(data, message)
    if data is None:
        await message.answer(texts.get(loc, "BACKEND_DOWN"))
        return
    if not data.get("found"):
        await message.answer(
            texts.get(loc, "NO_RESULT"),
            reply_markup=InlineKeyboardMarkup(inline_keyboard=[[app_button(texts.get(loc, "OPEN_APP"))]]),
        )
        return
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [app_button(texts.get(loc, "OPEN_REPORT"), f"/report/{data['session_id']}")],
            [InlineKeyboardButton(text=texts.get(loc, "SHARE"), url=data["share_url"])],
        ]
    )
    await message.answer(texts.get(loc, "RESULT").format(**data), reply_markup=kb)


async def main() -> None:
    logging.basicConfig(level=logging.INFO)
    if not TOKEN:
        # Без токена не падаем, а ждём: чтобы docker-compose поднимался одной командой.
        log.warning("TELEGRAM_BOT_TOKEN не задан — бот спит. Добавь токен в .env и перезапусти сервис bot.")
        while True:
            await asyncio.sleep(3600)
    bot = Bot(TOKEN)
    if WEBAPP_URL.startswith("https://"):
        # Кнопка меню рядом с полем ввода — открывает Mini App из любого места чата
        await bot.set_chat_menu_button(
            menu_button=MenuButtonWebApp(text="IELTS", web_app=WebAppInfo(url=f"{WEBAPP_URL}/dashboard"))
        )
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
