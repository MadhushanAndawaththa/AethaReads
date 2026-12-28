#!/usr/bin/env python3
"""End-to-end check of the API against the development stack (docker compose up).

Uses only the standard library. It creates accounts and novels, so run it against
a development database, never against the live site.

    python scripts/api_smoke_test.py [http://127.0.0.1:8080]
"""
import base64
import hashlib
import http.cookiejar
import json
import re
import secrets
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
import zlib
from datetime import datetime, timedelta, timezone
from pathlib import Path

# Not "localhost": Windows tries IPv6 first, which adds two seconds to every call.
BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8080"
ROOT = Path(__file__).resolve().parent.parent
DEMO_PASSWORD = "aetha-demo-password"
RUN = secrets.token_hex(4)
failures = 0


def check(name, ok, detail=""):
    global failures
    failures += not ok
    print(("ok    " if ok else "FAIL  ") + name + ("" if ok else f"  -> {detail}"))


class Client:
    def __init__(self, agent):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.csrf = ""
        self.agent = agent

    def call(self, method, path, body=None, raw=None, headers=None, csrf=True):
        head = {"User-Agent": self.agent, **(headers or {})}
        data = raw
        if body is not None:
            data = json.dumps(body).encode()
            head["Content-Type"] = "application/json"
        if csrf and self.csrf:
            head["X-CSRF-Token"] = self.csrf
        req = urllib.request.Request(BASE + path, data=data, method=method, headers=head)
        try:
            with self.opener.open(req, timeout=20) as res:
                status, text = res.status, res.read()
        except urllib.error.HTTPError as err:
            status, text = err.code, err.read()
        try:
            return status, json.loads(text or b"null")
        except ValueError:
            return status, text

    def register(self, name):
        s, r = self.call("POST", "/api/auth/register", {
            "email": f"{name}_{RUN}@example.test", "name": f"{name}_{RUN}", "password": "correct horse 1"})
        self.csrf = r.get("csrf_token", "")
        return s, r

    def login(self, email, password):
        s, r = self.call("POST", "/api/auth/login", {"email": email, "password": password})
        self.csrf = r.get("csrf_token", "")
        return s, r


def png(width, height):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    rows = (b"\0" + b"\xb3\x37\x2b" * width) * height
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


def upload(client, data, path="/api/author/covers", field="cover"):
    boundary = secrets.token_hex(8)
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="x.png"\r\n'
            "Content-Type: image/png\r\n\r\n").encode() + data + f"\r\n--{boundary}--\r\n".encode()
    return client.call("POST", path, raw=body, headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})


def notices(client, kind):
    return [n for n in client.call("GET", "/api/user/notifications")[1]["data"] if n["type"] == kind]


anon, writer, reader, other, admin = (Client(n) for n in ("anon", "writer", "reader", "other", "admin"))

# --- staying up -----------------------------------------------------------
# Docker asks for the health check every few seconds, for months. A check that keeps
# its database connection stops the whole site after 50 of them.
health = {anon.call("GET", "/api/health")[0] for _ in range(60)}
check("health checks do not use the site up", health == {200} and anon.call("GET", "/api/updates")[0] == 200, health)

# --- accounts -------------------------------------------------------------
s, r = writer.register("writer")
check("register", s == 200 and writer.csrf, (s, r))
check("sign-ups are usable without a mail server", r["user"]["email_verified"], r)
reader.register("reader")
other.register("other")
s, r = Client("x").call("POST", "/api/auth/register", {"email": f"none_{RUN}@example.test", "name": " \u200b.", "password": "long enough"})
check("nobody goes without a name", s == 400, (s, r))
twins = [Client("x").call("POST", "/api/auth/register", {"email": f"twin{n}_{RUN}@example.test", "name": f"නිමල් {RUN}", "password": "correct horse 1"})[1]["user"] for n in (1, 2)]
names = [person["username"] for person in twins]
check("a page gets its address from the name, also from the same one twice",
      names[0] == f"nimal_{RUN}" and re.fullmatch(rf"nimal_{RUN}_\d+", names[1]) and {person["display_name"] for person in twins} == {f"නිමල් {RUN}"}, names)
codes = [Client("x").call("POST", path, body)[1].get("code") for path, body in [
    ("/api/auth/login", {"email": f"writer_{RUN}@example.test", "password": "not this one"}),
    ("/api/auth/register", {"email": f"writer_{RUN}@example.test", "name": "New", "password": "correct horse 1"})]]
check("common mistakes carry a code the site can translate", codes == ["wrong_login", "email_taken"], codes)
session = next(c.value for c in reader.jar if c.name == "refresh_token")
tabs = [Client("tab").call("POST", "/api/auth/refresh", headers={"Cookie": f"refresh_token={session}"})[0] for _ in range(2)]
check("two tabs can renew the session together", tabs == [200, 200], tabs)
s, r = Client("x").call("POST", "/api/auth/login", {"email": "a" * 100_000 + "@b.lk", "password": "x"})
check("a senseless address is not stored", s == 401, (s, r))
s, r = Client("x").call("POST", "/api/auth/login", raw=b"email=a@b.lk&password=x", headers={"Content-Type": "application/x-www-form-urlencoded"})
check("forms on other pages cannot sign anybody in", s == 415, (s, r))
s, _ = admin.login("admin@aetha.local", DEMO_PASSWORD)
check("demo admin signs in", s == 200, s)
s, _ = writer.call("GET", "/api/admin/novels")
check("ordinary user is kept out of admin", s == 403, s)

# Google cannot be asked here, so what it says about a newcomer is put in its place.
def redis(*command):
    return subprocess.run(["docker", "compose", "exec", "-T", "redis", "redis-cli", *command], cwd=ROOT, capture_output=True, text=True).stdout.strip()


token, google = secrets.token_hex(32), Client("google")
ticket = "google:new:" + hashlib.sha256(token.encode()).hexdigest()
redis("SET", ticket, json.dumps({"id": RUN, "email": f"google_{RUN}@example.test", "name": "Real Name"}), "EX", "1800")
known = {"Cookie": f"google_new={token}"}
s, r = google.call("GET", "/api/auth/google/new", headers=known)
check("somebody new from Google is asked for a name", s == 200 and r == {"email": f"google_{RUN}@example.test", "name": "Real Name"}, (s, r))
joined = [google.call("POST", "/api/auth/google/new", {"name": f"Pen {RUN}"}, headers=known) for _ in range(2)]
check("and joins under the chosen one, once", [(s, r["user"]["username"], r["user"]["display_name"], r["user"]["avatar_url"]) for s, r in joined]
      == [(200, f"pen_{RUN}", f"Pen {RUN}", "")] * 2 and joined[0][1]["user"]["id"] == joined[1][1]["user"]["id"], joined)
check("others cannot join in their place", anon.call("POST", "/api/auth/google/new", {"name": "Thief"})[0] == 404)
check("the next person at the same computer cannot use it either", 0 < int(redis("TTL", ticket)) <= 60, redis("TTL", ticket))


def mailed(address):
    """The key in the last link sent to an address. Without a mail server, mails go into the log."""
    for _ in range(25):
        log = subprocess.run(["docker", "compose", "logs", "--no-log-prefix", "--tail", "200", "backend"], cwd=ROOT, capture_output=True, text=True, encoding="utf-8").stdout
        keys = re.findall(rf"To={re.escape(address)} .*?token=([0-9a-f]+)", log, re.S)
        if keys:
            return keys[-1]
        time.sleep(0.2)
    return ""


