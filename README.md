# Domain expiry for Redmine

[![Tests](https://github.com/arabyhost/redmine_domain_expiry/actions/workflows/tests.yml/badge.svg)](https://github.com/arabyhost/redmine_domain_expiry/actions/workflows/tests.yml)

A [Redmine](https://www.redmine.org) plugin that keeps the domain names of each project in one list, with the day each one expires, and opens an issue before that day. The dates come from the domain's own registry, not from what somebody once typed.

- A **Domains** tab in each project: the name, the day it expires, the time left, the registrar, the person in charge and the issue.
- **An issue before the day**, 30 days ahead unless you change it, with the date as its due date and the right person as its assignee. One issue for each expiry, not one every day.
- **A note when it is renewed**: once the registry shows a later date, the issue says so. If the date only moves on the day itself, the note asks you to make sure it was paid (see below).
- A warning when the registry has put a domain on hold, when it is in redemption, and when it is about to be deleted.
- Domains whose registry publishes no date, as with many countries, stay in the list with a date you write.
- In English, Arabic and French. Names in other alphabets are shown as they are written.

No account, no key and no gem to install.

## Requirements

Redmine 6.0 or newer, and a server that may open HTTPS connections. Every change is tested on a running Redmine 6.0, 6.1 and 7.0.

## Install

Download `redmine_domain_expiry-….zip` from the [latest release](https://github.com/arabyhost/redmine_domain_expiry/releases/latest) and unpack it in Redmine's `plugins` folder, so that you have `plugins/redmine_domain_expiry/init.rb`. Then, in Redmine's folder:

```bash
bundle exec rake redmine:plugins:migrate NAME=redmine_domain_expiry RAILS_ENV=production
```

Restart Redmine.

## Set it up

1. In a project, open *Settings → Project* and tick **Domains** under *Modules*.
2. In *Administration → Roles and permissions*, give **View domains** and **Manage domains** to the roles that need them.
3. Open the project's **Domains** tab, write the names, one on each line, and choose who gets the issue.
4. Run this task once a day, from cron, as you do for Redmine's reminders:

```bash
bundle exec rake redmine:domain_expiry RAILS_ENV=production
```

How many days before the expiry the issue is opened is in *Administration → Plugins → Domain expiry → Configure*. Write 0 to open none and only keep the list.

## How the dates are read

Over [RDAP](https://about.rdap.org/), the public service that replaced WHOIS. IANA's list says which registry answers for each ending, and that registry is asked directly. A domain with more than 90 days left is asked about once a week, and every day after that. `shop.example.co.uk` is read as `example.co.uk`.

Registries of `.com`, `.net` and some others add a year by themselves on the day a domain expires, and take it back if the owner does not pay within the registrar's grace period. A date that jumped by a year is no proof of payment; your registrar's invoice is.

Many countries' registries, and `.edu`, publish nothing this way. Such a domain says so in the list, and *Edit* lets you write its date by hand; the issue is opened from it all the same.

When a registry does not answer, the last date stays and it is asked again the next time.

## What leaves your server

The domain's name, to its own registry, and a request for IANA's list. Nothing else, and nothing to ArabyHost.

## Remove it

```bash
bundle exec rake redmine:plugins:migrate NAME=redmine_domain_expiry VERSION=0 RAILS_ENV=production
```

Then delete `plugins/redmine_domain_expiry` and restart Redmine. The issues it opened stay.

## Tests

`python3 tests/e2e.py 7.0` starts that version of Redmine in Docker, signs in and works on a project's domains as several people, with a stand-in for the registries.

---

Redmine is Jean-Philippe Lang's project. This plugin is made by [ArabyHost](https://arabyhost.com/en/) and is not part of Redmine. There is more about watching domains, with and without Redmine, in [our guide](https://arabyhost.com/en/guides/domain-expiry-monitoring/). MIT licence.
