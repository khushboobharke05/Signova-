import asyncio
import pytest
from httpx import AsyncClient, ASGITransport
from database import init_db
from main import app

@pytest.mark.asyncio
async def test_full_api():
    # 1. Initialize DB tables
    await init_db()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Health check
        h = await client.get("/health")
        assert h.status_code == 200, f"Health check failed: {h.text}"
        assert h.json()["status"] == "ok"
        print("PASS: /health")

        # 2. Register user 1
        u1_data = {
            "name": "Priya Sharma",
            "email": "priya.test@signova.org",
            "password": "Password123!",
            "role": "deaf"
        }
        r1 = await client.post("/api/auth/register", json=u1_data)
        assert r1.status_code in (201, 409), f"Register failed: {r1.text}"
        print("PASS: /api/auth/register (user 1)")

        # 3. Login user 1
        l1 = await client.post("/api/auth/login", json={"email": u1_data["email"], "password": u1_data["password"]})
        assert l1.status_code == 200, f"Login failed: {l1.text}"
        token1 = l1.json()["access_token"]
        assert token1
        print("PASS: /api/auth/login (JWT token obtained)")

        # 4. Auth Me
        headers1 = {"Authorization": f"Bearer {token1}"}
        me = await client.get("/api/auth/me", headers=headers1)
        assert me.status_code == 200 and me.json()["email"] == u1_data["email"]
        print(f"PASS: /api/auth/me (authenticated as {me.json()['name']})")

        # 5. Create Meeting
        m_create = await client.post(
            "/api/meetings",
            json={"title": "Dr. Ananya Consultation", "mode": "dual_captions", "language": "en"},
            headers=headers1
        )
        assert m_create.status_code == 201, f"Create meeting failed: {m_create.text}"
        meeting = m_create.json()
        code = meeting["code"]
        assert code.startswith("sign-")
        print(f"PASS: /api/meetings create (code={code}, title='{meeting['title']}')")

        # 6. Register user 2
        u2_data = {
            "name": "Vikram Mehta",
            "email": "vikram.test@signova.org",
            "password": "Password123!",
            "role": "ally"
        }
        r2 = await client.post("/api/auth/register", json=u2_data)
        assert r2.status_code in (201, 409)
        l2 = await client.post("/api/auth/login", json={"email": u2_data["email"], "password": u2_data["password"]})
        assert l2.status_code == 200
        token2 = l2.json()["access_token"]
        headers2 = {"Authorization": f"Bearer {token2}"}
        print("PASS: user 2 registration & login")

        # 7. Join meeting with user 2
        j2 = await client.post(f"/api/meetings/{code}/join", headers=headers2)
        assert j2.status_code == 201, f"Join meeting failed: {j2.text}"
        print(f"PASS: /api/meetings/{code}/join (user 2 joined)")

        # 8. List meetings for user 1 & user 2
        list1 = await client.get("/api/meetings", headers=headers1)
        assert list1.status_code == 200 and len(list1.json()) >= 1
        list2 = await client.get("/api/meetings", headers=headers2)
        assert list2.status_code == 200 and len(list2.json()) >= 1
        print(f"PASS: /api/meetings list (both users see meeting)")

        # 9. Post Chat Message from user 1
        c_post = await client.post(
            f"/api/meetings/{code}/messages",
            json={"content": "Namaste! Can you see my signs clearly?"},
            headers=headers1
        )
        assert c_post.status_code == 201, f"Chat message post failed: {c_post.text}"
        print("PASS: /api/meetings/{code}/messages POST")

        # 10. Get Chat Messages as user 2
        c_get = await client.get(f"/api/meetings/{code}/messages", headers=headers2)
        assert c_get.status_code == 200 and len(c_get.json()) >= 1
        print(f"PASS: /api/meetings/{code}/messages GET (user 2 received message: '{c_get.json()[0]['content']}')")

        # 11. Post Transcript Entry
        t_post = await client.post(
            f"/api/meetings/{code}/transcripts",
            json={
                "speaker_name": "Priya Sharma",
                "role": "isl",
                "text": "Good morning doctor",
                "translation": "सुप्रभात डॉक्टर",
                "isl_gloss": "[GOOD] [MORNING] [DOCTOR]",
                "source": "hand-tracking",
                "is_simulated": False,
                "language": "en"
            },
            headers=headers1
        )
        assert t_post.status_code == 201, f"Transcript post failed: {t_post.text}"
        print("PASS: /api/meetings/{code}/transcripts POST")

        # 12. Get Transcripts
        t_get = await client.get(f"/api/meetings/{code}/transcripts", headers=headers2)
        assert t_get.status_code == 200 and len(t_get.json()) >= 1
        assert t_get.json()[0]["isl_gloss"] == "[GOOD] [MORNING] [DOCTOR]"
        print(f"PASS: /api/meetings/{code}/transcripts GET (verified stored transcript entry)")

        print("\nALL 12 BACKEND TESTS PASSED IN-MEMORY WITH ASGITransport! 🎉")

if __name__ == "__main__":
    asyncio.run(test_full_api())