# People forget that they joined with Google, and ask for a password they never had.
address = f"google_{RUN}@example.test"
answers = [anon.call("POST", "/api/auth/forgot-password", {"email": who}) for who in (address, f"nobody_{RUN}@example.test")]
check("asking for a new password does not tell who has an account", answers[0] == answers[1] and answers[0][0] == 200, answers)
key = mailed(address)
reset = [anon.call("POST", "/api/auth/reset-password", {"token": key, "password": word}) for word in ("short", "a new password", "another password")]
check("the link sets one, also for who joined with Google, and only once", [s for s, _ in reset] == [400, 200, 400] and reset[1][1]["email"] == address and reset[2][1]["code"] == "link_expired", reset)
check("which ends all sessions", google.call("POST", "/api/auth/refresh")[0] == 401)
s, r = google.login(address, "a new password")
check("and lets them in", s == 200 and r["user"]["username"] == f"pen_{RUN}" and r["user"]["has_password"], (s, r))

# --- writing --------------------------------------------------------------
s, r = writer.call("GET", "/api/author/novels")
check("everybody may write", s == 200 and r["data"] == [], (s, r))
genres = anon.call("GET", "/api/genres")[1]["data"]
check("genres exist and are trilingual", len(genres) >= 19 and all(g["name_si"] and g["name_ta"] for g in genres), len(genres))
s, r = upload(writer, png(900, 900))
cover = r.get("cover_url", "") if isinstance(r, dict) else ""
check("cover upload", s == 201 and re.match(r"/uploads/covers/[\w-]+\.jpg$", cover), (s, r))
s, r = anon.call("GET", cover)
check("cover is served as a JPEG", s == 200 and r[:3] == b"\xff\xd8\xff", s)
s, r = upload(writer, b"<svg onload=alert(1)>")
check("non-image upload rejected", s == 400, (s, r))

novel_body = {"title": f"සඳ එළිය {RUN}", "description": "A test", "cover_url": cover, "status": "ongoing", "language": "si",
              "novel_type": "web_novel", "genre_ids": [genres[0]["id"]], "tags": [f"tag{RUN}", "ගම"]}
s, r = writer.call("POST", "/api/author/novels", novel_body, csrf=False)
check("write without CSRF token rejected", s == 403, (s, r))
s, novel = writer.call("POST", "/api/author/novels", novel_body)
check("create Sinhala novel", s == 201 and novel["language"] == "si" and novel["author"], (s, novel))
nid, slug = novel["id"], novel["slug"]
s, r = writer.call("POST", "/api/author/novels", {**novel_body, "genre_ids": [genres[0]["id"]] * 21})
check("endless lists are refused", s == 400, (s, r))
check("slug is URL-safe", re.fullmatch(r"[a-z0-9-]+", slug), slug)
s, r = other.call("PUT", f"/api/author/novels/{nid}", {"title": "hijack", "genre_ids": []})
check("another author cannot edit it", s in (400, 403, 404) and "hijack" not in str(r), (s, r))

text = "පළමු පේළිය.\nදෙවන පේළිය **තද**.\n\nI <3 you, a < b.\n\n[x](javascript:alert(1))"
s, r = writer.call("POST", "/api/author/preview", {"content_md": "**x**"})
check("preview", s == 200 and "<strong>x</strong>" in r["content"], (s, r))
s, ch1 = writer.call("POST", f"/api/author/novels/{nid}/chapters", {"title": "One", "content_md": text, "status": "draft"})
check("create draft", s == 201, (s, ch1))
s, _ = anon.call("GET", f"/api/novels/{slug}/chapters/1")
check("draft is not public", s == 404, s)
reader.call("POST", f"/api/novels/{slug}/follow")
s, r = other.call("POST", f"/api/users/writer_{RUN}/follow")
check("follow a writer", s == 200 and r["following"], (s, r))
check("cannot follow yourself", writer.call("POST", f"/api/users/writer_{RUN}/follow")[0] == 400)
s, r = writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"status": "published", "content_md": "Long enough text <script>alert(1)</script>"})
check("HTML in a chapter is refused", s == 400, (s, r))
s, r = writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"status": "published"})
check("publish", s == 200, (s, r))
s, r = anon.call("GET", f"/api/novels/{slug}/chapters/1")
html = r["chapter"]["content"] if s == 200 else ""
check("Markdown is rendered", "<strong>" in html and "<br" in html, html)
check("scripts are stripped", "<script" not in html and 'href="javascript' not in html, html)
check("Markdown source is not published", not r["chapter"].get("content_md"), r)
s, r = reader.call("GET", "/api/user/notifications")
check("follower is notified once", sum(slug in n["link"] for n in r["data"]) == 1, r)
writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"content_md": "අලුත් පෙළ " * 60})
check("the writer's followers hear about the new story", [slug in n["link"] for n in notices(other, "new_story")] == [True], notices(other, "new_story"))
s, r = anon.call("GET", f"/api/novels/{slug}/chapters/1")
check("an edit is visible immediately", "අලුත් පෙළ" in r["chapter"]["content"], r)
s, r = reader.call("GET", "/api/user/notifications")
check("an edit does not notify again", sum(slug in n["link"] for n in r["data"]) == 1, r)

# The same chapter is open on the phone and on the computer.
edit = f"/api/author/chapters/{ch1['id']}"
opened = writer.call("GET", edit)[1]["updated_at"]
s, r = writer.call("PUT", edit, {"base": opened, "content_md": "අලුත් පෙළ. " * 60, "status": "published"})
check("save the version that was opened", s == 200, (s, r))
s, r = writer.call("PUT", edit, {"base": opened, "content_md": "An old copy from the phone.", "status": "draft"})
check("an old copy is refused", s == 409, (s, r))
s, r = anon.call("GET", f"/api/novels/{slug}/chapters/1")
check("newer text stays, and stays public", s == 200 and "අලුත් පෙළ." in r["chapter"]["content"], (s, r))
first_date = r["chapter"]["published_at"]
writer.call("PUT", edit, {"status": "draft"})
s, r = writer.call("PUT", edit, {"status": "published", "content_md": "අලුත් පෙළ " * 60})
check("publishing again does not make a chapter new", datetime.fromisoformat(r["published_at"]) - datetime.fromisoformat(first_date) < timedelta(seconds=1), (first_date, r["published_at"]))

soon = (datetime.now(timezone.utc) + timedelta(hours=5)).isoformat()
chapters = f"/api/author/novels/{nid}/chapters"
second = {"id": str(uuid.uuid4()), "title": "Two", "content_md": "This part comes out later today.", "status": "scheduled", "publish_at": soon}
s, ch2 = writer.call("POST", chapters, second)
check("schedule a chapter", s == 201 and ch2["status"] == "scheduled", (s, ch2))
s, r = writer.call("POST", chapters, {**second, "title": "Two!"})
check("a chapter that is sent again is not added again", s == 201 and (r["id"], r["chapter_number"], r["title"]) == (ch2["id"], 2, "Two!")
      and len(writer.call("GET", chapters)[1]["data"]) == 2, (s, r))
check("and does not replace later changes", writer.call("POST", chapters, second)[0] == 409)
s, theirs = other.call("POST", "/api/author/novels", {**novel_body, "title": f"Other {RUN}", "cover_url": "", "tags": []})
s, r = other.call("POST", f"/api/author/novels/{theirs['id']}/chapters", second)
check("an id gives no access to the chapter of somebody else", s == 400 and writer.call("GET", f"/api/author/chapters/{ch2['id']}")[1]["title"] == "Two!", (s, r))
s, _ = anon.call("GET", f"/api/novels/{slug}/chapters/2")
check("scheduled chapter is not public", s == 404, s)

# --- discovery ------------------------------------------------------------
def slugs(path):
    status, result = anon.call("GET", path)
    return [n["slug"] for n in result["data"]] if status == 200 else [f"status {status}"]

