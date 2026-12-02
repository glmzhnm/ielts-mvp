"""Тексты бота на трёх языках (ru/kk/en) — как на фронте. Язык: выбранный в приложении (users.locale),
иначе язык Telegram, иначе русский."""

LOCALES = ("ru", "kk", "en")

TEXTS: dict[str, dict[str, str]] = {
    "ru": {
        "START": (
            "Привет! Это пробный экзамен IELTS Speaking с ИИ-экзаменатором.\n\n"
            "• Полный мок: Part 1, 2 и 3, 11–14 минут, вопросы голосом\n"
            "• Через минуту после экзамена — балл по 4 критериям и разбор ошибок\n"
            "• Первый мок — $1.99\n\n"
            "Нажми кнопку ниже, чтобы начать. Понадобится микрофон и тихое место."
        ),
        "OPEN_APP": "Открыть пробный экзамен",
        "HELP": (
            "/start — открыть приложение\n"
            "/result — мой последний результат\n\n"
            "Если в Telegram не работает микрофон, в приложении будет кнопка «Открыть во внешнем браузере»."
        ),
        "NO_RESULT": "Пока нет оценённых экзаменов. Пройди мок — результат придёт сюда.",
        "RESULT": (
            "Твой последний результат: {overall}\n\n"
            "Fluency and Coherence: {fluency}\n"
            "Lexical Resource: {lexical}\n"
            "Grammatical Range and Accuracy: {grammar}\n"
            "Pronunciation: {pronunciation}\n\n"
            "Осталось моков: {mocks_left}"
        ),
        "OPEN_REPORT": "Открыть отчёт",
        "SHARE": "Поделиться результатом",
        "BACKEND_DOWN": "Сервис временно недоступен, попробуй позже.",
    },
    "kk": {
        "START": (
            "Сәлем! Бұл ЖИ-емтихан алушымен IELTS Speaking сынақ емтиханы.\n\n"
            "• Толық мок: Part 1, 2 және 3, 11–14 минут, сұрақтар дауыспен\n"
            "• Емтиханнан кейін бір минутта — 4 критерий бойынша балл және қателер талдауы\n"
            "• Алғашқы мок — $1.99\n\n"
            "Бастау үшін төмендегі батырманы бас. Микрофон мен тыныш жер керек болады."
        ),
        "OPEN_APP": "Сынақ емтиханын ашу",
        "HELP": (
            "/start — қосымшаны ашу\n"
            "/result — менің соңғы нәтижем\n\n"
            "Егер Telegram-да микрофон жұмыс істемесе, қосымшада «Сыртқы браузерде ашу» батырмасы болады."
        ),
        "NO_RESULT": "Әзірге бағаланған емтихан жоқ. Мок тапсыр — нәтиже осында келеді.",
        "RESULT": (
            "Соңғы нәтижең: {overall}\n\n"
            "Fluency and Coherence: {fluency}\n"
            "Lexical Resource: {lexical}\n"
            "Grammatical Range and Accuracy: {grammar}\n"
            "Pronunciation: {pronunciation}\n\n"
            "Қалған моктар: {mocks_left}"
        ),
        "OPEN_REPORT": "Есепті ашу",
        "SHARE": "Нәтижемен бөлісу",
        "BACKEND_DOWN": "Сервис уақытша қолжетімсіз, кейінірек қайталап көр.",
    },
    "en": {
        "START": (
            "Hi! This is an IELTS Speaking mock exam with an AI examiner.\n\n"
            "• Full mock: Part 1, 2 and 3, 11–14 minutes, questions asked out loud\n"
            "• A minute after the exam — your band on 4 criteria and a breakdown of mistakes\n"
            "• First mock — $1.99\n\n"
            "Tap the button below to start. You'll need a microphone and a quiet place."
        ),
        "OPEN_APP": "Open the mock exam",
        "HELP": (
            "/start — open the app\n"
            "/result — my latest result\n\n"
            "If the microphone doesn't work in Telegram, the app will show "
            "an “Open in an external browser” button."
        ),
        "NO_RESULT": "No scored exams yet. Take a mock — your result will arrive here.",
        "RESULT": (
            "Your latest result: {overall}\n\n"
            "Fluency and Coherence: {fluency}\n"
            "Lexical Resource: {lexical}\n"
            "Grammatical Range and Accuracy: {grammar}\n"
            "Pronunciation: {pronunciation}\n\n"
            "Mocks left: {mocks_left}"
        ),
        "OPEN_REPORT": "Open report",
        "SHARE": "Share result",
        "BACKEND_DOWN": "The service is temporarily unavailable, please try later.",
    },
}


def normalize(code: str | None) -> str | None:
    c = (code or "").strip().lower()[:2]
    if c == "kz":
        c = "kk"
    return c if c in LOCALES else None


def get(locale: str | None, key: str) -> str:
    return TEXTS.get(locale or "ru", TEXTS["ru"])[key]
