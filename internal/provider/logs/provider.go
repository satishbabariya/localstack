package logs

import (
	"bufio"
	"context"
	"io"
	"log/slog"
	"net/http"
	"os/exec"
	"strings"
	"sync"
	"time"

	connect "connectrpc.com/connect"
	logsv1 "github.com/localstack/localstack/gen/go/localstack/logs/v1"
	"github.com/localstack/localstack/gen/go/localstack/logs/v1/logsv1connect"
	"github.com/localstack/localstack/internal/config"
	"github.com/localstack/localstack/internal/provider"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type LogsProvider struct {
	mu        sync.RWMutex
	providers []provider.Provider
	cfg       *config.Config
}

func New(providers []provider.Provider, cfg *config.Config) *LogsProvider {
	return &LogsProvider{
		providers: providers,
		cfg:       cfg,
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

	// Aggregate logs from all providers and configured sources
	var wg sync.WaitGroup
	combined := make(chan *logsv1.LogEntry)

	count := 0

	// 1. Providers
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

	// 2. File Logs
	if p.cfg != nil {
		for _, fileCfg := range p.cfg.Logs.Files {
			count++
			wg.Add(1)
			go func(path, label string) {
				defer wg.Done()
				p.tailCommand(ctx, "tail", []string{"-F", path}, label, combined)
			}(fileCfg.Path, fileCfg.Label)
		}

		// 3. Docker Logs
		for _, dockerCfg := range p.cfg.Logs.Docker {
			count++
			wg.Add(1)
			go func(container, label string) {
				defer wg.Done()
				// Add --timestamps (-t) to get log time
				p.tailCommand(ctx, "docker", []string{"logs", "--follow", "--tail", "50", "-t", container}, label, combined)
			}(dockerCfg.Container, dockerCfg.Label)
		}
	}

	if count == 0 {
		slog.Warn("No log sources available")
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

func (p *LogsProvider) tailCommand(ctx context.Context, cmdName string, args []string, label string, ch chan<- *logsv1.LogEntry) {
	slog.Info("Starting log tail", "cmd", cmdName, "args", args, "label", label)

	cmd := exec.CommandContext(ctx, cmdName, args...)

	stdout, err := cmd.StdoutPipe()
	if err != nil {
		slog.Error("Failed to get stdout pipe", "error", err, "label", label)
		return
	}

	stderr, err := cmd.StderrPipe()
	if err != nil {
		slog.Error("Failed to get stderr pipe", "error", err, "label", label)
		return
	}

	if err := cmd.Start(); err != nil {
		slog.Error("Failed to start command", "error", err, "label", label)
		return
	}

	defer func() {
		// Kill process if context is cancelled
		if cmd.Process != nil {
			cmd.Process.Kill()
		}
		cmd.Wait()
	}()

	var wg sync.WaitGroup
	wg.Add(2)

	// Scan Stdout (Default INFO)
	go p.scanStream(ctx, stdout, label, logsv1.LogLevel_LOG_LEVEL_INFO, ch, &wg)

	// Scan Stderr (Default ERROR)
	go p.scanStream(ctx, stderr, label, logsv1.LogLevel_LOG_LEVEL_ERROR, ch, &wg)

	wg.Wait()
}

func (p *LogsProvider) scanStream(ctx context.Context, r io.Reader, label string, defaultLevel logsv1.LogLevel, ch chan<- *logsv1.LogEntry, wg *sync.WaitGroup) {
	defer wg.Done()
	scanner := bufio.NewScanner(r)
	for scanner.Scan() {
		line := scanner.Text()

		ts, level, msg := p.parseLogLine(line, defaultLevel)

		select {
		case <-ctx.Done():
			return
		case ch <- &logsv1.LogEntry{
			Service:   label,
			Level:     level,
			Message:   msg,
			Timestamp: ts,
		}:
		}
	}
	if err := scanner.Err(); err != nil && err != io.EOF {
		slog.Error("Scanner error", "error", err, "label", label)
	}
}

func (p *LogsProvider) parseLogLine(line string, defaultLevel logsv1.LogLevel) (*timestamppb.Timestamp, logsv1.LogLevel, string) {
	var ts *timestamppb.Timestamp
	msg := line

	// Attempt to parse RFC3339Nano timestamp at the beginning (Docker -t format)
	// Format: 2006-01-02T15:04:05.999999999Z Message
	parts := strings.SplitN(line, " ", 2)
	if len(parts) > 0 {
		if parsedTime, err := time.Parse(time.RFC3339Nano, parts[0]); err == nil {
			ts = timestamppb.New(parsedTime)
			if len(parts) > 1 {
				msg = parts[1]
			} else {
				msg = ""
			}
		}
	}

	// Heuristic Level Detection
	// If message explicitly contains trace words, override default level
	upperMsg := strings.ToUpper(msg)
	if strings.Contains(upperMsg, "ERROR") || strings.Contains(upperMsg, "ERR]") || strings.Contains(upperMsg, "[ERR]") {
		defaultLevel = logsv1.LogLevel_LOG_LEVEL_ERROR
	} else if strings.Contains(upperMsg, "WARN") || strings.Contains(upperMsg, "WRN]") {
		defaultLevel = logsv1.LogLevel_LOG_LEVEL_WARN
	}

	if ts == nil {
		ts = timestamppb.Now()
	}

	return ts, defaultLevel, msg
}
