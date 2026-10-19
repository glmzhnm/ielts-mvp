"""Тонкий Telegram-бот. Полная логика — на этапе 6."""

import asyncio
import logging
import os

log = logging.getLogger("bot")


async def main() -> None:
    logging.basicConfig(level=logging.INFO)
    if not os.environ.get("TELEGRAM_BOT_TOKEN"):
        # Без токена не падаем, а ждём: чтобы docker-compose поднимался одной командой.
        log.warning("TELEGRAM_BOT_TOKEN не задан — бот спит. Добавь токен в .env и перезапусти сервис bot.")
        while True:
            await asyncio.sleep(3600)


if __name__ == "__main__":
    asyncio.run(main())
