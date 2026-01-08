.PHONY: all frontend backend clean

# Default release build
all: frontend backend

# Build frontend using pnpm
frontend:
	@echo "Building frontend..."
	cd dashboard && pnpm install && pnpm build

# Build backend with embedded frontend
backend:
	@echo "Copying frontend assets..."
	rm -rf cmd/server/dist
	mkdir -p cmd/server/dist
	cp -r dashboard/dist/* cmd/server/dist/
	@echo "Building backend..."
	go build -tags embed -o localstack ./cmd/server

# Clean build artifacts
clean:
	rm -rf dashboard/dist
	rm -rf cmd/server/dist
	rm -f localstack