check("updates list", slug in slugs("/api/updates?language=si"), slugs("/api/updates?language=si"))
check("filter by tag", slugs(f"/api/novels?tag=tag{RUN}") == [slug], slugs(f"/api/novels?tag=tag{RUN}"))
check("filter by language", slug not in slugs("/api/novels?language=ta&per_page=50"))
for sort in ("updated", "newest", "popular", "rating", "title", "chapters"):
    s, r = anon.call("GET", f"/api/novels?sort={sort}&length=short&type=short_story")
    check(f"sort by {sort}", s == 200, (s, r))
check("search finds Sinhala text", slug in slugs("/api/search?q=" + urllib.request.quote(f"සඳ එළිය {RUN}")))
check("search understands Sinhala typed in English letters", slug in slugs("/api/search?q=sanda%20eliya"), slugs("/api/search?q=sanda%20eliya"))
for word in ("me", "zz", "රෑ", "?!", "100%_"):
    s, r = anon.call("GET", "/api/search?q=" + urllib.request.quote(word))
    check(f"search copes with {word!a}", s == 200, (s, r))
check("a new story is in New & rising", slug in slugs("/api/rankings?period=rising&language=si&limit=100"))
s, r = anon.call("GET", f"/api/novels/{slug}/similar")
check("what to read next", 0 < len(r["data"]) <= 4 and slug not in [n["slug"] for n in r["data"]] and r["data"][0]["language"] == "si", r)
for _ in range(3):
    reader.call("POST", f"/api/novels/{slug}/chapters/1/view")
s, r = anon.call("GET", "/api/rankings?period=daily&language=si&limit=100")
views = [n["period_views"] for n in r["data"] if n["slug"] == slug]
check("repeat views by one reader count once", views == [1], views)
for i in range(25):
    Client("the same phone").call("POST", f"/api/novels/{slug}/chapters/1/view")
s, r = anon.call("GET", f"/api/novels/{slug}")
check("guests who share an address all count, up to a limit", r["novel"]["views"] == 1 + 20, r["novel"]["views"])
for period in ("weekly", "monthly", "all"):
    check(f"{period} ranking", slug in slugs(f"/api/rankings?period={period}&limit=100"))

# --- community ------------------------------------------------------------
s, c1 = reader.call("POST", f"/api/chapters/{ch1['id']}/comments", {"body": "ලස්සනයි!"})
check("comment", s == 201, (s, c1))
s, thanks = writer.call("POST", f"/api/chapters/{ch1['id']}/comments", {"body": "Thank you", "parent_id": c1.get("id")})
check("reply", s == 201 and thanks.get("depth") == 1, (s, thanks))
s, r = reader.call("GET", "/api/user/notifications")
check("commenter hears about the reply", any("reply" in n["type"] for n in r["data"]), r)
s, r = reader.call("POST", f"/api/chapters/{ch1['id']}/comments", {"body": "x" * 2001})
check("oversized comment rejected", s == 400, s)
s, r = writer.call("DELETE", f"/api/comments/{c1['id']}")
s, r = anon.call("GET", f"/api/chapters/{ch1['id']}/comments")
check("a writer can remove a comment on their story", s == 200 and r["total"] == 1, (s, r))
check("answers keep their place without the removed text", [bool(c.get("removed")) for c in r["data"]] == [True, False] and "ලස්සනයි" not in str(r), r)
check("the writer's comment is marked", r["data"][1]["is_author"], r)
s, c2 = reader.call("POST", f"/api/chapters/{ch1['id']}/comments", {"body": "Second"})
s, r = anon.call("GET", f"/api/novels/{slug}/chapters/1")
check("a chapter says how many comments it has", r["comment_count"] == 2, r["comment_count"])
order = lambda: [c["body"] for c in anon.call("GET", f"/api/chapters/{ch1['id']}/comments")[1]["data"]]
newest = order()
s, answer = writer.call("POST", f"/api/chapters/{ch1['id']}/comments", {"body": "One more thing", "parent_id": thanks["id"]})
check("the conversation somebody has just written in comes first", newest == ["Second", "", "Thank you"] and order() == ["", "Thank you", "One more thing", "Second"], (newest, order()))
writer.call("DELETE", f"/api/comments/{answer.get('id')}")
check("other readers cannot remove comments", other.call("DELETE", f"/api/comments/{c2['id']}")[0] == 403 or
      anon.call("GET", f"/api/chapters/{ch1['id']}/comments")[1]["total"] == 2)

s, _ = writer.call("POST", f"/api/novels/{slug}/reviews", {"rating": 5})
check("authors cannot rate themselves", s == 403, s)
s, _ = reader.call("POST", f"/api/novels/{slug}/reviews", {"rating": 4})
check("rating needs reading first", s == 403, s)
s, r = reader.call("PUT", f"/api/novels/{slug}/progress", {"chapter_number": 1, "scroll_position": 40})
check("save reading progress", s == 200, (s, r))
s, r = reader.call("GET", f"/api/novels/{slug}/reviews/mine")
check("after reading, rating is offered", s == 200 and r == {"review": None, "has_read": True}, (s, r))
s, _ = reader.call("POST", f"/api/novels/{slug}/reviews", {"rating": 6})
check("six stars rejected", s == 400, s)
s, review = reader.call("POST", f"/api/novels/{slug}/reviews", {"rating": 3})
check("rate with one tap", s == 201 and review["overall_rating"] == 3 and review["body"] == "", (s, review))
s, changed = reader.call("POST", f"/api/novels/{slug}/reviews", {"rating": 4, "body": "Loved it"})
novel_now = anon.call("GET", f"/api/novels/{slug}")[1]["novel"]
check("a changed rating replaces the first", s == 201 and changed["id"] == review["id"] and (novel_now["rating"], novel_now["rating_count"]) == (4, 1), (changed, novel_now["rating"]))
check("the writer is told once", len(notices(writer, "review")) == 1, notices(writer, "review"))
s, changed = reader.call("POST", f"/api/novels/{slug}/reviews", {"rating": 5})
check("another star keeps the words written before", s == 201 and (changed["overall_rating"], changed["body"]) == (5, "Loved it"), (s, changed))
s, changed = reader.call("POST", f"/api/novels/{slug}/reviews", {"rating": 5, "body": " "})
check("the words can be taken out", s == 201 and changed["body"] == "", (s, changed))
reader.call("POST", f"/api/novels/{slug}/reviews", {"rating": 4, "body": "Loved it"})
s, r = other.call("POST", f"/api/reviews/{review.get('id')}/vote", {"helpful": True})
check("vote on a review", s == 200, (s, r))
s, _ = reader.call("DELETE", f"/api/novels/{slug}/reviews/mine")
check("take a rating back", s == 200 and anon.call("GET", f"/api/novels/{slug}")[1]["novel"]["rating_count"] == 0, s)
s, again = reader.call("POST", f"/api/novels/{slug}/reviews", {"rating": 2})
check("what was taken back stays gone", s == 201 and again["body"] == "", (s, again))
reader.call("DELETE", f"/api/novels/{slug}/reviews/mine")

s, r = reader.call("GET", "/api/user/progress")
check("continue reading list", r["data"] and r["data"][0]["novel_slug"] == slug and r["data"][0]["novel_language"] == "si", r)
s, r = reader.call("GET", "/api/user/streak")
check("reading streak", s == 200 and r.get("current") == 1, (s, r))

