package config

import (
	"bufio"
	"os"
	"strings"
)

type DetectedConfig struct {
	Postgres string
	Redis    string
	MinIO    string
	Temporal string
	Vault    string
}

func Detect() *DetectedConfig {
	cfg := &DetectedConfig{}

	// 1. Check for .env files
	detectFromEnv(cfg)

	// 2. Check for docker-compose.yml (simplified detection)
	detectFromDocker(cfg)

	return cfg
}

func detectFromEnv(cfg *DetectedConfig) {
	paths := []string{".env", ".env.local", ".env.development"}
	for _, path := range paths {
		f, err := os.Open(path)
		if err != nil {
			continue
		}
		defer f.Close()

		scanner := bufio.NewScanner(f)
		for scanner.Scan() {
			line := scanner.Text()
			if strings.HasPrefix(line, "#") || !strings.Contains(line, "=") {
				continue
			}
			parts := strings.SplitN(line, "=", 2)
			key := strings.TrimSpace(parts[0])
			val := strings.TrimSpace(parts[1])

			switch key {
			case "DATABASE_URL", "POSTGRES_URL":
				if cfg.Postgres == "" {
					cfg.Postgres = val
				}
			case "REDIS_URL":
				if cfg.Redis == "" {
					cfg.Redis = val
				}
			case "MINIO_URL", "AWS_S3_ENDPOINT":
				if cfg.MinIO == "" {
					cfg.MinIO = val
				}
			}
		}
	}
}

func detectFromDocker(cfg *DetectedConfig) {
	paths := []string{"docker-compose.yml", "docker-compose.yaml"}
	for _, path := range paths {
		if _, err := os.Stat(path); err == nil {
			// In a real implementation, we would parse YAML.
			// For now, we'll just check if common service names appear.
			data, err := os.ReadFile(path)
			if err != nil {
				continue
			}
			content := string(data)
			if strings.Contains(content, "postgres:") && cfg.Postgres == "" {
				cfg.Postgres = "postgres://postgres:postgres@localhost:5432/postgres?sslmode=disable"
			}
			if strings.Contains(content, "redis:") && cfg.Redis == "" {
				cfg.Redis = "redis://localhost:6379"
			}
			if strings.Contains(content, "minio:") && cfg.MinIO == "" {
				cfg.MinIO = "http://localhost:9000"
			}
		}
	}
}
