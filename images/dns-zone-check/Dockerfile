# syntax=docker/dockerfile:1
FROM python:3.14-alpine
LABEL org.opencontainers.image.title="DNS zone check" \
      org.opencontainers.image.description="Finds the mistakes in a DNS zone file, with line and column" \
      org.opencontainers.image.vendor="ArabyHost" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.url="https://arabyhost.com/en/tools/zone-file-checker/" \
      org.opencontainers.image.source="https://github.com/arabyhost/containers"
ADD https://github.com/arabyhost/dns-zone-check.git#1.0.2:dnszone /app/dnszone
WORKDIR /zones
ENV PYTHONPATH=/app PYTHONDONTWRITEBYTECODE=1
USER 65532:65532
ENTRYPOINT ["python", "-m", "dnszone"]