# --- hearts ---------------------------------------------------------------
like = f"/api/chapters/{ch1['id']}/like"
phone_a, phone_b = Client("the same phone"), Client("the same phone")  # and the same address
s, r = phone_a.call("GET", like)
check("looking at hearts leaves no cookie", r == {"liked": False, "count": 0} and not len(phone_a.jar), (s, r))
phone_a.call("POST", like)
s, r = phone_a.call("POST", like)
check("a guest's heart counts once", r == {"liked": True, "count": 1}, (s, r))
s, r = phone_b.call("DELETE", like)
check("nobody finds or removes the heart of someone else", r == {"liked": False, "count": 1}, (s, r))
s, r = phone_b.call("POST", like)
check("another guest's heart is added", r == {"liked": True, "count": 2}, (s, r))
s, r = phone_b.call("DELETE", like)
check("a heart can be taken back", r == {"liked": False, "count": 1}, (s, r))
s, r = reader.call("POST", like)
check("heart with an account", r == {"liked": True, "count": 2}, (s, r))
s, _ = anon.call("POST", f"/api/chapters/{ch2['id']}/like")
check("no hearts for a chapter that is not out", s == 404, s)

# --- library --------------------------------------------------------------
s, r = reader.call("GET", f"/api/user/lists?novel={slug}")
check("Read later is always there", s == 200 and [(x["id"], x["has"]) for x in r["data"]] == [("later", False)], r)
s, r = reader.call("PUT", f"/api/user/lists/later/novels/{slug}")
s, r = reader.call("GET", f"/api/user/lists?novel={slug}")
check("save with one tap", len(r["data"]) == 1 and r["data"][0]["has"] and r["data"][0]["count"] == 1, r)
s, mine = reader.call("POST", "/api/user/lists", {"name": "  Rainy   days "})
check("make a list", s == 201 and mine["name"] == "Rainy days" and not mine["is_public"], (s, mine))
reader.call("PUT", f"/api/user/lists/{mine['id']}/novels/{slug}")
check("lists start private", anon.call("GET", f"/api/lists/{mine['id']}")[0] == 404 and other.call("GET", f"/api/lists/{mine['id']}")[0] == 404)
check("the owner sees it", reader.call("GET", f"/api/lists/{mine['id']}")[1].get("mine") is True)
check("nobody else can add to it", other.call("PUT", f"/api/user/lists/{mine['id']}/novels/{slug}")[0] == 400)
reader.call("PUT", f"/api/user/lists/{mine['id']}", {"name": "Rainy days", "is_public": True})
s, r = anon.call("GET", f"/api/lists/{mine['id']}")
check("a shared list can be opened", s == 200 and [n["slug"] for n in r["novels"]] == [slug] and not r["mine"], (s, r))
s, r = anon.call("GET", f"/api/users/reader_{RUN}")
check("and is on the reader's page, with its covers", [(x["name"], [(c["title"], c["cover_url"]) for c in x["covers"]]) for x in r["lists"]]
      == [("Rainy days", [(novel_body["title"], cover)])], r)
reader.call("DELETE", f"/api/user/lists/{mine['id']}/novels/{slug}")
check("take a story off a list", reader.call("GET", f"/api/lists/{mine['id']}")[1]["novels"] == [])
check("delete a list", reader.call("DELETE", f"/api/user/lists/{mine['id']}")[0] == 200 and anon.call("GET", f"/api/lists/{mine['id']}")[0] == 404)
check("Read later cannot be deleted", reader.call("DELETE", "/api/user/lists/later")[0] == 404)
s, r = other.call("GET", "/api/user/authors")
check("writers I follow", [a["username"] for a in r["data"]] == [f"writer_{RUN}"], r)

# --- corrections ----------------------------------------------------------
writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"content_md": "නිමල් ගෙදට ගියා. ඔහු **බොහෝ** සතුටින් සිටියා.\n\nThe the end of the first part."})
fixes = f"/api/chapters/{ch1['id']}/corrections"
fix = {"original": "ගෙදට", "suggestion": "ගෙදර", "text_before": "නිමල් ", "text_after": " ගියා."}
check("corrections need an account", anon.call("POST", fixes, fix)[0] == 401)
s, r = reader.call("POST", fixes, fix)
check("suggest a correction", s == 201, (s, r))
check("not on your own story", writer.call("POST", fixes, fix)[0] == 400)
reader.call("POST", fixes, {"original": "The the", "suggestion": "The", "text_before": "", "text_after": " end"})
check("the writer gets one notice", len(notices(writer, "correction")) == 1, notices(writer, "correction"))
s, r = writer.call("GET", f"/api/author/novels/{nid}")
check("the studio shows how many wait", r["pending_corrections"] == 2, r)
check("only the writer sees them", other.call("GET", f"/api/author/novels/{nid}/corrections")[1]["data"] == [])
s, r = writer.call("GET", f"/api/author/novels/{nid}/corrections")
pending = {c["suggestion"]: c["id"] for c in r["data"]}
check("nobody else can decide", other.call("PUT", f"/api/author/corrections/{pending['ගෙදර']}", {"action": "apply"})[0] == 404)
s, r = writer.call("PUT", f"/api/author/corrections/{pending['ගෙදර']}", {"action": "apply"})
html = anon.call("GET", f"/api/novels/{slug}/chapters/1")[1]["chapter"]["content"]
check("one tap corrects the chapter", s == 200 and "ගෙදර ගියා" in html and "<strong>" in html, (s, r, html))
check("the reader is thanked", len(notices(reader, "correction_used")) == 1)
writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"content_md": "This text is completely different now."})
s, r = writer.call("PUT", f"/api/author/corrections/{pending['The']}", {"action": "apply"})
check("a correction that no longer fits changes nothing", s == 409, (s, r))
check("it can be closed by hand", writer.call("PUT", f"/api/author/corrections/{pending['The']}", {"action": "done"})[0] == 200)
for i in range(3):
    other.call("POST", fixes, {"original": "text", "suggestion": f"bad {i}"})
    for c in writer.call("GET", f"/api/author/novels/{nid}/corrections")[1]["data"]:
        writer.call("PUT", f"/api/author/corrections/{c['id']}", {"action": "decline"})
check("someone who only annoys the writer is stopped", other.call("POST", fixes, {"original": "text", "suggestion": "bad"})[0] == 400)
writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"content_md": "අලුත් පෙළ " * 60})

# --- for the writer -------------------------------------------------------
s, r = writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"author_note": "  Next part on Sunday "})
check("note to readers", anon.call("GET", f"/api/novels/{slug}/chapters/1")[1]["chapter"]["author_note"] == "Next part on Sunday", (s, r))
s, r = writer.call("GET", f"/api/author/novels/{nid}/stats")
check("statistics", s == 200 and len(r["days"]) == 30 and r["days"][-1]["reads"] == 21 and r["saves"] == 1
      and (r["chapters"][0]["reads"], r["chapters"][0]["likes"]) == (21, 2), (s, r))
check("statistics are private", other.call("GET", f"/api/author/novels/{nid}/stats")[0] == 404)
check("another writer's story is not found in the studio", [other.call("GET", f"/api/author/novels/{nid}{part}")[0] for part in ("", "/chapters")] == [404, 404])
s, r = writer.call("GET", f"/api/author/novels/{nid}/export")
check("download the story as a Word file", s == 200 and r[:2] == b"PK", s)
check("only the writer can", other.call("GET", f"/api/author/novels/{nid}/export")[0] == 404)

# --- stories for adults ---------------------------------------------------
warnings = {w["slug"]: w["id"] for w in anon.call("GET", "/api/content-warnings")[1]["data"]}
s, adult = writer.call("POST", "/api/author/novels", {**novel_body, "title": f"Adults {RUN}", "warning_ids": [warnings["sexual-content"]]})
writer.call("POST", f"/api/author/novels/{adult['id']}/chapters", {"title": "One", "content_md": "Long enough to be published here.", "status": "published"})
for name, path in {"browse": f"/api/novels?tag=tag{RUN}", "updates": "/api/updates?per_page=50", "search": f"/api/search?q=Adults%20{RUN}",
                   "new & rising": "/api/rankings?period=rising&limit=100"}.items():
    check(f"{name} leaves stories for adults out", adult["slug"] not in slugs(path), slugs(path))
    check(f"{name} has them for adults", adult["slug"] in slugs(path + "&adult=1"), slugs(path + "&adult=1"))
