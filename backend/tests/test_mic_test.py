from app.services import storage


def test_upload_stores_file(client, monkeypatch):
    saved = {}
    monkeypatch.setattr(storage, "put_bytes", lambda key, data, ct: saved.update(key=key, size=len(data)))
    r = client.post(
        "/api/mic-test/upload",
        files={"file": ("a.webm", b"x" * 100, "audio/webm;codecs=opus")},
        data={"client_duration": "3.5"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["size_bytes"] == 100
    assert body["client_duration_sec"] == 3.5
    assert saved["key"].startswith("mic-test/") and saved["key"].endswith(".webm")


def test_upload_rejects_empty(client):
    r = client.post("/api/mic-test/upload", files={"file": ("a.webm", b"", "audio/webm")})
    assert r.status_code == 400
