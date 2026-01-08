package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/localstack/localstack/internal/config"
	"github.com/localstack/localstack/internal/manager"
	"github.com/localstack/localstack/internal/provider"
	"github.com/localstack/localstack/internal/provider/logs"
	"github.com/localstack/localstack/internal/provider/minio"
	"github.com/localstack/localstack/internal/provider/postgres"
	"github.com/localstack/localstack/internal/provider/redis"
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

	// Initialize providers based on config
	var providersList []provider.Provider
	var initializedProviders []provider.Provider

	if cfg.Postgres.Enabled {
		pg := postgres.New(&cfg.Postgres)
		providersList = append(providersList, pg)
	} else {
		log.Println("PostgreSQL provider is disabled")
	}

	if cfg.Redis.Enabled {
		rd := redis.New(&cfg.Redis)
		providersList = append(providersList, rd)
	} else {
		log.Println("Redis provider is disabled")
	}

	if cfg.MinIO.Enabled {
		mn := minio.New(&cfg.MinIO)
		providersList = append(providersList, mn)
	} else {
		log.Println("MinIO provider is disabled")
	}

	// Initialize each provider - continue on failure with warning
	for _, p := range providersList {
		if err := p.Init(ctx); err != nil {
			log.Printf("WARNING: Failed to init provider %s: %v (continuing without it)", p.Name(), err)
			continue
		}
		initializedProviders = append(initializedProviders, p)
		mgr.Register(p)
		log.Printf("Initialized provider: %s", p.Name())
	}

	if len(initializedProviders) == 0 {
		log.Println("WARNING: No providers were successfully initialized")
	}

	// Logs provider aggregates others
	logsProvider := logs.New(initializedProviders)
	if err := logsProvider.Init(ctx); err != nil {
		log.Printf("WARNING: Failed to init logs provider: %v", err)
	} else {
		mgr.Register(logsProvider)
	}

	mux := http.NewServeMux()

	// Register all provider handlers
	for _, p := range mgr.All() {
		p.RegisterHandlers(mux)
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
		}
	}

	// Status endpoint returns available providers (polling)
	mux.HandleFunc("/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(getStatus())
	})

	// Status stream (SSE)
	mux.HandleFunc("/status/stream", func(w http.ResponseWriter, r *http.Request) {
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
		Handler:           h2c.NewHandler(corsHandler.Handler(mux), &http2.Server{}),
		ReadHeaderTimeout: time.Second * 10,
	}

	go func() {
		<-ctx.Done()
		log.Println("Shutting down...")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()

		for _, p := range mgr.All() {
			if err := p.Shutdown(shutdownCtx); err != nil {
				log.Printf("Error shutting down provider %s: %v", p.Name(), err)
			}
		}

		if err := srv.Shutdown(shutdownCtx); err != nil {
			log.Printf("Server shutdown error: %v", err)
		}
	}()

	log.Printf("Starting LocalStack on %s", addr)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		return err
	}

	return nil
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