s, r = anon.call("GET", f"/api/users/writer_{RUN}")
check("the writer's page says one is left out", r["hidden_adult"] == 1 and len(r["novels"]) == 1, r)
check("and shows it to adults", len(anon.call("GET", f"/api/users/writer_{RUN}?adult=1")[1]["novels"]) == 2)
check("it is not announced to followers", len(notices(other, "new_story")) == 1)
writer.call("DELETE", f"/api/author/novels/{adult['id']}")

# --- short stories and poems: one text, one title -------------------------
lines = "**වැස්ස** එනකොට\nඅම්මා මතක් වෙනවා.\n\nඒත් වැස්ස එනකොට\nමං තවමත් ජනේලෙන් එළියට අත දික් කරනවා."
body = {"id": str(uuid.uuid4()), "title": f"වැස්ස {RUN}", "language": "si", "novel_type": "poetry", "warning_ids": [warnings["graphic-violence"]],
        "chapter": {"id": str(uuid.uuid4()), "content_md": lines, "status": "published"}}
s, r = writer.call("POST", "/api/author/novels", {**body, "chapter": {**body["chapter"], "content_md": "වැස්ස"}})
check("a single word is not published", s == 400 and len(writer.call("GET", "/api/author/novels")[1]["data"]) == 1, (s, r))
s, poem = writer.call("POST", "/api/author/novels", body)
check("publish a poem in one go", s == 201 and (poem["status"], poem["novel_type"], poem["chapter"]["title"]) == ("completed", "poetry", body["title"]), (s, poem))
s, r = writer.call("POST", "/api/author/novels", body)
check("a poem that is sent again is not added again", s == 201 and (r["id"], r["chapter"]["id"]) == (poem["id"], poem["chapter"]["id"])
      and len(writer.call("GET", "/api/author/novels")[1]["data"]) == 2, (s, r))
s, r = other.call("POST", "/api/author/novels", {**body, "title": "Mine now"})
check("nor can somebody else take it over", s == 400 and anon.call("GET", f"/api/novels/{poem['slug']}")[1]["novel"]["title"] == body["title"], (s, r))
s, r = anon.call("GET", f"/api/novels/{poem['slug']}/chapters/1")
check("the text says itself what the page of a story says", (r["one_part"], r["novel_type"], [w["slug"] for w in r["warnings"]]) == (True, "poetry", ["graphic-violence"]), r)
check("a story in chapters is not one text", anon.call("GET", f"/api/novels/{slug}/chapters/1")[1]["one_part"] is False)
listed = {n["slug"]: n for n in anon.call("GET", "/api/novels?type=poetry&per_page=50")[1]["data"]}
check("lists show the first lines of a poem", listed.get(poem["slug"], {}).get("opening", "").startswith("වැස්ස එනකොට\nඅම්මා"), listed.get(poem["slug"]))
check("a story with a description needs none", "opening" not in anon.call("GET", f"/api/novels/{slug}")[1]["novel"])
check("poems can be left out", not listed.keys() & set(slugs("/api/novels?type=prose&per_page=50")) and slug in slugs("/api/novels?type=prose&per_page=50"))
check("a second work on one day is no second notice", len(notices(other, "new_story")) == 1, notices(other, "new_story"))
other.call("POST", "/api/user/notifications/read")
s, poem2 = writer.call("POST", "/api/author/novels", {"title": f"Rain {RUN}", "language": "si", "novel_type": "poetry",
                                                     "chapter": {"content_md": "Rain on the roof,\nand nobody home.", "status": "published"}})
check("unless the first was seen; it opens the text", [n["link"] for n in notices(other, "new_story")][:1] == [f"/novel/{poem2['slug']}/1"], notices(other, "new_story"))
similar = anon.call("GET", f"/api/novels/{poem['slug']}/similar")[1]["data"]
check("after a poem comes a poem", similar[0]["novel_type"] == "poetry", [n["title"] for n in similar])
title = lambda work: anon.call("GET", f"/api/novels/{work['slug']}")[1]
writer.call("PUT", f"/api/author/chapters/{poem2['chapter']['id']}", {"title": f"Monsoon {RUN}"})
check("a new title in the text is the title everywhere", title(poem2)["novel"]["title"] == f"Monsoon {RUN}" and poem2["slug"] in slugs(f"/api/search?q=Monsoon%20{RUN}"), title(poem2))
writer.call("PUT", f"/api/author/novels/{poem2['id']}", {"title": f"Storm {RUN}"})
check("and the other way round", title(poem2)["chapters"][0]["title"] == f"Storm {RUN}", title(poem2))
writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"title": novel_body["title"]})
writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"title": "One"})
check("the chapters of a novel have their own titles", title(novel)["novel"]["title"] == novel_body["title"], title(novel)["novel"]["title"])
for work in (poem, poem2):
    writer.call("DELETE", f"/api/author/novels/{work['id']}")

# --- reading position -----------------------------------------------------
other.call("POST", f"/api/novels/{slug}/follow")
writer.call("PUT", f"/api/author/chapters/{ch2['id']}", {"status": "published"})
writer.call("PUT", f"/api/author/novels/{nid}", {"status": "completed"})
check("a notice opens the new chapter for people who read up to it", [n["link"] for n in notices(reader, "new_chapter")][:1] == [f"/novel/{slug}/2"], notices(reader, "new_chapter"))
check("others get the page of the story, not its end", [n["link"] for n in notices(other, "new_chapter")] == [f"/novel/{slug}"], notices(other, "new_chapter"))
progress = f"/api/novels/{slug}/progress"
place = lambda: reader.call("GET", progress)[1]["progress"]
reader.call("PUT", progress, {"chapter_number": 2, "scroll_position": 30})
reader.call("PUT", progress, {"chapter_number": 1, "scroll_position": 80})
check("looking something up does not lose the place", (place()["chapter_number"], place()["scroll_position"]) == (2, 30), place())
reader.call("PUT", progress, {"chapter_number": 2, "scroll_position": 100})
check("a story read to the end is finished", place()["finished"], place())
writer.call("PUT", f"/api/author/chapters/{ch2['id']}", {"status": "draft"})
check("a place in a chapter that was taken away moves to the one before", place()["chapter_number"] == 1, place())
writer.call("PUT", f"/api/author/chapters/{ch2['id']}", {"status": "published"})
check("and comes back with it", place()["chapter_number"] == 2, place())
reader.call("DELETE", progress)
check("remove it from the library", place() is None, place())
s, r = reader.call("POST", "/api/user/progress/import", [
    {"slug": slug, "chapter_number": 1, "scroll_position": 55, "updated_at": "2026-01-02T03:04:05Z"}, {"slug": "gone", "chapter_number": 3}])
check("reading done before signing in is kept", s == 200 and place()["chapter_number"] == 1 and place()["updated_at"].startswith("2026-01-02"), (s, r, place()))

