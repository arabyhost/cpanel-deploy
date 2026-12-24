import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest.mock import patch

from arabyhost import DomainReseller, DomainResellerError, __version__, domains

CONTACT = {
    "name": "Omar Said", "email": "omar@example.org", "phone_cc": "+20", "phone": "1001234567",
    "address": "12 Tahrir St", "city": "Cairo", "zip": "11511", "country": "EG",
}  # fmt: skip


def ok(data, **more):
    return 200, json.dumps({"data": data, **more}).encode()


def failed(status, code, **more):
    return status, json.dumps({"error": {"code": code, "message": "Told in words.", **more}}).encode()


class DomainResellerTest(unittest.TestCase):
    def api(self, *answers):
        answers = list(answers)
        self.sent = []

        def send(method, url, headers, body, timeout):
            self.sent.append({"method": method, "url": url, "headers": headers, "body": body, "timeout": timeout})
            answer = answers.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return answer

        return DomainReseller("ahdp_test", send=send)

    def test_a_name_is_checked_with_the_key_in_the_header_only(self):
        name = self.api(ok([{"domain": "example.com", "available": True}])).check("example.com")

        self.assertTrue(name["available"])
        self.assertEqual("POST", self.sent[0]["method"])
        self.assertEqual("https://panel.arabyhost.com/api/partner/v1/domains/check", self.sent[0]["url"])
        self.assertEqual({"domains": ["example.com"]}, json.loads(self.sent[0]["body"]))
        self.assertEqual("Bearer ahdp_test", self.sent[0]["headers"]["Authorization"])
        self.assertTrue(self.sent[0]["headers"]["User-Agent"].startswith(f"ArabyHost-Python/{__version__} "))

    def test_a_purchase_carries_its_request_id_and_waits_for_the_registry(self):
        placed = self.api(ok({"order": {"id": 7}})).register("example.com", contact=CONTACT, request_id=10452, years=2)

        self.assertEqual(7, placed["order"]["id"])
        self.assertEqual(
            {"request_id": "10452", "domain": "example.com", "contact": CONTACT, "years": 2},
            json.loads(self.sent[0]["body"]),
        )
        self.assertEqual(90, self.sent[0]["timeout"])

    def test_a_purchase_without_a_request_id_is_never_sent(self):
        reseller = self.api()
        for empty in ("", "  ", None):
            with self.assertRaises(ValueError):
                reseller.renew("example.com", request_id=empty)
        self.assertEqual([], self.sent)

    def test_a_purchase_that_got_no_answer_is_sent_again_with_the_same_id(self):
        placed = self.api(TimeoutError(), ok({"order": {"id": 9}})).renew("example.com", request_id="invoice-1")

        self.assertEqual(9, placed["order"]["id"])
        self.assertEqual(2, len(self.sent))
        self.assertEqual(self.sent[0]["body"], self.sent[1]["body"])

    def test_no_answer_at_all_is_an_error_with_its_own_code(self):
        with self.assertRaises(DomainResellerError) as raised:
            self.api(*[ConnectionResetError("reset")] * 3).account()

        self.assertEqual("no_answer", raised.exception.code)
        self.assertEqual(3, len(self.sent))

    def test_an_error_keeps_its_code_and_details_and_is_not_sent_again(self):
        with self.assertRaises(DomainResellerError) as raised:
            self.api(failed(402, "insufficient_balance", price="13.37")).renew("example.com", request_id="invoice-2")

        self.assertEqual(("insufficient_balance", 402), (raised.exception.code, raised.exception.status))
        self.assertEqual("13.37", raised.exception.details["price"])
        self.assertEqual(1, len(self.sent))

    def test_an_answer_that_is_not_json_is_an_error_too(self):
        for answer in ((502, b"<html>"), (200, b"[]"), (200, b"null")):
            with self.assertRaises(DomainResellerError) as raised:
                self.api(answer).account()
            self.assertEqual(f"http_{answer[0]}", raised.exception.code)

    def test_every_name_is_read_page_after_page(self):
        reseller = self.api(
            ok([{"domain": "a.com"}, {"domain": "b.com"}], meta={"last_page": 2}),
            ok([{"domain": "c.com"}], meta={"last_page": 2}),
        )

        self.assertEqual(["a.com", "b.com", "c.com"], [name["domain"] for name in reseller.each_domain(status="active")])
        self.assertTrue(self.sent[1]["url"].endswith("/domains?per_page=100&status=active&page=2"))

    def test_one_record_is_added_and_removed_without_touching_the_others(self):
        reseller = self.api(ok({"record": {"id": "r/1"}}), ok({"removed": "r/1"}))
        added = reseller.add_dns_record("example.com", {"type": "TXT", "host": "@", "value": "v=spf1 -all"})
        reseller.remove_dns_record("example.com", added["record"]["id"])

        self.assertEqual("DELETE", self.sent[1]["method"])
        self.assertTrue(self.sent[1]["url"].endswith("/domains/example.com/dns/records/r%2F1"))
        self.assertIsNone(self.sent[1]["body"])

    def test_a_wrong_key_is_refused_and_a_right_one_is_not_printed(self):
        with self.assertRaises(ValueError):
            DomainReseller("sk_live")
        self.assertNotIn("secret", repr(DomainReseller("ahdp_secret")))

    def test_it_talks_to_a_real_server(self):
        class Server(BaseHTTPRequestHandler):
            def do_GET(self):
                paid = self.path.startswith("/account")
                status, text = ok({"name": self.headers["Authorization"]}) if paid else failed(404, "not_found")
                self.send_response(status)
                self.end_headers()
                self.wfile.write(text)

            def log_message(self, *_):
                pass

        server = HTTPServer(("127.0.0.1", 0), Server)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        with patch.object(domains, "BASE", f"http://127.0.0.1:{server.server_port}"):
            reseller = DomainReseller("ahdp_test")
            self.assertEqual("Bearer ahdp_test", reseller.account()["name"])
            with self.assertRaises(DomainResellerError) as raised:
                reseller.order(5)
        self.assertEqual(("not_found", 404), (raised.exception.code, raised.exception.status))


if __name__ == "__main__":
    unittest.main()
