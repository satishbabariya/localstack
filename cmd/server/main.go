package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/localstack/localstack/internal/config"
	"github.com/localstack/localstack/internal/manager"
	"github.com/localstack/localstack/internal/provider"
	"github.com/localstack/localstack/internal/provider/logs"
	"github.com/localstack/localstack/internal/provider/minio"
	"github.com/localstack/localstack/internal/provider/postgres"
	"github.com/localstack/localstack/internal/provider/pubsub"
	"github.com/localstack/localstack/internal/provider/queue"
	redisProvider "github.com/localstack/localstack/internal/provider/redis"
	goredis "github.com/redis/go-redis/v9"
	"github.com/rs/cors"
	"golang.org/x/net/http2"
	"golang.org/x/net/http2/h2c"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	// Parse flags
	configPath := flag.String("config", "", "Path to config file (default: localstack.yaml)")
	flag.Parse()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// Load configuration
	cfg, err := config.Load(*configPath)
	if err != nil {
		return fmt.Errorf("failed to load config: %w", err)
	}

	mgr := manager.New()

	// Configure structured logging
	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))
	slog.SetDefault(logger)

	// Configure Redis Logger
	goredis.SetLogger(&RedisLogger{logger: logger})

	// Initialize providers based on config
	var providersList []provider.Provider
	var initializedProviders []provider.Provider

	if cfg.Postgres.Enabled {
		pg := postgres.New(&cfg.Postgres)
		providersList = append(providersList, pg)
	} else {
		slog.Info("PostgreSQL provider is disabled")
	}

	if cfg.Redis.Enabled {
		rd := redisProvider.New(&cfg.Redis)
		providersList = append(providersList, rd)

		// Queue provider depends on Redis
		qp := queue.New(rd)
		providersList = append(providersList, qp)

		// Pub/Sub provider depends on Redis
		ps := pubsub.New(rd)
		providersList = append(providersList, ps)
	} else {
		slog.Info("Redis provider is disabled")
	}

	if cfg.MinIO.Enabled {
		mn := minio.New(&cfg.MinIO)
		providersList = append(providersList, mn)
	} else {
		slog.Info("MinIO provider is disabled")
	}

	// Initialize each provider - continue on failure with warning
	for _, p := range providersList {
		if err := p.Init(ctx); err != nil {
			slog.Warn("Failed to init provider", "provider", p.Name(), "error", err)
			continue
		}
		initializedProviders = append(initializedProviders, p)
		mgr.Register(p)
		slog.Info("Initialized provider", "provider", p.Name())
	}

	if len(initializedProviders) == 0 {
		slog.Warn("No providers were successfully initialized")
	}

	// Aggregated Logs Provider (must be initialized last to wrap others)
	logsProvider := logs.New(initializedProviders, cfg)
	if err := logsProvider.Init(ctx); err != nil {
		slog.Warn("Failed to init logs provider", "error", err)
	} else {
		mgr.Register(logsProvider)
		initializedProviders = append(initializedProviders, logsProvider)
	}

	mux := http.NewServeMux()

	// Register all provider handlers
	for _, p := range mgr.All() {
		p.RegisterHandlers(mux)
	}

	// Serve embedded frontend if enabled
	frontendFS, err := getFrontendFS()
	if err != nil {
		slog.Error("Failed to get frontend FS", "error", err)
	} else if frontendFS != nil {
		fileServer := http.FileServer(http.FS(frontendFS))
		mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			// Check if file exists in FS
			f, err := frontendFS.Open(strings.TrimPrefix(r.URL.Path, "/"))
			if err == nil {
				defer f.Close()
				stat, _ := f.Stat()
				if !stat.IsDir() {
					fileServer.ServeHTTP(w, r)
					return
				}
			}
			// Fallback to index.html for SPA routing
			r.URL.Path = "/"
			fileServer.ServeHTTP(w, r)
		})
	}

	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		fmt.Fprintln(w, "OK")
	})

	// Helper functions to get status map
	getStatus := func() map[string]interface{} {
		return map[string]interface{}{
			"postgres": map[string]interface{}{
				"enabled":   cfg.Postgres.Enabled,
				"connected": checkProviderConnection(initializedProviders, "postgres", context.Background()),
			},
			"redis": map[string]interface{}{
				"enabled":   cfg.Redis.Enabled,
				"connected": checkProviderConnection(initializedProviders, "redis", context.Background()),
			},
			"minio": map[string]interface{}{
				"enabled":   cfg.MinIO.Enabled,
				"connected": checkProviderConnection(initializedProviders, "minio", context.Background()),
			},
			"queue": map[string]interface{}{
				"enabled":   cfg.Redis.Enabled,
				"connected": checkProviderConnection(initializedProviders, "queue", context.Background()),
			},
			"pubsub": map[string]interface{}{
				"enabled":   cfg.Redis.Enabled,
				"connected": checkProviderConnection(initializedProviders, "pubsub", context.Background()),
			},
		}
	}

	// Status endpoint returns available providers (polling)
	mux.HandleFunc("/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(getStatus())
	})

	// Status stream (SSE)
	mux.HandleFunc("/status/stream", func(w http.ResponseWriter, r *http.Request) {
		slog.Info("SSE Client connected", "remote_addr", r.RemoteAddr, "path", "/status/stream")
		defer slog.Info("SSE Client disconnected", "remote_addr", r.RemoteAddr, "path", "/status/stream")

		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")
		w.Header().Set("Access-Control-Allow-Origin", "*")

		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()

		// Send initial status
		initBytes, _ := json.Marshal(getStatus())
		fmt.Fprintf(w, "data: %s\n\n", initBytes)
		if f, ok := w.(http.Flusher); ok {
			f.Flush()
		}

		for {
			select {
			case <-r.Context().Done():
				return
			case <-ticker.C:
				status := getStatus()
				bytes, _ := json.Marshal(status)
				fmt.Fprintf(w, "data: %s\n\n", bytes)
				if f, ok := w.(http.Flusher); ok {
					f.Flush()
				}
			}
		}
	})

	corsHandler := cors.New(cors.Options{
		AllowedOrigins: cfg.Server.CORS.AllowedOrigins,
		AllowedMethods: []string{"GET", "POST", "OPTIONS"},
		AllowedHeaders: []string{"Content-Type", "Connect-Protocol-Version", "Authorization"},
		ExposedHeaders: []string{"Connect-Error-Code", "Connect-Error-Message"},
		MaxAge:         300,
	})

	addr := fmt.Sprintf("%s:%d", cfg.Server.Host, cfg.Server.Port)
	srv := &http.Server{
		Addr:              addr,
		Handler:           h2c.NewHandler(loggingMiddleware(corsHandler.Handler(mux)), &http2.Server{}),
		ReadHeaderTimeout: time.Second * 10,
	}

	go func() {
		<-ctx.Done()
		slog.Info("Shutting down...")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()

		for _, p := range mgr.All() {
			if err := p.Shutdown(shutdownCtx); err != nil {
				slog.Error("Error shutting down provider", "provider", p.Name(), "error", err)
			}
		}

		if err := srv.Shutdown(shutdownCtx); err != nil {
			slog.Error("Server shutdown error", "error", err)
		}
	}()

	slog.Info("Starting LocalStack", "addr", addr)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		return err
	}

	return nil
}

