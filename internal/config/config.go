package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"

	"gopkg.in/yaml.v3"
)

// Config is the root configuration struct
type Config struct {
	Server   ServerConfig   `yaml:"server"`
	Postgres PostgresConfig `yaml:"postgres"`
	Redis    RedisConfig    `yaml:"redis"`
	MinIO    MinIOConfig    `yaml:"minio"`
	Logs     LogsConfig     `yaml:"logs"`
}

// ServerConfig contains server-related settings
type ServerConfig struct {
	Host string     `yaml:"host"`
	Port int        `yaml:"port"`
	CORS CORSConfig `yaml:"cors"`
}

// CORSConfig contains CORS settings
type CORSConfig struct {
	AllowedOrigins []string `yaml:"allowed_origins"`
}

// LogsConfig contains log source settings
type LogsConfig struct {
	Files  []FileLogConfig   `yaml:"files"`
	Docker []DockerLogConfig `yaml:"docker"`
}

// FileLogConfig contains file tailing settings
type FileLogConfig struct {
	Path  string `yaml:"path"`
	Label string `yaml:"label"`
}

// DockerLogConfig contains docker log settings
type DockerLogConfig struct {
	Container string `yaml:"container"`
	Label     string `yaml:"label"`
}

// PostgresConfig contains PostgreSQL connection settings
type PostgresConfig struct {
	Enabled  bool   `yaml:"enabled"`
	Host     string `yaml:"host"`
	Port     int    `yaml:"port"`
	User     string `yaml:"user"`
	Password string `yaml:"password"`
	Database string `yaml:"database"`
	SSLMode  string `yaml:"ssl_mode"`
	URL      string `yaml:"url"`
}

// ConnectionString returns a PostgreSQL connection string
func (c *PostgresConfig) ConnectionString() string {
	if c.URL != "" {
		return c.URL
	}
	return fmt.Sprintf("postgres://%s:%s@%s:%d/%s?sslmode=%s",
		c.User, c.Password, c.Host, c.Port, c.Database, c.SSLMode)
}

// RedisConfig contains Redis connection settings
type RedisConfig struct {
	Enabled  bool   `yaml:"enabled"`
	Host     string `yaml:"host"`
	Port     int    `yaml:"port"`
	Password string `yaml:"password"`
	DB       int    `yaml:"db"`
	URL      string `yaml:"url"`
}

// Address returns the Redis address in host:port format
func (c *RedisConfig) Address() string {
	return fmt.Sprintf("%s:%d", c.Host, c.Port)
}

// MinIOConfig contains MinIO connection settings
type MinIOConfig struct {
	Enabled   bool   `yaml:"enabled"`
	Endpoint  string `yaml:"endpoint"`
	AccessKey string `yaml:"access_key"`
	SecretKey string `yaml:"secret_key"`
	UseSSL    bool   `yaml:"use_ssl"`
	Region    string `yaml:"region"`
}

// Default returns the default configuration
func Default() *Config {
	return &Config{
		Server: ServerConfig{
			Host: "0.0.0.0",
			Port: 8080,
			CORS: CORSConfig{
				AllowedOrigins: []string{
					"http://localhost:5173",
					"http://localhost:5174",
					"http://localhost:5175",
					"http://localhost:5176",
					"http://localhost:3000",
				},
			},
		},
		Postgres: PostgresConfig{
			Enabled:  true,
			Host:     "localhost",
			Port:     5432,
			User:     "postgres",
			Password: "postgres",
			Database: "postgres",
			SSLMode:  "disable",
		},
		Redis: RedisConfig{
			Enabled:  true,
			Host:     "localhost",
			Port:     6379,
			Password: "",
			DB:       0,
		},
		MinIO: MinIOConfig{
			Enabled:   true,
			Endpoint:  "localhost:9000",
			AccessKey: "minioadmin",
			SecretKey: "minioadmin",
			UseSSL:    false,
			Region:    "us-east-1",
		},
	}
}

// Load loads configuration from file and environment variables
func Load(configPath string) (*Config, error) {
	cfg := Default()

	// Try to load from file if path provided or default exists
	if configPath == "" {
		// Check for default config files
		defaultPaths := []string{"localstack.yaml", "localstack.yml"}
		for _, p := range defaultPaths {
			if _, err := os.Stat(p); err == nil {
				configPath = p
				break
			}
		}
	}

	if configPath != "" {
		if err := cfg.LoadFromFile(configPath); err != nil {
			return nil, fmt.Errorf("failed to load config from %s: %w", configPath, err)
		}
	}

	// Apply environment variable overrides
	cfg.ApplyEnvOverrides()

	return cfg, nil
}

