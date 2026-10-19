// Все строки интерфейса. Компоненты берут текст только через t("ключ").
// Чтобы добавить казахский: заполни kk.ts теми же ключами.
export const ru = {
  "app.name": "IELTS Speaking Mock",
  "common.loading": "Загрузка…",
  "common.error": "Что-то пошло не так. Попробуй ещё раз.",
  "common.backendOk": "Бэкенд на связи",
  "common.backendDown": "Бэкенд недоступен",
  "common.back": "Назад",

  "mic.title": "Проверка микрофона",
  "mic.intro": "Скажи пару фраз по-английски. Запись остановится сама после 2–3 секунд тишины (максимум 60 секунд).",
  "mic.start": "Начать запись",
  "mic.stop": "Закончил",
  "mic.recording": "Идёт запись… {sec} с",
  "mic.uploading": "Загружаем запись…",
  "mic.uploaded": "Файл дошёл до сервера",
  "mic.size": "Размер: {kb} КБ",
  "mic.durationServer": "Длина по данным сервера: {sec} с",
  "mic.durationClient": "Длина по данным браузера: {sec} с",
  "mic.format": "Формат: {type}",
  "mic.stoppedBy": "Остановка: {reason}",
  "mic.reason.silence": "тишина",
  "mic.reason.max": "лимит времени",
  "mic.reason.manual": "кнопка",
  "mic.reason.no_speech": "речь не услышана",
  "mic.playback": "Прослушать",
  "mic.again": "Записать ещё раз",
  "mic.noApi": "В этом окне браузера запись с микрофона недоступна.",
  "mic.denied": "Доступ к микрофону запрещён. Разреши его в настройках браузера или Telegram и попробуй снова.",
  "mic.error": "Не удалось включить микрофон.",
  "mic.openExternal": "Открыть во внешнем браузере",
  "mic.uploadFailed": "Не удалось загрузить запись на сервер.",
} as const;

export type MessageKey = keyof typeof ru;
