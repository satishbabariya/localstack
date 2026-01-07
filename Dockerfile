FROM golang:1.22-alpine AS builder

WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN go build -o localstack ./cmd/server

FROM alpine:latest

WORKDIR /root/
COPY --from=builder /app/localstack .

EXPOSE 8080

CMD ["./localstack"]
