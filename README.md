# Domain expiry for Backstage

[![Tests](https://github.com/arabyhost/backstage-domain-expiry/actions/workflows/test.yml/badge.svg)](https://github.com/arabyhost/backstage-domain-expiry/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A backend plugin that reads the domain names of your catalog, asks each domain's own registry when it ends, and tells the owners of the component in time.

> **example.com expires in 14 days**
> The last day is 8 January 2027. Renew it at Example Registrar, or its site and mail stop.

A renewal mail goes to whoever bought the domain years ago. The catalog knows who owns the service today.

- No account and no key: the dates come from the registries themselves, over RDAP, the public service that replaced WHOIS.
- The owners hear of it 30, 14, 7 and 1 days before, once each time, and nothing more after the renewal.
- It also tells them when a domain is put on hold, was not renewed, is about to be deleted or is gone.
- Messages are ordinary [Backstage notifications](https://backstage.io/docs/notifications/), so they also reach the mail or chat that you connected.

## Install

Your backend needs the notifications plugin, `@backstage/plugin-notifications-backend`. Then, from the root of your Backstage:

```sh
yarn --cwd packages/backend add @arabyhost/backstage-plugin-domain-expiry-backend
```

```ts
// packages/backend/src/index.ts
backend.add(import('@backstage/plugin-notifications-backend'));
backend.add(import('@arabyhost/backstage-plugin-domain-expiry-backend'));
```

There is nothing to configure. Write the domain on the entity that uses it:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: storefront
  annotations:
    arabyhost.com/domain: example.com, example.net
spec:
  type: website
  owner: group:default/shop
  lifecycle: production
```

A name under the domain is enough: `www.example.com` and `shop.example.co.uk` lead to `example.com` and `example.co.uk`. Names in other alphabets can be written as they are.

## What the owners hear

| When | Severity |
| --- | --- |
| more than a week before the last day | `normal` |
| within the last week | `high` |
| tomorrow, today, or already over | `critical` |
| the domain is on hold, in redemption, about to be deleted, or not registered any more | `critical` |

All of them have the topic `domain-expiry`.

## Settings

All of them are optional.

```yaml
# app-config.yaml
domainExpiry:
  daysBefore: [60, 30, 7, 1]
  annotation: example.com/domain
  schedule:
    frequency: { cron: '0 7 * * 1-5' }
    timeout: { hours: 2 }
```

| Setting | Default | What it is |
| --- | --- | --- |
| `daysBefore` | `[30, 14, 7, 1]` | How many days before the last day the owners are told |
| `annotation` | `arabyhost.com/domain` | The annotation that holds the domains |
| `schedule` | once a day | When the registries are asked, as in [Backstage's scheduler](https://backstage.io/docs/backend-system/core-services/scheduler) |
| `registryList` | IANA's list | Another copy of [the list of registries](https://data.iana.org/rdap/dns.json), for a backend that cannot reach IANA |

The backend asks `data.iana.org` for the list, once a day, and then the registry of each domain, one name per second. Open these if your network blocks outgoing traffic.

## What it cannot watch

Some registries publish no date. Many country endings are like that, among them `.de`, `.io`, `.co`, `.eu`, `.eg`, `.sa` and `.ae`. The log says it once for each such domain, and you keep the registrar's reminders for them. [Which ending publishes what, and other ways to watch a domain](https://arabyhost.com/en/guides/domain-expiry-monitoring/).

A registry that does not answer changes nothing: the log has a line, and the next look asks again.

## Tested with

Backstage of June 2025, of December 2025 and the newest one, on Node.js 20, 22 and 24, each time with a running catalog, database, scheduler and notifications backend.

## Security

Found a security problem? Write to **support@arabyhost.com** with the subject "Security", and please do not open a public issue.

MIT. Made by [ArabyHost](https://arabyhost.com/en/). Not affiliated with Spotify or the Backstage project.
