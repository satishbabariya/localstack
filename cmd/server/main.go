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

	// Status endpoint returns available providers
	mux.HandleFunc("/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		status := map[string]interface{}{
			"postgres": map[string]interface{}{
				"enabled":   cfg.Postgres.Enabled,
				"connected": containsProvider(initializedProviders, "postgres"),
			},
			"redis": map[string]interface{}{
				"enabled":   cfg.Redis.Enabled,
				"connected": containsProvider(initializedProviders, "redis"),
			},
			"minio": map[string]interface{}{
				"enabled":   cfg.MinIO.Enabled,
				"connected": containsProvider(initializedProviders, "minio"),
			},
		}
		_ = json.NewEncoder(w).Encode(status)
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

// containsProvider checks if a provider with the given name is in the list
func containsProvider(providers []provider.Provider, name string) bool {
	for _, p := range providers {
		if p.Name() == name {
			return true
		}
	}
	return false
}
