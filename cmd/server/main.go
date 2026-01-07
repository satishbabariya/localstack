package main

import (
	"context"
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
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	mgr := manager.New()

	// Auto-detect config
	detected := config.Detect()

	// Initialize providers
	pg := postgres.New()
	if detected.Postgres != "" {
		// Update connection string if needed
	}

	providersList := []provider.Provider{
		pg,
		redis.New(),
		minio.New(),
	}

	for _, p := range providersList {
		if err := p.Init(ctx); err != nil {
			return fmt.Errorf("failed to init provider %s: %w", p.Name(), err)
		}
		mgr.Register(p)
	}

	// Logs provider aggregates others
	logsProvider := logs.New(providersList)
	if err := logsProvider.Init(ctx); err != nil {
		return fmt.Errorf("failed to init logs provider: %w", err)
	}
	mgr.Register(logsProvider)

	mux := http.NewServeMux()

	// Register all provider handlers
	for _, p := range mgr.All() {
		p.RegisterHandlers(mux)
	}

	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		fmt.Fprintln(w, "OK")
	})

	corsHandler := cors.New(cors.Options{
		AllowedOrigins: []string{"http://localhost:5173", "http://localhost:3000", "http://localhost:5174", "http://localhost:5175", "http://localhost:5176"},
		AllowedMethods: []string{"GET", "POST", "OPTIONS"},
		AllowedHeaders: []string{"Content-Type", "Connect-Protocol-Version", "Authorization"},
		ExposedHeaders: []string{"Connect-Error-Code", "Connect-Error-Message"},
		MaxAge:         300,
	})

	srv := &http.Server{
		Addr:              ":8080",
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

	log.Println("Starting LocalStack on :8080")
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		return err
	}

	return nil
}
