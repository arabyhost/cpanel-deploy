FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS build
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY go.mod *.go ./
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags='-s -w' -o /cpanel-deploy .

FROM alpine:3
LABEL org.opencontainers.image.source=https://github.com/arabyhost/cpanel-deploy
LABEL org.opencontainers.image.description="Deploy a built site to cPanel hosting from a CI pipeline, with an API token and no SSH"
LABEL org.opencontainers.image.licenses=MIT
LABEL org.opencontainers.image.title=cpanel-deploy
LABEL org.opencontainers.image.vendor=ArabyHost
LABEL org.opencontainers.image.url=https://arabyhost.com/en/guides/deploy-from-github/
LABEL org.opencontainers.image.documentation=https://arabyhost.com/en/guides/deploy-from-github/
LABEL io.artifacthub.package.readme-url=https://raw.githubusercontent.com/arabyhost/cpanel-deploy/main/README.md
LABEL io.artifacthub.package.logo-url=https://arabyhost.com/icon-512.png
LABEL io.artifacthub.package.category=integration-delivery
LABEL io.artifacthub.package.license=MIT
LABEL io.artifacthub.package.keywords=cpanel,deploy,ci-cd,shared-hosting,web-hosting
LABEL io.artifacthub.package.maintainers='[{"name":"ArabyHost","email":"support@arabyhost.com"}]'
COPY --from=build /cpanel-deploy /usr/local/bin/cpanel-deploy
ENTRYPOINT ["cpanel-deploy"]
