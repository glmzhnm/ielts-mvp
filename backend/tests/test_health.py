def test_health_ok(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["db"] == "ok"


def test_prod_config_check(monkeypatch):
    import pytest

    from app import main

    monkeypatch.setattr(main.settings, "app_env", "prod")
    monkeypatch.setattr(main.settings, "secret_key", "short")
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        main.check_prod_config()
    monkeypatch.setattr(main.settings, "secret_key", "x" * 40)
    monkeypatch.setattr(main.settings, "admin_password", "a-very-long-admin-pass")
    monkeypatch.setattr(main.settings, "app_base_url", "https://ielts.example.kz")
    main.check_prod_config()
