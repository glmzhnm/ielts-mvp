# Тесты Reading и Listening

Один файл = один полный тест из 40 вопросов: `reading/<code>.json`, `listening/<code>.json`.
Порядок в списке — по имени файла. Тест открыт всем при `"free": true`, иначе только тем, кто покупал моки.
Весь контент — свой. Тексты из книг Cambridge и других пособий брать нельзя.

После правки запусти `cd backend && uv run pytest tests/test_practice.py`. Тест проверяет весь контент:
нумерацию 1–40, ключи, лимит слов и то, что каждая цитата `evidence` дословно есть в тексте или записи.

## Структура
- `variant` (только Reading): `academic` (по умолчанию) или `general` — General Training, у него своя таблица перевода
  в балл (на тот же балл нужно больше верных ответов). Файлы General Training называются `general-N.json`.
- `parts[]`: Reading — `passage {title, intro?, paragraphs[{label, heading?, text}]}` или `passages [...]`, если текстов
  в секции несколько (секции 1–2 General Training: объявления, правила, памятки). `heading` — подзаголовок абзаца
  (название курса, раздел памятки); цитаты `evidence` ищутся только в `text`. Listening — `context` и `script[{v, t}]`
  (`v` — говорящий из `voices`: голос Azure, голос OpenAI на случай сбоя, имя для расшифровки).
- `parts[].groups[]`: `type`, `instructions`, `questions[]`. У вопроса есть `n` (номер), `answer`, `explanation`
  (почему ответ такой) и `evidence` (дословная цитата-доказательство).

| type | answer | особенности |
|---|---|---|
| `tfng` / `ynng` | `TRUE`/`FALSE`/`NOT GIVEN`, `YES`/`NO`/`NOT GIVEN` | |
| `mcq` | буква | `options` у каждого вопроса |
| `mcq_multi` | список букв | вместо `n` — `ns: [24, 25]`, каждая верная буква — 1 балл |
| `matching` | ключ варианта | `options` на всю группу (заголовки i–ix, окончания A–G, места на карте) |
| `gap` | список допустимых вариантов | `lines` с пропусками `{n}`, строка `## …` — подзаголовок; `max_words`; `allow_number` |

В вариантах `gap` необязательные слова пишутся в скобках: `"(rooftop) hives"` засчитывает и «hives», и «rooftop hives».
Регистр, пробелы и знаки препинания при проверке не важны.
