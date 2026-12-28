FROM golang:1.27-alpine AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
# A server with 2 GB of memory builds this and the site at the same time while readers use it. So
# only one package is compiled at a time, and an update compiles only what has changed.
RUN --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=linux go build -p 1 -trimpath -ldflags="-s -w" -o server ./cmd/server

FROM alpine:3.25
RUN apk --no-cache add ca-certificates tzdata \
    && adduser -D -u 10001 aetha \
    && mkdir -p /data/uploads && chown -R aetha /data
WORKDIR /app
COPY --from=builder /app/server .
USER aetha
ENV UPLOAD_DIR=/data/uploads
VOLUME /data/uploads
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
    CMD wget -T 4 -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1
ENTRYPOINT ["./server"]
