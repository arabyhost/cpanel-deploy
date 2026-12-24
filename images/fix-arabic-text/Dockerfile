# syntax=docker/dockerfile:1
FROM node:24-alpine
LABEL org.opencontainers.image.title="fix-arabic-text" \
      org.opencontainers.image.description="Arabic text that shows as symbols, turned back into letters" \
      org.opencontainers.image.vendor="ArabyHost" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.url="https://arabyhost.com/en/tools/fix-arabic-text/" \
      org.opencontainers.image.source="https://github.com/arabyhost/containers"
ADD https://github.com/arabyhost/fix-arabic-text.git#1.1.0 /app
WORKDIR /files
USER node
ENTRYPOINT ["node", "/app/cli.js"]
