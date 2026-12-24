# syntax=docker/dockerfile:1
ARG PG=18
FROM scratch AS source
ADD https://github.com/arabyhost/pg-domain-names.git#v1.0.0 /

FROM postgres:${PG}-alpine
LABEL org.opencontainers.image.title="PostgreSQL with domain_names" \
      org.opencontainers.image.description="PostgreSQL with functions for domain names in every alphabet" \
      org.opencontainers.image.vendor="ArabyHost" \
      org.opencontainers.image.licenses="PostgreSQL AND MIT" \
      org.opencontainers.image.url="https://github.com/arabyhost/pg-domain-names" \
      org.opencontainers.image.source="https://github.com/arabyhost/containers"
COPY --from=source /domain_names.control /sql/domain_names--1.0.0.sql /usr/local/share/postgresql/extension/
COPY <<EOF /docker-entrypoint-initdb.d/10-domain-names.sql
CREATE EXTENSION IF NOT EXISTS domain_names;
EOF
