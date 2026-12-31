"""Step 50: the printable report and the spreadsheet download."""

import io
import zipfile

from tests.test_journeys import h, make_journey, other_member


def _setup(client, auth):
    journey = make_journey(client, auth)
    details = client.get(f"/api/journeys/{journey['id']}", headers=h(auth)).json()
    first = details["stops"][0]
    assert client.put(f"/api/milestones/{first['id']}/status", json={"completed": True}, headers=h(auth)).status_code == 200
    habit = client.post("/api/habits", json={"title": "Read my Bible for 30 minutes", "reminder": "05:00"}, headers=h(auth)).json()
    assert client.post(f"/api/habits/{habit['id']}/log", json={}, headers=h(auth)).status_code in (200, 201)
    client.post("/api/tasks", json={"title": "Buy a domain & <host>"}, headers=h(auth))
    return journey, habit


def test_report_shows_progress(client, db, verified_user):
    _setup(client, verified_user)
    response = client.get("/api/settings/report", headers=h(verified_user))
    assert response.status_code == 200, response.text
    report = response.json()
    assert report["totals"]["journeys"] == 1 and report["totals"]["milestones"] == 3 and report["totals"]["milestones_reached"] == 1
    assert report["totals"]["tasks_open"] == 1
    [journey] = report["journeys"]
    assert journey["stops_reached"] == 1 and journey["stops_total"] == 3 and journey["next_stop"] == "Build 3 small apps"
    assert [g["title"] for g in journey["goals"]] == ["Learn the basics", "Ship my portfolio site"]
    assert journey["goals"][0]["milestones"][0]["completed_on"]
    [habit] = report["habits"]
    assert habit["title"] == "Read my Bible for 30 minutes" and habit["reminder"] == "05:00" and habit["schedule"] == "Daily"
    assert habit["all_time"] == 1 and habit["this_month"] == 1 and report["totals"]["check_ins"] == 1


def test_spreadsheet_has_a_sheet_for_each(client, db, verified_user):
    _setup(client, verified_user)
    response = client.get("/api/settings/export.xlsx", headers=h(verified_user))
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    assert "attachment" in response.headers["content-disposition"]
    book = zipfile.ZipFile(io.BytesIO(response.content))
    workbook = book.read("xl/workbook.xml").decode()
    for name in ["Journeys", "Goals", "Milestones", "Habits", "Check-ins", "Tasks"]:
        assert f'name="{name}"' in workbook
    milestones = book.read("xl/worksheets/sheet3.xml").decode()
    assert "Finish the React course" in milestones and "Publish my site" in milestones
    tasks = book.read("xl/worksheets/sheet6.xml").decode()
    assert "Buy a domain &amp; &lt;host&gt;" in tasks  # Escaped, so the file still opens.


def test_only_your_own(client, db, verified_user, outbox):
    _setup(client, verified_user)
    other = other_member(client, outbox)
    report = client.get("/api/settings/report", headers=h(other)).json()
    assert report["journeys"] == [] and report["habits"] == [] and report["totals"]["check_ins"] == 0
    assert client.get("/api/settings/report").status_code == 401
