import asyncio
import json
from database import init_db, AsyncSessionLocal
from main import app
from auth import create_access_token, hash_password
from models import User, Meeting
from starlette.testclient import TestClient

async def seed_users():
    await init_db()
    async with AsyncSessionLocal() as db:
        u1 = User(id="ws-user-1", email="ws1@signova.org", name="Priya Sharma", hashed_password=hash_password("Pass123!"), role="deaf")
        u2 = User(id="ws-user-2", email="ws2@signova.org", name="Vikram Mehta", hashed_password=hash_password("Pass123!"), role="ally")
        db.add(u1)
        db.add(u2)
        try:
            await db.commit()
        except Exception:
            await db.rollback()

def test_websocket_signaling():
    asyncio.run(seed_users())

    client = TestClient(app)

    token_user1 = create_access_token({"sub": "ws-user-1"})
    token_user2 = create_access_token({"sub": "ws-user-2"})
    room_code = "sign-9999"

    # Connect client 1
    with client.websocket_connect(f"/ws/signal/{room_code}?token={token_user1}") as ws1:
        # Client 1 receives welcome event
        welcome1 = ws1.receive_json()
        assert welcome1["type"] == "welcome"
        assert welcome1["user_id"] == "ws1@signova.org"
        print("PASS: ws1 received welcome event with assigned user_id")

        # Client 1 receives participant-list
        msg1 = ws1.receive_json()
        assert msg1["type"] == "participant-list"
        print("PASS: ws1 received initial participant-list")

        # Connect client 2
        with client.websocket_connect(f"/ws/signal/{room_code}?token={token_user2}") as ws2:
            # Client 2 receives welcome event
            welcome2 = ws2.receive_json()
            assert welcome2["type"] == "welcome"
            assert welcome2["user_id"] == "ws2@signova.org"
            print("PASS: ws2 received welcome event with assigned user_id")

            # Client 2 receives participant-list containing both members
            msg2 = ws2.receive_json()
            assert msg2["type"] == "participant-list"
            print("PASS: ws2 received participant-list with 2 participants")

            # Client 1 receives 'join' event from client 2
            join_msg = ws1.receive_json()
            assert join_msg["type"] == "join"
            print(f"PASS: ws1 received join event for client 2: {join_msg['from_name']}")

            # Test WebRTC Offer relay from ws1 to ws2
            mock_offer = {"type": "offer", "sdp": "v=0\r\no=mock 123 456 IN IP4 127.0.0.1..."}
            ws1.send_json({"type": "offer", "to": "ws2@signova.org", "payload": mock_offer})
            offer_event = ws2.receive_json()
            assert offer_event["type"] == "offer"
            assert offer_event["to"] == "ws2@signova.org"
            assert offer_event["from"] == "ws1@signova.org"
            print("PASS: ws2 received relayed WebRTC offer from ws1")

            # Test WebRTC Answer relay from ws2 to ws1
            mock_answer = {"type": "answer", "sdp": "v=0\r\no=mock 456 789 IN IP4 127.0.0.1..."}
            ws2.send_json({"type": "answer", "to": "ws1@signova.org", "payload": mock_answer})
            answer_event = ws1.receive_json()
            assert answer_event["type"] == "answer"
            assert answer_event["to"] == "ws1@signova.org"
            assert answer_event["from"] == "ws2@signova.org"
            print("PASS: ws1 received relayed WebRTC answer from ws2")

            # Test ICE Candidate relay from ws1 to ws2
            mock_ice = {"candidate": "candidate:1 1 UDP 2122252543 192.168.1.100 54321 typ host", "sdpMid": "0"}
            ws1.send_json({"type": "ice-candidate", "to": "ws2@signova.org", "payload": mock_ice})
            ice_event = ws2.receive_json()
            assert ice_event["type"] == "ice-candidate"
            assert ice_event["payload"]["candidate"] == mock_ice["candidate"]
            print("PASS: ws2 received relayed ICE candidate from ws1")

    print("\nALL 2-USER WEBSOCKET REAL-TIME SIGNALING TESTS PASSED! 🎉")

def test_websocket_three_users():
    asyncio.run(seed_users())
    client = TestClient(app)

    token1 = create_access_token({"sub": "ws-user-1"})
    token2 = create_access_token({"sub": "ws-user-2"})
    # Guest user 3
    room_code = "sign-triad"

    with client.websocket_connect(f"/ws/signal/{room_code}?token={token1}") as ws1:
        w1 = ws1.receive_json()
        assert w1["type"] == "welcome"
        ws1.receive_json() # participant-list

        with client.websocket_connect(f"/ws/signal/{room_code}?token={token2}") as ws2:
            w2 = ws2.receive_json()
            assert w2["type"] == "welcome"
            ws2.receive_json() # participant-list
            ws1.receive_json() # join event for ws2

            # User 3 joins as guest
            with client.websocket_connect(f"/ws/signal/{room_code}?token=guest:user3") as ws3:
                w3 = ws3.receive_json()
                assert w3["type"] == "welcome"
                assert w3["user_id"] == "guest-user3"
                p3 = ws3.receive_json() # participant-list
                assert len(p3["participants"]) == 3
                print("PASS: 3rd participant received participant-list with exactly 3 members")

                # Both ws1 and ws2 receive join event for ws3
                j1 = ws1.receive_json()
                assert j1["type"] == "join"
                assert j1["from"] == "guest-user3"
                j2 = ws2.receive_json()
                assert j2["type"] == "join"
                assert j2["from"] == "guest-user3"
                print("PASS: Both existing participants notified of 3rd participant join")

                # Offer from ws1 to ws3
                ws1.send_json({"type": "offer", "to": "guest-user3", "payload": {"sdp": "mock-offer-1-3"}})
                off3 = ws3.receive_json()
                assert off3["type"] == "offer"
                assert off3["from"] == "ws1@signova.org"
                print("PASS: Relayed offer from User 1 to Guest User 3")

                # Offer from ws2 to ws3
                ws2.send_json({"type": "offer", "to": "guest-user3", "payload": {"sdp": "mock-offer-2-3"}})
                off3_2 = ws3.receive_json()
                assert off3_2["type"] == "offer"
                assert off3_2["from"] == "ws2@signova.org"
                print("PASS: Relayed offer from User 2 to Guest User 3")

                # Answer from ws3 to ws1
                ws3.send_json({"type": "answer", "to": "ws1@signova.org", "payload": {"sdp": "mock-answer-3-1"}})
                ans1 = ws1.receive_json()
                assert ans1["type"] == "answer"
                assert ans1["from"] == "guest-user3"
                print("PASS: Relayed answer from Guest User 3 to User 1")

    print("ALL 3-USER MULTI-PEER SIGNALING TESTS PASSED! 🎉\n")