// loggingMiddleware logs HTTP requests
func loggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		ww := &responseWriter{ResponseWriter: w, code: http.StatusOK}
		next.ServeHTTP(ww, r)

		// Don't log /status polls excessively if needed, but for now log everything
		// Filter out /status/stream heartbeats if they become too noisy?
		// Actually /status/stream is one long request, so it logs on finish (cancel).
		// /status polls will be logged.

		slog.Info("Request handled",
			"method", r.Method,
			"path", r.URL.Path,
			"status", ww.code,
			"duration", time.Since(start),
			"remote_addr", r.RemoteAddr,
			"user_agent", r.UserAgent(),
		)
	})
}

type responseWriter struct {
	http.ResponseWriter
	code int
}

func (w *responseWriter) WriteHeader(code int) {
	w.code = code
	w.ResponseWriter.WriteHeader(code)
}

func (w *responseWriter) Flush() {
	if f, ok := w.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

// checkProviderConnection checks if a provider with the given name is healthy
func checkProviderConnection(providers []provider.Provider, name string, ctx context.Context) bool {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()

	for _, p := range providers {
		if p.Name() == name {
			status, err := p.Health(ctx)
			if err != nil {
				return false
			}
			return status.Status == provider.StatusHealthy
		}
	}
	return false
}

type RedisLogger struct {
	logger *slog.Logger
}

func (l *RedisLogger) Printf(ctx context.Context, format string, v ...interface{}) {
	l.logger.InfoContext(ctx, fmt.Sprintf(format, v...))
}
