# Changes

## 1.0.2

**Security.** A connected row that got another name stayed connected, so the new name was served, and Caddy was told to get a
certificate for it, without a proof. Now a new name starts again: not connected, with a new proof. Update if your customers, or
your staff in the admin, can change the name of an existing row. Sites that only add and delete rows were not affected.

## 1.0.1

The package is on PyPI. The code is the same.

## 1.0.0

The first version, for Django 5.2 to 6.1: the DNS check with its messages in English and Arabic, the proof of ownership, the
middleware, the answer for Caddy, the admin and the `check_customer_domains` command.
