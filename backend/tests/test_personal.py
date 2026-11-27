from conftest import register


def test_personal_tasks_crud_and_isolation(client):
    a, b = register(client, "alexis"), register(client, "remi")
    r = client.post("/api/personal-tasks", headers=a["h"], json={
        "title": "TD probas", "subject": "Probabilités", "due": "2026-12-01T23:59:00", "est_minutes": 90, "priority": "high"})
    assert r.status_code == 201, r.text
    tid = r.json()["id"]
    assert client.get("/api/personal-tasks", headers=b["h"]).json() == []  # privé
    assert client.patch(f"/api/personal-tasks/{tid}", headers=b["h"], json={"done": True}).status_code == 404

    t = client.patch(f"/api/personal-tasks/{tid}", headers=a["h"], json={"done": True}).json()
    assert t["done"] and t["done_at"]
    t = client.patch(f"/api/personal-tasks/{tid}", headers=a["h"], json={"done": False}).json()
    assert not t["done"] and t["done_at"] is None

    t = client.post(f"/api/personal-tasks/{tid}/focus", headers=a["h"], json={"minutes": 25}).json()
    assert t["focus_minutes"] == 25
    assert client.post("/api/personal-tasks", headers=a["h"], json={
        "title": "x", "due": "2026-12-01T10:00:00", "priority": "urgent"}).status_code == 422
    assert client.delete(f"/api/personal-tasks/{tid}", headers=a["h"]).status_code == 204
    assert client.get("/api/personal-tasks", headers=a["h"]).json() == []