# --- profile --------------------------------------------------------------
s, r = writer.call("PUT", "/api/user/profile", {"display_name": "නිමල්", "website_url": "javascript:alert(1)"})
check("script link in profile rejected", s == 400, (s, r))
s, r = writer.call("PUT", "/api/user/profile", {"support_url": "https://evil.example/pay"})
check("support links lead to payment pages only", s == 400, (s, r))
s, r = writer.call("PUT", "/api/user/profile", {"support_url": "https://ko-fi.com/test"})
check("support link reaches the readers", anon.call("GET", f"/api/novels/{slug}/chapters/1")[1]["support_url"] == "https://ko-fi.com/test", (s, r))
s, r = upload(writer, png(300, 400), "/api/user/avatar", "photo")
photo = r.get("avatar_url", "") if isinstance(r, dict) else ""
check("profile photo", s == 200 and anon.call("GET", photo)[1][:3] == b"\xff\xd8\xff", (s, r))
writer.call("PUT", "/api/user/profile", {"bio": "මම ගමේ කතා ලියනවා."})
faces = lambda: (anon.call("GET", f"/api/novels/{slug}")[1]["novel"].get("author_avatar", ""), anon.call("GET", f"/api/novels/{slug}/chapters/1")[1]["author_avatar"])
end = anon.call("GET", f"/api/novels/{slug}/chapters/1")[1]
check("readers see who wrote the story", faces() == (photo, photo) and (end["author_bio"], end["author_others"]) == ("මම ගමේ කතා ලියනවා.", 0), (faces(), end))
s, r = writer.call("DELETE", "/api/user/avatar")
check("a removed photo is off the stories at once", faces() == ("", ""), faces())
for _ in range(30):
    if anon.call("GET", photo)[0] == 404:
        break
    time.sleep(0.1)
check("a removed photo is gone", s == 200 and anon.call("GET", photo)[0] == 404, (s, r))
s, r = writer.call("PUT", "/api/user/profile", {"display_name": "නිමල්"})
check("Sinhala display name", s == 200, (s, r))
s, r = anon.call("GET", f"/api/novels/{slug}")
check("byline follows the display name", r["novel"]["author"] == "නිමල්", r["novel"]["author"])
check("search finds the new name", slug in slugs("/api/search?q=nimal"), slugs("/api/search?q=nimal"))
s, r = anon.call("GET", f"/api/users/writer_{RUN}")
check("public profile lists the novel", s == 200 and len(r["novels"]) == 1 and "email" not in str(r), r)
found = lambda text: [w["username"] for w in anon.call("GET", "/api/search?q=" + urllib.request.quote(text))[1]["writers"]]
check("search finds a writer by username, by name and by sound", all(f"writer_{RUN}" in found(text) for text in (f"@writer_{RUN}", "නිමල්", "nimal")),
      [found(text) for text in (f"@writer_{RUN}", "නිමල්", "nimal")])
check("but only people who have published something", found(f"reader_{RUN}") == [], found(f"reader_{RUN}"))

# --- the address of an account --------------------------------------------
# Without a mail server there is no link to wait for, so it changes at once.
move = lambda email, password="correct horse 1": other.call("POST", "/api/user/email", {"email": email, "password": password})
s, r = move(f"moved_{RUN}@example.test", "not this one")
check("a new address takes the password", s == 401 and r["code"] == "wrong_password", (s, r))
s, r = move(f"writer_{RUN}@example.test")
check("the address of somebody else is refused", s == 409 and r["code"] == "email_taken", (s, r))
check("so is what is no address", move("nobody")[0] == 400)
s, r = move(f" Moved_{RUN}@Example.test ")
s2, r2 = other.call("GET", "/api/user/profile")
check("change the address", s == 200 and not r["mailed"] and r2["user"]["email"] == f"moved_{RUN}@example.test" and r2["new_email"] == "", (s, r, r2))
check("sign in with the new one only", [Client("x").call("POST", "/api/auth/login", {"email": f"{name}_{RUN}@example.test", "password": "correct horse 1"})[0]
                                        for name in ("moved", "other")] == [200, 401])
changes = [(e["action"], e["person"], e["details"]) for e in admin.call("GET", f"/api/admin/audit-logs?q=other_{RUN}@example.test&accounts=1")[1]["data"]]
check("whoever loses an account is found by the old one", ("auth.email_changed", f"other_{RUN}", {"before": f"other_{RUN}@example.test"}) in changes, changes)
move(f"other_{RUN}@example.test")

# --- the language somebody prefers ----------------------------------------
def chosen(client):
    kept = {c.name: c.value for c in client.jar}
    return kept.get("aetha_lang"), kept.get("aetha_stories")


guest, phone = Client("guest"), Client("phone")
s, r = guest.call("PUT", "/api/language", {"language": "si"})
check("a guest can choose a language", s == 200 and chosen(guest) == ("si", None), (s, r, chosen(guest)))
check("but only one that exists", guest.call("PUT", "/api/language", {"stories": "fr"})[0] == 400 and chosen(guest) == ("si", None), chosen(guest))
guest.call("PUT", "/api/language", {"stories": "all"})
s, r = guest.register("late")
check("a new account learns what was chosen before", r["user"]["language"] == "si", r)
late = (f"late_{RUN}@example.test", "correct horse 1")
phone.call("PUT", "/api/language", {"language": "ta", "stories": "ta"})
s, r = phone.login(*late)
check("and brings it to the next device", chosen(phone) == ("si", "all") and r["user"]["language"] == "si", (r, chosen(phone)))
check("nobody else can change it", phone.call("PUT", "/api/language", {"language": "ta"}, csrf=False)[0] == 403)
phone.call("PUT", "/api/language", {"language": "en"})
guest.login(*late)
check("a later choice counts too, and leaves the stories alone", chosen(guest) == ("en", "all"), chosen(guest))

works = {}
for code, words in {"en": "The sea was quiet that night.", "bilingual": "මුහුද නිහඬයි. The sea was quiet.", "ta": "அன்று இரவு கடல் அமைதியாக இருந்தது."}.items():
    s, works[code] = writer.call("POST", "/api/author/novels", {"title": f"{code} {RUN}", "language": code, "novel_type": "poetry",
                                                                "chapter": {"content_md": words, "status": "published"}})
found = lambda path: anon.call("GET", path)[1]["data"]
for name in ("en", "si"):
    lists = [slugs(f"/api/{path}language={name}") for path in ("novels?per_page=50&", "updates?per_page=50&", "rankings?period=rising&limit=100&")]
    check(f"a mixed text is listed for {name}, Tamil is not", all(works["bilingual"]["slug"] in l and works["ta"]["slug"] not in l for l in lists), lists)
for path in ("/api/novels?sort=newest&per_page=50", "/api/novels?language=all&sort=title&per_page=50", "/api/updates?per_page=50", "/api/updates?language=all&per_page=50", f"/api/search?q={RUN}"):
    tamil = [n["language"] == "ta" for n in found(path)]
    check(f"Tamil comes last in {path.split('per_')[0]}", tamil == sorted(tamil) and True in tamil and False in tamil, tamil)
order = lambda client: [n["language"] for n in client.call("GET", f"/api/search?q={RUN}")[1]["data"]]
phone.call("PUT", "/api/language", {"stories": "ta"})
check("unless a reader of Tamil searches", order(phone)[0] == "ta" and order(anon)[-1] == "ta", (order(phone), order(anon)))
for work in works.values():
    writer.call("DELETE", f"/api/author/novels/{work['id']}")

# --- challenges -----------------------------------------------------------
now = datetime.now(timezone.utc)
s, challenge = admin.call("POST", "/api/admin/challenges", {
    "title": f"Test {RUN}", "description": "d", "language": "si", "min_words": 50,
    "starts_at": (now - timedelta(days=1)).isoformat(), "ends_at": (now + timedelta(days=1)).isoformat()})
check("create challenge", s == 201, (s, challenge))
s, r = writer.call("POST", f"/api/author/challenges/{challenge['slug']}/enter", {"novel_id": nid})
check("enter challenge", s == 200, (s, r))
s, r = other.call("POST", f"/api/author/challenges/{challenge['slug']}/enter", {"novel_id": nid})
check("cannot enter someone else's novel", s == 400, (s, r))
s, r = anon.call("GET", f"/api/challenges/{challenge['slug']}")
check("entry is listed", [n["slug"] for n in r["entries"]] == [slug], r)

