# Domain Expiry

A list of your domain names in Nextcloud, with the day each one ends, read from the domain's own registry. You are reminded before that day.

![The list, with the nearest date first](screenshots/list.png)

- **One list for all registrars.** Paste the names, links, or a column of a spreadsheet. Names like `مثال.com` work too.
- **Notifications** 30, 14, 7 and 1 days before the end, and one when a domain has expired. They go wherever your Nextcloud notifications go: the browser, the phone, email.
- **A dashboard widget** with the next dates.
- **Trouble in words:** a domain on hold, one that can still be got back at a higher price, one that waits to be deleted.
- **No account and no key.** Each person has their own list, and nobody else sees it.

For Nextcloud 33, 34 and 35.

![The dashboard widget](screenshots/dashboard.png)

## What the date means

It is the date in the registry. Two things are worth knowing:

- Registries of `.com`, `.net` and some others add a year by themselves on the day a domain ends, and take it back if the owner does not pay within the registrar's grace period. A date that jumped by a year is no proof of payment. The invoice of your registrar is.
- Some countries do not publish dates. The app says so, and those domains need a reminder in your calendar.

[Watching domains with and without an app](https://arabyhost.com/en/guides/domain-expiry-monitoring/) explains both, and what happens in the weeks after the date.

## For administrators

Install **Domain Expiry** from the Apps page. There is nothing to set up.

- **What it connects to:** `data.iana.org`, for the public list of registries, and the registries' own RDAP servers. The question holds the domain name and nothing about the person. Nothing is sent to the makers of the app.
- **How often:** once a day for each domain, up to 40 in an hour, however many people watch the same one. A person can watch 500.
- **Background jobs** should run by [cron](https://docs.nextcloud.com/server/latest/admin_manual/configuration_server/background_jobs_configuration.html).
- When an account is deleted, its list is deleted with it.

## Tests

`python3 tests/e2e.py 35` starts a real Nextcloud in Docker and uses the app as two people, with a stand-in for the registries. `python3 tests/l10n.py` checks the translations.

## Licence

[AGPL-3.0-or-later](LICENSE). Made by [ArabyHost](https://arabyhost.com/en/). Not affiliated with Nextcloud GmbH.
