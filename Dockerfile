# PurJam: one static Go binary (pure-Go SQLite, no CGO) in a small image.
# Build:  docker build -t purjam .
# Run:    docker run -p 8080:8080 -v purjam-data:/data --env-file .env purjam

FROM golang:1.27.5-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o /out/purjam .

FROM alpine:3.21
# ca-certificates: Google sign-in, S3/R2, SMTP and GIF search over TLS; tzdata: local times in logs
RUN apk add --no-cache ca-certificates tzdata \
 && adduser -D -H -u 10001 purjam \
 && mkdir -p /data /app/sounds && chown purjam:purjam /data
WORKDIR /app
COPY --from=build /out/purjam /app/purjam
COPY sounds/ /app/sounds/
USER purjam
ENV DATA=/data SOUNDS=/app/sounds GIN_MODE=release
EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD wget -qO- http://127.0.0.1:${PORT:-8080}/api/me >/dev/null || exit 1
ENTRYPOINT ["/app/purjam"]
