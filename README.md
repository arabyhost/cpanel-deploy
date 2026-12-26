# ArabyHost Domain Check for help desks

A panel for Zoho Desk and Zendesk that looks up the customer's domain as the ticket opens: when it
expires, who the registrar is, where its email goes, whether SPF and DMARC are right, and what is
wrong, in plain words. English, Arabic and French.

![A ticket about messages that land in spam. Beside it the panel says that the domain has 11 days left, two SPF records and no DMARC record.](art/screenshot-1.png)

There is no account, no key and no server of ours in between. The agent's own browser asks the
registry of the domain (over RDAP) and Google's public DNS. Of the customer's address only the part
after the @ is used, and shared services such as Gmail are never looked up.

## Build

```sh
python3 build.py
```

writes `dist/arabyhost-domain-check-zoho-desk.zip` and `dist/arabyhost-domain-check-zendesk.zip`.
Python 3.8 or later, nothing else.

| Folder | |
|---|---|
| `panel/` | the panel itself, the same for both help desks |
| `panel/facts.js` | what is asked, and how the answers are read |
| `panel/registries.js` | which registry answers for which ending, made from IANA's list by `tools/registries.py` |
| `zoho/`, `zendesk/` | the manifest and the few lines that talk to each help desk |
| `translations/panel.json` | every text, in three languages |

## Test

```sh
npm install playwright && npx playwright install chromium
node tests/panel.mjs
```

opens both packages in a real browser with a stand-in for each help desk, the registries and the
DNS. `LIVE=1` also asks the real registries about a few real domains.

## Good to know

- Registries without RDAP, such as those of .eg, .sa and .de, give no dates. The panel says so and
  still shows the DNS.
- Zoho Desk lets a page ask ten servers at most, so that package knows nine registries (`SERVERS` in
  `build.py`): .com, .net, .org, .xyz, .online, .store, .shop, .app, .uk, .in and hundreds of newer
  endings. For the others it shows the DNS without the dates. The Zendesk package knows all.

MIT licence. Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and
the Arab world.
