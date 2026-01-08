package logs

import (
	"context"
	"log/slog"
	"net/http"
	"sync"

	connect "connectrpc.com/connect"
	logsv1 "github.com/localstack/localstack/gen/go/localstack/logs/v1"
	"github.com/localstack/localstack/gen/go/localstack/logs/v1/logsv1connect"
	"github.com/localstack/localstack/internal/provider"
)

type LogsProvider struct {
	mu        sync.RWMutex
	providers []provider.Provider
}

func New(providers []provider.Provider) *LogsProvider {
	return &LogsProvider{
		providers: providers,
	}
}

func (p *LogsProvider) Name() string {
	return "logs"
}

func (p *LogsProvider) Version() string {
	return "0.1.0"
}

func (p *LogsProvider) Init(ctx context.Context) error {
	return nil
}

func (p *LogsProvider) Shutdown(ctx context.Context) error {
	return nil
}

func (p *LogsProvider) Health(ctx context.Context) (*provider.HealthStatus, error) {
	return &provider.HealthStatus{
		Status: provider.StatusHealthy,
	}, nil
}

func (p *LogsProvider) RegisterHandlers(mux *http.ServeMux) {
	mux.Handle(logsv1connect.NewLogsServiceHandler(p))
}

func (p *LogsProvider) GetLogStream(ctx context.Context, req *logsv1.StreamLogsRequest) (<-chan *logsv1.LogEntry, error) {
	ch := make(chan *logsv1.LogEntry)
	// Aggregate but return a channel
	return ch, nil
}

func (p *LogsProvider) StreamLogs(ctx context.Context, req *connect.Request[logsv1.StreamLogsRequest], stream *connect.ServerStream[logsv1.LogEntry]) error {
	// Root log provider can stream all logs
	return p.streamAggregated(ctx, req.Msg, stream)
}

func (p *LogsProvider) QueryLogs(ctx context.Context, req *connect.Request[logsv1.QueryLogsRequest]) (*connect.Response[logsv1.QueryLogsResponse], error) {
	return connect.NewResponse(&logsv1.QueryLogsResponse{}), nil
}

func (p *LogsProvider) streamAggregated(ctx context.Context, req *logsv1.StreamLogsRequest, stream *connect.ServerStream[logsv1.LogEntry]) error {
	slog.Info("StreamLogs started", "follow", req.Follow)
	defer slog.Info("StreamLogs finished")

	// Aggregate logs from all providers
	var wg sync.WaitGroup
	combined := make(chan *logsv1.LogEntry)

	count := 0
	for _, pr := range p.providers {
		if pr.Name() == "logs" {
			continue
		}
		count++
		wg.Add(1)
		go func(pr provider.Provider) {
			defer wg.Done()
			ch, err := pr.GetLogStream(ctx, req)
			if err != nil {
				slog.Error("GetLogStream failed", "provider", pr.Name(), "error", err)
				return
			}
			for entry := range ch {
				select {
				case <-ctx.Done():
					return
				case combined <- entry:
				}
			}
		}(pr)
	}

	if count == 0 {
		slog.Warn("No providers available for logs")
		return nil
	}

	go func() {
		wg.Wait()
		close(combined)
	}()

	for entry := range combined {
		if err := stream.Send(entry); err != nil {
			slog.Error("Stream send failed", "error", err)
			return err
		}
	}

	return nil
}
