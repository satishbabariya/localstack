# Stage 1: Build frontend
FROM node:20-alpine AS frontend-builder

WORKDIR /app/dashboard
COPY dashboard/package.json dashboard/pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile

COPY dashboard/ ./
RUN pnpm build

# Stage 2: Build backend
FROM golang:1.24-alpine AS backend-builder

WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .

# Copy frontend build output into cmd/server/dist for embedding
COPY --from=frontend-builder /app/dashboard/dist ./cmd/server/dist

RUN go build -tags embed -o localstack ./cmd/server

# Stage 3: Final runtime image
FROM alpine:latest

WORKDIR /root/
COPY --from=backend-builder /app/localstack .

EXPOSE 8080

CMD ["./localstack"]
