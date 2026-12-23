FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS build
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY go.mod *.go ./
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags='-s -w' -o /cpanel-deploy .

FROM alpine:3
LABEL org.opencontainers.image.source=https://github.com/arabyhost/cpanel-deploy
LABEL org.opencontainers.image.description="Deploy a built site to cPanel hosting from a CI pipeline, with an API token and no SSH"
LABEL org.opencontainers.image.licenses=MIT
COPY --from=build /cpanel-deploy /usr/local/bin/cpanel-deploy
ENTRYPOINT ["cpanel-deploy"]
