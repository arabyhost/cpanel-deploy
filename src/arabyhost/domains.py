from __future__ import annotations

import json
import platform
from collections.abc import Callable, Iterable, Iterator, Mapping
from http.client import HTTPException
from typing import Any
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from .version import VERSION

BASE = "https://panel.arabyhost.com/api/partner/v1"
TIMEOUT = 30
PURCHASE_TIMEOUT = 90
"""Purchases wait for the registry, which can take up to a minute."""

Answer = dict[str, Any]
Send = Callable[[str, str, Mapping[str, str], bytes | None, int], tuple[int, bytes]]


class DomainResellerError(Exception):
    """The API answered with an error.

    Decide by `code` (`insufficient_balance`, `not_available`, ...), never by the message. `no_answer` means the API
    could not be reached: a purchase can be sent again with the same request id.
    """

    def __init__(self, code: str, message: str, status: int = 0, details: Answer | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.status = status
        self.details = details or {}


class DomainReseller:
    """Every method returns the `data` part of the API's answer and raises DomainResellerError when it is an error.

    Money is always a string with two decimals, in your account's currency.
    """

    def __init__(self, key: str, *, language: str = "en", retries: int = 2, send: Send | None = None) -> None:
        if not key.startswith("ahdp_"):
            raise ValueError(
                'The key of the domain API starts with "ahdp_". Create one on the Domain API page of your ArabyHost panel.'
            )
        self._key = key
        self._language = language
        self._retries = retries
        self._send = send or _send

    def __repr__(self) -> str:
        return "DomainReseller(key='ahdp_…')"

    def account(self) -> Answer:
        """Your balance, price terms, daily limit and default pointing."""
        return self._data("GET", "/account")

    def prices(self, tlds: Iterable[str] = ()) -> Answer:
        """Your price for every extension, per year, or for some of them: prices(["com", "net"])."""
        return self._data("GET", "/prices", query={"tld": ",".join(tlds) or None})

    def check(self, domain: str) -> Answer:
        """Whether one name can be registered, and its price."""
        return self.check_many([domain])[0]

    def check_many(self, domains: Iterable[str]) -> list[Answer]:
        """Up to 50 names in one call."""
        rows: list[Answer] = self._call("POST", "/domains/check", {"domains": list(domains)})["data"]
        return rows

    def register(self, domain: str, *, contact: Mapping[str, Any], request_id: str | int, **options: Any) -> Answer:
        """Registers a name and takes its price from your balance.

        `request_id` is your own number for this purchase, an invoice number for example. The API answers the same id
        with the same order, so a call that is sent again never buys or charges twice.

        Options: years, nameservers or dns, privacy.
        """
        return self._buy("/domains", {"domain": domain, "contact": dict(contact), **options}, request_id)

    def transfer(
        self, domain: str, *, auth_code: str, contact: Mapping[str, Any], request_id: str | int, **options: Any
    ) -> Answer:
        """Starts a transfer from another registrar. It usually takes 5 to 7 days: follow it with domain()."""
        body = {"domain": domain, "auth_code": auth_code, "contact": dict(contact), **options}
        return self._buy("/domains/transfer", body, request_id)

    def renew(self, domain: str, *, request_id: str | int, years: int = 1) -> Answer:
        """Renews a name. Names are never renewed by themselves."""
        return self._buy(_path(domain, "renew"), {"years": years}, request_id)

    def domains(self, **filters: Any) -> Answer:
        """One page of your names, with `data` and `meta`. Filters: status, page, per_page."""
        return self._call("GET", "/domains", query=filters)

    def each_domain(self, **filters: Any) -> Iterator[Answer]:
        """Every name of yours, page after page."""
        return self._each("/domains", {"per_page": 100, **filters})

    def domain(self, domain: str, *, refresh: bool = False) -> Answer:
        """One name. With `refresh`, its dates and lock are read from the registry now."""
        return self._data("GET", _path(domain), query={"refresh": 1 if refresh else None})

    def set_nameservers(self, domain: str, nameservers: Iterable[str]) -> Answer:
        """2 to 13 nameservers."""
        return self._data("PUT", _path(domain, "nameservers"), {"nameservers": list(nameservers)})

    def dns(self, domain: str) -> Answer:
        """The name's DNS records and forwarding, when it uses records."""
        return self._data("GET", _path(domain, "dns"))

    def set_dns(self, domain: str, records: Iterable[Mapping[str, Any]], forward: Mapping[str, Any] | None = None) -> Answer:
        """Replaces the whole set of records: send every record the name should have."""
        return self._data("PUT", _path(domain, "dns"), {"records": [dict(r) for r in records], "forward": forward})

    def add_dns_record(self, domain: str, record: Mapping[str, Any]) -> Answer:
        """Adds one record and leaves the others as they are."""
        return self._data("POST", _path(domain, "dns/records"), dict(record))

    def remove_dns_record(self, domain: str, record_id: str) -> Answer:
        """Removes one record, by the id that dns() gives."""
        return self._data("DELETE", _path(domain, "dns/records/" + quote(record_id, safe="")))

    def contact(self, domain: str) -> Answer:
        """The owner's details as you last sent them."""
        return self._data("GET", _path(domain, "contact"))

    def set_contact(self, domain: str, contact: Mapping[str, Any]) -> Answer:
        return self._data("PUT", _path(domain, "contact"), {"contact": dict(contact)})

    def set_privacy(self, domain: str, enabled: bool) -> Answer:
        return self._data("PUT", _path(domain, "privacy"), {"enabled": enabled})

    def lock(self, domain: str) -> Answer:
        return self._data("POST", _path(domain, "lock"), {})

    def auth_code(self, domain: str) -> Answer:
        """The code that moves a name to another registrar. Asking for it unlocks the name."""
        return self._data("GET", _path(domain, "auth-code"))

    def orders(self, **filters: Any) -> Answer:
        """One page of your orders, with `data` and `meta`. Filters: domain, page."""
        return self._call("GET", "/orders", query=filters)

    def each_order(self, **filters: Any) -> Iterator[Answer]:
        return self._each("/orders", filters)

    def order(self, order_id: int) -> Answer:
        return self._data("GET", f"/orders/{int(order_id)}")

    def defaults(self) -> Answer:
        """Where new names point when an order does not say."""
        return self._data("GET", "/defaults")

    def set_defaults(self, pointing: Mapping[str, Any]) -> Answer:
        """`mode` with nameservers, or with records and forward; {"mode": None} clears it."""
        return self._data("PUT", "/defaults", dict(pointing))

    def _buy(self, path: str, body: Answer, request_id: str | int) -> Answer:
        own_id = str(request_id if request_id is not None else "").strip()
        if not own_id:
            raise ValueError("A purchase needs your own request_id: without one, a call that is sent again could buy twice.")
        return self._data("POST", path, {"request_id": own_id, **body}, timeout=PURCHASE_TIMEOUT)

    def _each(self, path: str, filters: Answer) -> Iterator[Answer]:
        page = last = 1
        while page <= last:
            answer = self._call("GET", path, query={**filters, "page": page})
            yield from answer["data"]
            last = answer.get("meta", {}).get("last_page", 1)
            page += 1

    def _data(self, method: str, path: str, body: Any = None, **options: Any) -> Answer:
        data: Answer = self._call(method, path, body, **options)["data"]
        return data

    # Every call here may be sent again when no answer came: reads and settings by nature, purchases by their request id.
    def _call(self, method: str, path: str, body: Any = None, *, query: Answer | None = None, timeout: int = TIMEOUT) -> Answer:
        search = urlencode({name: value for name, value in (query or {}).items() if value is not None})
        url = BASE + path + (f"?{search}" if search else "")
        headers = {
            "Authorization": f"Bearer {self._key}",
            "Accept": "application/json",
            "Accept-Language": self._language,
            "User-Agent": f"ArabyHost-Python/{VERSION} Python/{platform.python_version()}",
        }
        data = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(body, ensure_ascii=False).encode()

        attempt = 0
        while True:
            try:
                return _read(*self._send(method, url, headers, data, timeout))
            except (OSError, HTTPException) as error:
                attempt += 1
                if attempt > self._retries:
                    raise DomainResellerError("no_answer", f"No answer from the ArabyHost domain API: {error}") from error


def _send(method: str, url: str, headers: Mapping[str, str], body: bytes | None, timeout: int) -> tuple[int, bytes]:
    request = Request(url, data=body, headers=dict(headers), method=method)
    try:
        with urlopen(request, timeout=timeout) as answer:
            return answer.status, answer.read()
    except HTTPError as answer:
        with answer:
            return answer.code, answer.read()


def _read(status: int, text: bytes) -> Answer:
    try:
        answer = json.loads(text)
    except ValueError:
        answer = None
    if not isinstance(answer, dict):
        answer = {}
    if 200 <= status < 300 and isinstance(answer.get("data"), (dict, list)):
        return answer

    error = answer.get("error")
    if not isinstance(error, dict):
        error = {}
    raise DomainResellerError(
        error.get("code", f"http_{status}"),
        error.get("message", f"The answer could not be read (HTTP {status})."),
        status,
        error,
    )


def _path(domain: str, action: str = "") -> str:
    return "/domains/" + quote(domain, safe="") + (f"/{action}" if action else "")