# Most people begin a text for a challenge and publish it days later.
piece = {"title": f"For the test {RUN}", "description": "", "language": "si", "novel_type": "poetry", "genre_ids": [], "tags": [],
         "challenge": challenge["slug"], "id": str(uuid.uuid4())}
lines = lambda words: {"title": "x", "content_md": "වචනයක් " * words, "id": piece["id"]}
s, draft = other.call("POST", "/api/author/novels", {**piece, "chapter": {**lines(20), "status": "draft"}})
entries = lambda: [n["id"] for n in anon.call("GET", f"/api/challenges/{challenge['slug']}")[1]["entries"]]
works = lambda who: {w["title"]: w["entered"] for w in who.call("GET", f"/api/author/challenges/{challenge['slug']}/works")[1]["data"]}
check("a draft written for a challenge waits", s == 201 and "entry_refused" not in draft and draft["id"] not in entries() and works(other) == {piece["title"]: True}, (s, draft, works(other)))
s, r = other.call("GET", f"/api/author/novels/{draft['id']}")
check("its writer sees what it is for", r["challenge"]["slug"] == challenge["slug"] and r["challenge"]["min_words"] == 50, r["challenge"])
text = f"/api/author/chapters/{draft['id']}"
other.call("PUT", text, {"status": "published"})
short = draft["id"] in entries()
other.call("PUT", text, {"content_md": lines(60)["content_md"]})
check("and takes part once it is out and long enough", not short and draft["id"] in entries(), (short, entries()))
s, r = other.call("POST", "/api/author/novels", {**piece, "id": str(uuid.uuid4()), "language": "en", "chapter": {**lines(60), "id": str(uuid.uuid4()), "status": "published"}})
check("what does not fit comes out without the challenge", s == 201 and r.get("entry_refused") == "entry_language" and r["id"] not in entries(), (s, r))
s, no = other.call("POST", f"/api/author/challenges/{challenge['slug']}/enter", {"novel_id": r["id"]})
check("and says why in a way the site can translate", s == 400 and no["code"] == "entry_language", (s, no))
for leftover in (draft["id"], r["id"]):
    other.call("DELETE", f"/api/author/novels/{leftover}")
check("writers see which of their stories fit", works(writer) == {anon.call("GET", f"/api/novels/{slug}")[1]["novel"]["title"]: True}, works(writer))
check("no winners while people can still enter", admin.call("PUT", f"/api/admin/challenges/{challenge['id']}/winners", {"novel_ids": [nid]})[0] == 400)
s, tamil = admin.call("POST", "/api/admin/challenges", {
    "title": f"Tamil {RUN}", "description": "d", "language": "ta", "min_words": 0,
    "starts_at": (now - timedelta(days=1)).isoformat(), "ends_at": (now + timedelta(days=300)).isoformat()})
running = [c["language"] == "ta" for c in anon.call("GET", "/api/challenges")[1]["data"] if c["ends_at"] > now.isoformat() > c["starts_at"]]
check("a challenge in Tamil stands below the others", running == sorted(running) and True in running and False in running, running)
admin.call("DELETE", f"/api/admin/challenges/{tamil['id']}")
s, quick = admin.call("POST", "/api/admin/challenges", {
    "title": f"Quick {RUN}", "description": "", "language": "", "min_words": 0,
    "starts_at": (now - timedelta(days=1)).isoformat(), "ends_at": (datetime.now(timezone.utc) + timedelta(seconds=2)).isoformat()})
writer.call("POST", f"/api/author/challenges/{quick['slug']}/enter", {"novel_id": nid})
time.sleep(2.2)
s, r = admin.call("PUT", f"/api/admin/challenges/{quick['id']}/winners", {"novel_ids": [nid]})
awards = anon.call("GET", f"/api/novels/{slug}")[1]["novel"].get("awards")
check("a winner is shown on the story", s == 200 and [a["place"] for a in awards or []] == [1], (s, r, awards))
check("and the writer is told", len(notices(writer, "award")) == 1)
won = anon.call("GET", f"/api/users/writer_{RUN}")[1]["awards"]
check("and it is on the page of the writer", [(a["challenge_slug"], a["place"]) for a in won] == [(quick["slug"], 1)], won)
admin.call("DELETE", f"/api/admin/challenges/{quick['id']}")

# --- notices on the phone -------------------------------------------------
s, r = anon.call("GET", "/api/push/key")
check("key for phone notices", s == 200 and len(r["key"]) == 87, (s, r))
b64 = lambda raw: base64.urlsafe_b64encode(raw).decode().rstrip("=")
device = {"endpoint": f"https://fcm.googleapis.com/fcm/send/{RUN}", "language": "si",
          "keys": {"p256dh": b64(b"\x04" + secrets.token_bytes(64)), "auth": b64(secrets.token_bytes(16))}}
check("notices need an account", anon.call("POST", "/api/user/push", device)[0] == 401)
check("the server calls known push services only", admin.call("POST", "/api/user/push", {**device, "endpoint": "https://10.0.0.1/x"})[0] == 400)
check("turn notices on", admin.call("POST", "/api/user/push", device)[0] == 201)
check("and off, even after signing out", anon.call("POST", "/api/push/off", device)[0] == 200)

# --- is it worth keeping? -------------------------------------------------
usage = lambda: {u["feature"]: u for u in admin.call("GET", "/api/admin/usage")[1]["data"]}
before = usage()["listen"]["uses"]
anon.call("POST", "/api/use/listen")
anon.call("POST", "/api/use/unknown-thing")
check("uses are counted", usage()["listen"]["uses"] == before + 1 and "unknown-thing" not in usage(), usage())
check("people are counted where known", usage()["hearts"]["people"] >= 2, usage()["hearts"])
check("chosen languages are counted", usage()["language_si"]["uses"] >= 1 and usage()["story_language"]["uses"] >= 3, usage())
check("only admins see usage", writer.call("GET", "/api/admin/usage")[0] == 403)

# --- moderation -----------------------------------------------------------
s, report = reader.call("POST", "/api/reports", {"target_type": "novel", "target_id": nid, "reason": "copyright", "details": "test"})
check("report a novel", s == 201, (s, report))
s, r = admin.call("GET", "/api/admin/reports?status=pending&limit=100")
check("admin sees what was reported", any(x["target_id"] == nid and x["target_preview"] for x in r["data"]), r)
s, r = admin.call("PUT", f"/api/admin/reports/{report.get('id')}", {"action": "hide", "status": "resolved", "reason": "Pages 3 to 9 are from a book"})
check("take the novel down", s == 200, (s, r))
check("hidden novel is gone", anon.call("GET", f"/api/novels/{slug}")[0] == 404)
check("hidden chapter is gone", anon.call("GET", f"/api/novels/{slug}/chapters/1")[0] == 404)
check("so are its comments and hearts", anon.call("GET", f"/api/chapters/{ch1['id']}/comments")[1]["total"] == 0 and anon.call("GET", like)[0] == 404)
check("hidden novel left the lists", slug not in slugs("/api/updates?per_page=50"))
check("the writer is told, in the moderator's words", [n["body"] for n in notices(writer, "taken_down")] == ["Pages 3 to 9 are from a book"], notices(writer, "taken_down"))
s, r = admin.call("PUT", f"/api/admin/novels/{nid}/hidden", {"hidden": False})
check("restore the novel", s == 200 and anon.call("GET", f"/api/novels/{slug}")[0] == 200, (s, r))
s, r = admin.call("PUT", f"/api/admin/novels/{nid}/featured", {"featured": True})
check("feature a novel", s == 200 and slug in slugs("/api/novels?featured=1"), (s, r))
s, r = admin.call("GET", f"/api/admin/users?q=other_{RUN}")
uid = r["data"][0]["id"]
check("find a user", len(r["data"]) == 1, r)
other.call("POST", f"/api/author/novels/{theirs['id']}/chapters", {"title": "Spam", "content_md": "Buy my wonderful things here.", "status": "published"})
s, bad = other.call("POST", "/api/author/novels", {**novel_body, "title": f"Stolen {RUN}", "cover_url": "", "tags": []})
other.call("POST", f"/api/author/novels/{bad['id']}/chapters", {"title": "One", "content_md": "This text belongs to somebody else.", "status": "published"})
check("a story is not taken down without a reason", admin.call("PUT", f"/api/admin/novels/{bad['id']}/hidden", {"hidden": True})[0] == 400)
admin.call("PUT", f"/api/admin/novels/{bad['id']}/hidden", {"hidden": True, "reason": "copyright"})
other.call("PUT", progress, {"chapter_number": 1, "scroll_position": 10})
other.call("POST", f"/api/novels/{slug}/reviews", {"rating": 1})
other.call("POST", f"/api/chapters/{ch1['id']}/comments", {"body": "Buy my things"})


