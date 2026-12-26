# Changelog

## 1.0.0

- A customer's domain as a model: the name as people type it, the DNS check that names the wrong record in English or Arabic,
  the TXT record that proves ownership, and the events connected, failing and released.
- `OnCustomerDomain`, a middleware that finds the customer behind a host name.
- `AskController` for Caddy's on-demand certificates.
- `customer-domains:check` for the scheduler.
