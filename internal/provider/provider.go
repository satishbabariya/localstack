package provider

import (
	"context"
	"net/http"
	"time"

	logsv1 "github.com/localstack/localstack/gen/go/localstack/logs/v1"
)

type Status int

const (
	StatusUnspecified Status = iota
	StatusHealthy
	StatusUnhealthy
	StatusUnknown
)

type HealthStatus struct {
	Status  Status
	Message string
	Latency time.Duration
}

type Provider interface {
	// Identity
	Name() string
	Version() string

	// Lifecycle
	Init(ctx context.Context) error
	Shutdown(ctx context.Context) error

	// Health
	Health(ctx context.Context) (*HealthStatus, error)

	// Connect-RPC handlers
	RegisterHandlers(mux *http.ServeMux)

	// Streaming logs
	GetLogStream(ctx context.Context, req *logsv1.StreamLogsRequest) (<-chan *logsv1.LogEntry, error)
}