def seen():
    comments = anon.call("GET", f"/api/chapters/{ch1['id']}/comments")[1]["total"]
    return [comments, anon.call("GET", f"/api/novels/{slug}")[1]["novel"]["rating_count"],
            *(anon.call("GET", path)[0] for path in (f"/api/novels/{theirs['slug']}", f"/api/novels/{bad['slug']}", f"/api/users/other_{RUN}"))]


before = seen()
s, r = admin.call("PUT", f"/api/admin/users/{uid}/suspend", {"reason": "spam"})
check("suspend an account", s == 200, (s, r))
s, r = other.call("GET", "/api/author/novels")
check("suspension is immediate, and says why", s == 403 and (r["code"], r["error"]) == ("suspended", "spam"), (s, r))
check("everything by this person goes with it", before == [3, 1, 200, 404, 200] and seen() == [2, 0, 404, 404, 404], (before, seen()))
admin.call("DELETE", f"/api/admin/users/{uid}/suspend")
check("and comes back with it, except what was taken down before", seen() == before, (before, seen()))
check("admins cannot lock themselves out", admin.call("PUT", f"/api/admin/users/{admin.call('GET', '/api/auth/me')[1]['user']['id']}/suspend", {"reason": "x"})[0] == 400)

# --- clean up -------------------------------------------------------------
s, r = writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"status": "draft"})
check("unpublishing is immediate", anon.call("GET", f"/api/novels/{slug}/chapters/1")[0] == 404, (s, r))
s, r = anon.call("GET", f"/api/novels/{slug}/chapters/2")
check("a story with a gap still ends at its last number", (r["total_chapters"], r["prev_chapter"]) == (2, None), r)
other.call("DELETE", f"/api/author/novels/{bad['id']}")
history = lambda extra="": admin.call("GET", f"/api/admin/audit-logs?q={RUN}{extra}")[1]["data"]
decided = [(e["action"].split(".")[1], e["kind"], e["title"] or e["person"], e["details"].get("reason")) for e in history()]
check("the history names what was decided about, even when it is gone", all(line in decided for line in [
    ("novel_visibility", "novel", f"Stolen {RUN}", "copyright"), ("challenge_deleted", "challenge", f"Quick {RUN}", None),
    ("user_suspended", "user", f"other_{RUN}", "spam"), ("report_updated", "novel", novel_body["title"], "Pages 3 to 9 are from a book")]), decided)
check("sign-ins are kept apart", {e["action"].split(".")[0] for e in history("&accounts=1")} == {"auth", "moderation"}, history("&accounts=1")[:3])
# --- deleting an account --------------------------------------------------
writer.call("PUT", f"/api/author/chapters/{ch1['id']}", {"status": "published"})
reader.call("PUT", progress, {"chapter_number": 1, "scroll_position": 40})
reader.call("POST", f"/api/novels/{slug}/reviews", {"rating": 5, "body": "Read it"})
reader.call("POST", f"/api/reviews/{other.call('GET', f'/api/novels/{slug}/reviews/mine')[1]['review']['id']}/vote", {"helpful": True})
reader.call("POST", f"/api/chapters/{ch1['id']}/comments", {"body": "Nobody answers this"})
s, asked = reader.call("POST", f"/api/chapters/{ch1['id']}/comments", {"body": "When is the next part?"})
writer.call("POST", f"/api/chapters/{ch1['id']}/comments", {"body": "On Sunday", "parent_id": asked["id"]})
s, open_report = reader.call("POST", "/api/reports", {"target_type": "novel", "target_id": theirs["id"], "reason": "spam"})


def left_by_reader():
    story = anon.call("GET", f"/api/novels/{slug}")[1]["novel"]
    comments = anon.call("GET", f"/api/chapters/{ch1['id']}/comments")[1]["data"]
    helpful = [x["helpful_count"] for x in anon.call("GET", f"/api/novels/{slug}/reviews")[1]["data"] if x["username"] == f"other_{RUN}"]
    return [story["follower_count"], story["rating_count"], helpful, anon.call("GET", like)[1]["count"],
            [c["body"] for c in comments if c["username"] == f"reader_{RUN}"], [c["body"] for c in comments if c.get("removed")]]


check("before", left_by_reader() == [2, 2, [1], 2, ["When is the next part?", "Nobody answers this", "Second"], [""]], left_by_reader())
opinions = lambda name: [(x["body"], x["novel_slug"]) for x in anon.call("GET", f"/api/users/{name}_{RUN}")[1]["reviews"]]
check("the page of a reader has reviews in words, not bare stars", (opinions("reader"), opinions("other")) == ([("Read it", slug)], []), (opinions("reader"), opinions("other")))
s, r = reader.call("POST", "/api/user/delete", {"password": "not this one", "username": f"reader_{RUN}"})
check("deleting an account takes its password", s == 401 and r["code"] == "wrong_password", (s, r))
s, r = reader.call("POST", "/api/user/delete", {"password": "correct horse 1"})
check("delete the account", s == 200 and reader.call("GET", "/api/auth/me")[0] == 401, (s, r))
check("nothing of it is left, only the place of an answered comment", left_by_reader() == [1, 1, [0], 1, [], ["", ""]], left_by_reader())
check("the page is gone", anon.call("GET", f"/api/users/reader_{RUN}")[0] == 404)
s, r = admin.call("GET", "/api/admin/reports?status=pending&limit=100")
check("its report stays for the moderators, without a name", [x["reporter_username"] for x in r["data"] if x["id"] == open_report["id"]] == [""], r)
accounts = admin.call("GET", "/api/admin/audit-logs?accounts=1&per_page=50")[1]["data"]
check("the history says that an account went, not whose", accounts[0]["action"] == "auth.account_deleted" and accounts[0]["details"] == {"stories": 0}
      and f"reader_{RUN}" not in str(accounts), accounts[:2])
s, r = other.call("POST", "/api/user/delete", {"password": "correct horse 1"})
check("the stories go with their writer", s == 200 and anon.call("GET", f"/api/novels/{theirs['slug']}")[0] == 404 and theirs["slug"] not in slugs("/api/updates?per_page=50"), (s, r))
s, r = other.register("other")
check("the address and the name are free again", s == 200, (s, r))

s, _ = writer.call("DELETE", f"/api/author/novels/{nid}")
check("delete novel", s == 200 and anon.call("GET", f"/api/novels/{slug}")[0] == 404, s)
admin.call("DELETE", f"/api/admin/challenges/{challenge['id']}")
s, _ = writer.call("POST", "/api/auth/logout")
check("sign out", s == 200 and writer.call("GET", "/api/auth/me")[0] == 401, s)

print(f"\n{'all checks passed' if not failures else str(failures) + ' checks FAILED'}")
sys.exit(1 if failures else 0)