// LoadFromFile loads configuration from a YAML file
func (c *Config) LoadFromFile(path string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return yaml.Unmarshal(data, c)
}

// ApplyEnvOverrides applies environment variable overrides
// Environment variables use LOCALSTACK_ prefix
func (c *Config) ApplyEnvOverrides() {
	// Server
	if v := os.Getenv("LOCALSTACK_SERVER_HOST"); v != "" {
		c.Server.Host = v
	}
	if v := os.Getenv("LOCALSTACK_SERVER_PORT"); v != "" {
		if port, err := strconv.Atoi(v); err == nil {
			c.Server.Port = port
		}
	}
	if v := os.Getenv("LOCALSTACK_CORS_ORIGINS"); v != "" {
		c.Server.CORS.AllowedOrigins = strings.Split(v, ",")
	}

	// Postgres
	if v := os.Getenv("LOCALSTACK_POSTGRES_ENABLED"); v != "" {
		c.Postgres.Enabled = v == "true" || v == "1"
	}
	if v := os.Getenv("LOCALSTACK_POSTGRES_HOST"); v != "" {
		c.Postgres.Host = v
	}
	if v := os.Getenv("LOCALSTACK_POSTGRES_PORT"); v != "" {
		if port, err := strconv.Atoi(v); err == nil {
			c.Postgres.Port = port
		}
	}
	if v := os.Getenv("LOCALSTACK_POSTGRES_USER"); v != "" {
		c.Postgres.User = v
	}
	if v := os.Getenv("LOCALSTACK_POSTGRES_PASSWORD"); v != "" {
		c.Postgres.Password = v
	}
	if v := os.Getenv("LOCALSTACK_POSTGRES_DATABASE"); v != "" {
		c.Postgres.Database = v
	}
	if v := os.Getenv("LOCALSTACK_POSTGRES_SSL_MODE"); v != "" {
		c.Postgres.SSLMode = v
	}
	if v := os.Getenv("LOCALSTACK_POSTGRES_URL"); v != "" {
		c.Postgres.URL = v
	}
	// Also check common env var names
	if v := os.Getenv("DATABASE_URL"); v != "" && c.Postgres.URL == "" {
		c.Postgres.URL = v
	}

	// Redis
	if v := os.Getenv("LOCALSTACK_REDIS_ENABLED"); v != "" {
		c.Redis.Enabled = v == "true" || v == "1"
	}
	if v := os.Getenv("LOCALSTACK_REDIS_HOST"); v != "" {
		c.Redis.Host = v
	}
	if v := os.Getenv("LOCALSTACK_REDIS_PORT"); v != "" {
		if port, err := strconv.Atoi(v); err == nil {
			c.Redis.Port = port
		}
	}
	if v := os.Getenv("LOCALSTACK_REDIS_PASSWORD"); v != "" {
		c.Redis.Password = v
	}
	if v := os.Getenv("LOCALSTACK_REDIS_DB"); v != "" {
		if db, err := strconv.Atoi(v); err == nil {
			c.Redis.DB = db
		}
	}
	if v := os.Getenv("LOCALSTACK_REDIS_URL"); v != "" {
		c.Redis.URL = v
	}
	// Also check common env var names
	if v := os.Getenv("REDIS_URL"); v != "" && c.Redis.URL == "" {
		c.Redis.URL = v
	}

	// MinIO
	if v := os.Getenv("LOCALSTACK_MINIO_ENABLED"); v != "" {
		c.MinIO.Enabled = v == "true" || v == "1"
	}
	if v := os.Getenv("LOCALSTACK_MINIO_ENDPOINT"); v != "" {
		c.MinIO.Endpoint = v
	}
	if v := os.Getenv("LOCALSTACK_MINIO_ACCESS_KEY"); v != "" {
		c.MinIO.AccessKey = v
	}
	if v := os.Getenv("LOCALSTACK_MINIO_SECRET_KEY"); v != "" {
		c.MinIO.SecretKey = v
	}
	if v := os.Getenv("LOCALSTACK_MINIO_USE_SSL"); v != "" {
		c.MinIO.UseSSL = v == "true" || v == "1"
	}
	if v := os.Getenv("LOCALSTACK_MINIO_REGION"); v != "" {
		c.MinIO.Region = v
	}
}
