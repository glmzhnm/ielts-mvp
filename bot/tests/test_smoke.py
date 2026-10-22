from ielts_bot import main, texts


def test_app_button_https_is_webapp(monkeypatch):
    monkeypatch.setattr(main, "WEBAPP_URL", "https://example.com")
    b = main.app_button("x", "/report/1")
    assert b.web_app.url == "https://example.com/report/1" and b.url is None


def test_app_button_http_is_link(monkeypatch):
    monkeypatch.setattr(main, "WEBAPP_URL", "http://localhost:3000")
    b = main.app_button("x")
    assert b.url == "http://localhost:3000/dashboard" and b.web_app is None


def test_result_text_formats():
    for loc in texts.LOCALES:
        scores = {"overall": 6.5, "fluency": 6, "lexical": 6.5, "grammar": 6, "pronunciation": 7}
        s = texts.get(loc, "RESULT").format(**scores, mocks_left=0)
        assert "6.5" in s and "Pronunciation: 7" in s


def test_all_locales_have_same_keys():
    for loc in texts.LOCALES:
        assert texts.TEXTS[loc].keys() == texts.TEXTS["ru"].keys()


def test_locale_normalize_and_fallback():
    assert texts.normalize("kk-KZ") == "kk" and texts.normalize("en") == "en"
    assert texts.normalize("de") is None
    assert texts.get("de", "SHARE") == texts.get("ru", "SHARE")
