package redis

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"

	connect "connectrpc.com/connect"
	kvv1 "github.com/localstack/localstack/gen/go/localstack/kv/v1"
	"github.com/localstack/localstack/gen/go/localstack/kv/v1/kvv1connect"
	logsv1 "github.com/localstack/localstack/gen/go/localstack/logs/v1"
	"github.com/localstack/localstack/internal/config"
	"github.com/localstack/localstack/internal/provider"
	"github.com/redis/go-redis/v9"
)

type RedisProvider struct {
	mu     sync.RWMutex
	client *redis.Client
	cfg    *config.RedisConfig
}

func New(cfg *config.RedisConfig) *RedisProvider {
	return &RedisProvider{
		cfg: cfg,
	}
}

func (p *RedisProvider) Name() string {
	return "redis"
}

func (p *RedisProvider) Version() string {
	return "0.1.0"
}

func (p *RedisProvider) Init(ctx context.Context) error {
	opts := &redis.Options{
		Addr:     p.cfg.Address(),
		Password: p.cfg.Password,
		DB:       p.cfg.DB,
	}

	// If URL is provided, parse it instead
	if p.cfg.URL != "" {
		parsed, err := redis.ParseURL(p.cfg.URL)
		if err != nil {
			return fmt.Errorf("failed to parse redis URL: %w", err)
		}
		opts = parsed
	}

	p.client = redis.NewClient(opts)
	return p.client.Ping(ctx).Err()
}

func (p *RedisProvider) Shutdown(ctx context.Context) error {
	if p.client != nil {
		return p.client.Close()
	}
	return nil
}

func (p *RedisProvider) Health(ctx context.Context) (*provider.HealthStatus, error) {
	if p.client == nil {
		return &provider.HealthStatus{Status: provider.StatusUnhealthy}, nil
	}
	if err := p.client.Ping(ctx).Err(); err != nil {
		return &provider.HealthStatus{Status: provider.StatusUnhealthy, Message: err.Error()}, nil
	}
	return &provider.HealthStatus{Status: provider.StatusHealthy}, nil
}

func (p *RedisProvider) RegisterHandlers(mux *http.ServeMux) {
	mux.Handle(kvv1connect.NewKVServiceHandler(p))
}

func (p *RedisProvider) GetLogStream(ctx context.Context, req *logsv1.StreamLogsRequest) (<-chan *logsv1.LogEntry, error) {
	ch := make(chan *logsv1.LogEntry)
	go func() {
		defer close(ch)
		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()

		ops := []string{"GET", "SET", "DEL", "EXISTS", "INCR"}
		keys := []string{"session:123", "cache:user:1", "counter:visits", "config:theme", "task:queue"}

		for {
			select {
			case <-ctx.Done():
				return
			case t := <-ticker.C:
				op := ops[t.Unix()%int64(len(ops))]
				key := keys[t.Unix()%int64(len(keys))]
				msg := fmt.Sprintf("%s %s", op, key)

				select {
				case ch <- &logsv1.LogEntry{
					Service: "redis",
					Level:   logsv1.LogLevel_LOG_LEVEL_INFO,
					Message: msg,
				}:
				case <-ctx.Done():
					return
				}
			}
		}
	}()
	return ch, nil
}

// KVServiceHandler implementation

func (p *RedisProvider) ListNamespaces(ctx context.Context, req *connect.Request[kvv1.ListNamespacesRequest]) (*connect.Response[kvv1.ListNamespacesResponse], error) {
	return connect.NewResponse(&kvv1.ListNamespacesResponse{
		Namespaces: []*kvv1.Namespace{
			{Name: "default", Provider: "redis"},
		},
	}), nil
}

func (p *RedisProvider) CreateNamespace(ctx context.Context, req *connect.Request[kvv1.CreateNamespaceRequest]) (*connect.Response[kvv1.Namespace], error) {
	return connect.NewResponse(&kvv1.Namespace{
		Name:     req.Msg.Name,
		Provider: "redis",
	}), nil
}

func (p *RedisProvider) DeleteNamespace(ctx context.Context, req *connect.Request[kvv1.DeleteNamespaceRequest]) (*connect.Response[kvv1.DeleteNamespaceResponse], error) {
	return connect.NewResponse(&kvv1.DeleteNamespaceResponse{}), nil
}

func (p *RedisProvider) ListKeys(ctx context.Context, req *connect.Request[kvv1.ListKeysRequest]) (*connect.Response[kvv1.ListKeysResponse], error) {
	keys, err := p.client.Keys(ctx, "*").Result()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&kvv1.ListKeysResponse{
		Keys: keys,
	}), nil
}

func (p *RedisProvider) GetKey(ctx context.Context, req *connect.Request[kvv1.GetKeyRequest]) (*connect.Response[kvv1.KeyValue], error) {
	val, err := p.client.Get(ctx, req.Msg.Key).Result()
	if err == redis.Nil {
		return nil, connect.NewError(connect.CodeNotFound, fmt.Errorf("key not found"))
	} else if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&kvv1.KeyValue{
		Key:   req.Msg.Key,
		Value: []byte(val),
	}), nil
}

func (p *RedisProvider) SetKey(ctx context.Context, req *connect.Request[kvv1.SetKeyRequest]) (*connect.Response[kvv1.KeyValue], error) {
	var ttl time.Duration
	if req.Msg.TtlSeconds != nil && *req.Msg.TtlSeconds > 0 {
		ttl = time.Duration(*req.Msg.TtlSeconds) * time.Second
	}

	err := p.client.Set(ctx, req.Msg.Key, req.Msg.Value, ttl).Err()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&kvv1.KeyValue{
		Key:   req.Msg.Key,
		Value: req.Msg.Value,
	}), nil
}

func (p *RedisProvider) DeleteKey(ctx context.Context, req *connect.Request[kvv1.DeleteKeyRequest]) (*connect.Response[kvv1.DeleteKeyResponse], error) {
	err := p.client.Del(ctx, req.Msg.Key).Err()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&kvv1.DeleteKeyResponse{}), nil
}
