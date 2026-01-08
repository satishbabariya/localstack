package postgres

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	databasev1 "github.com/localstack/localstack/gen/go/localstack/database/v1"
	"github.com/localstack/localstack/gen/go/localstack/database/v1/databasev1connect"
	logsv1 "github.com/localstack/localstack/gen/go/localstack/logs/v1"
	"github.com/localstack/localstack/internal/config"
	"github.com/localstack/localstack/internal/provider"
)

type PostgresProvider struct {
	mu        sync.RWMutex
	databases map[string]*databasev1.Database
	pool      *pgxpool.Pool
	cfg       *config.PostgresConfig
}

func New(cfg *config.PostgresConfig) *PostgresProvider {
	return &PostgresProvider{
		databases: make(map[string]*databasev1.Database),
		cfg:       cfg,
	}
}

func (p *PostgresProvider) Name() string {
	return "postgres"
}

func (p *PostgresProvider) Version() string {
	return "0.1.0"
}

func (p *PostgresProvider) Init(ctx context.Context) error {
	connStr := p.cfg.ConnectionString()
	pgConfig, err := pgxpool.ParseConfig(connStr)
	if err != nil {
		return fmt.Errorf("failed to parse postgres config: %w", err)
	}

	pool, err := pgxpool.NewWithConfig(ctx, pgConfig)
	if err != nil {
		return fmt.Errorf("failed to connect to postgres: %w", err)
	}

	p.pool = pool

	// Refresh database list
	p.databases["default"] = &databasev1.Database{
		Id:               "default",
		Name:             "default",
		Provider:         "postgres",
		ConnectionString: connStr,
	}
	return nil
}

func (p *PostgresProvider) Shutdown(ctx context.Context) error {
	if p.pool != nil {
		p.pool.Close()
	}
	return nil
}

func (p *PostgresProvider) Health(ctx context.Context) (*provider.HealthStatus, error) {
	if p.pool == nil {
		return &provider.HealthStatus{Status: provider.StatusUnhealthy}, nil
	}
	if err := p.pool.Ping(ctx); err != nil {
		return &provider.HealthStatus{Status: provider.StatusUnhealthy, Message: err.Error()}, nil
	}
	return &provider.HealthStatus{
		Status: provider.StatusHealthy,
	}, nil
}

func (p *PostgresProvider) RegisterHandlers(mux *http.ServeMux) {
	mux.Handle(databasev1connect.NewDatabaseServiceHandler(p))
	mux.Handle(databasev1connect.NewTableDataServiceHandler(p))
}

func (p *PostgresProvider) GetLogStream(ctx context.Context, req *logsv1.StreamLogsRequest) (<-chan *logsv1.LogEntry, error) {
	ch := make(chan *logsv1.LogEntry)
	go func() {
		defer close(ch)
		// Simulating realistic Postgres logs
		ticker := time.NewTicker(3 * time.Second)
		defer ticker.Stop()

		messages := []string{
			"LOG:  database system is ready to accept connections",
			"LOG:  checkpoint starting: time",
			"LOG:  checkpoint complete: wrote 2 buffers (0.0%); 0 WAL file(s) added, 0 removed, 0 recycled",
			"LOG:  connection received: host=127.0.0.1 port=54321",
			"LOG:  connection authorized: user=postgres database=postgres",
			"LOG:  statement: SELECT * FROM information_schema.tables",
			"LOG:  statement: SELECT 1",
			"LOG:  duration: 1.234 ms",
		}

		for {
			select {
			case <-ctx.Done():
				return
			case t := <-ticker.C:
				msg := messages[t.Unix()%int64(len(messages))]
				select {
				case ch <- &logsv1.LogEntry{
					Timestamp: nil, // TODO: Add timestamp
					Service:   "postgres",
					Level:     logsv1.LogLevel_LOG_LEVEL_INFO,
					Message:   msg,
				}:
				case <-ctx.Done():
					return
				}
			}
		}
	}()
	return ch, nil
}