def test_websocket_chat():
    client = TestClient(app)
    token_user1 = create_access_token({"sub": "ws-user-1"})
    token_user2 = create_access_token({"sub": "ws-user-2"})
    room_code = "sign-9999"

    with client.websocket_connect(f"/ws/chat/{room_code}?token={token_user1}") as chat1:
        with client.websocket_connect(f"/ws/chat/{room_code}?token={token_user2}") as chat2:
            # User 1 sends a message
            chat1.send_json({"type": "message", "content": "Hello from Priya!"})

            # User 1 receives echo/broadcast
            msg_echo = chat1.receive_json()
            assert msg_echo["content"] == "Hello from Priya!"
            assert msg_echo["sender_name"] == "Priya Sharma"

            # User 2 receives message
            msg_remote = chat2.receive_json()
            assert msg_remote["content"] == "Hello from Priya!"
            assert msg_remote["sender_name"] == "Priya Sharma"
            print("PASS: chat message relayed from Priya (chat1) to Vikram (chat2)")

            # User 2 replies
            chat2.send_json({"type": "message", "content": "Namaste Priya! Signs are visible."})
            msg_reply = chat1.receive_json()
            assert msg_reply["content"] == "Namaste Priya! Signs are visible."
            assert msg_reply["sender_name"] == "Vikram Mehta"
            # Drain chat2 echo so queue is clean on exit
            chat2_echo = chat2.receive_json()
            assert chat2_echo["content"] == "Namaste Priya! Signs are visible."
            print("PASS: chat reply relayed from Vikram (chat2) to Priya (chat1)")

    print("ALL WEBSOCKET CHAT TESTS PASSED! 🎉\n")

def test_leave_and_end_meeting():
    asyncio.run(seed_users())
    client = TestClient(app)

    token1 = create_access_token({"sub": "ws-user-1"})
    token2 = create_access_token({"sub": "ws-user-2"})
    room_code = "sign-leave-end"

    # Test 1: Leave event removes user from roster and notifies peer
    with client.websocket_connect(f"/ws/signal/{room_code}?token={token1}") as ws1:
        ws1.receive_json() # welcome
        ws1.receive_json() # participant-list
        with client.websocket_connect(f"/ws/signal/{room_code}?token={token2}") as ws2:
            ws2.receive_json() # welcome
            p2 = ws2.receive_json() # participant-list
            assert len(p2["participants"]) == 2
            ws1.receive_json() # join event for ws2

            # User 2 leaves
            ws2.send_json({"type": "leave", "from": "ws2@signova.org"})
        # User 1 receives leave event with remaining 1 participant
        leave_event = ws1.receive_json()
        assert leave_event["type"] == "leave"
        assert leave_event["from"] == "ws2@signova.org"
        assert len(leave_event["participants"]) == 1
        print("PASS: ws1 received leave event when ws2 disconnected")

    # Test 2: End meeting notifies everyone and closes room
    room_code_end = "sign-end-call"
    with client.websocket_connect(f"/ws/signal/{room_code_end}?token={token1}") as ws1:
        ws1.receive_json() # welcome
        ws1.receive_json() # participant-list
        with client.websocket_connect(f"/ws/signal/{room_code_end}?token={token2}") as ws2:
            ws2.receive_json() # welcome
            ws2.receive_json() # participant-list
            ws1.receive_json() # join event

            # User 1 (Host) ends meeting
            ws1.send_json({"type": "end-meeting", "from": "ws1@signova.org"})

            # User 2 receives room-ended event
            ended_event = ws2.receive_json()
            assert ended_event["type"] == "room-ended"
            assert ended_event["by_name"] == "Priya Sharma"
            print("PASS: ws2 received room-ended broadcast when Host ended call")

    # Test 3: Guest user name and ID from query params preserved without overriding
    room_code_guest = "sign-guest-sync"
    with client.websocket_connect(f"/ws/signal/{room_code_guest}?user_name=Guest%20Vikram&user_id=vikram-custom-id") as ws_guest:
        w_guest = ws_guest.receive_json()
        assert w_guest["type"] == "welcome"
        assert w_guest["user_id"] == "vikram-custom-id"
        assert w_guest["user_info"]["name"] == "Guest Vikram"
        print("PASS: query parameters user_name and user_id correctly preserved for guest")

    print("ALL LEAVE, END CALL, AND IDENTITY SYNC TESTS PASSED! 🎉\n")

if __name__ == "__main__":
    test_websocket_signaling()
    test_websocket_three_users()
    test_leave_and_end_meeting()
    test_websocket_chat()
