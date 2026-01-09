package pubsub

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"connectrpc.com/connect"
	logsv1 "github.com/localstack/localstack/gen/go/localstack/logs/v1"
	pubsubv1 "github.com/localstack/localstack/gen/go/localstack/pubsub/v1"
	"github.com/localstack/localstack/gen/go/localstack/pubsub/v1/pubsubv1connect"
	"github.com/localstack/localstack/internal/provider"
	redisProvider "github.com/localstack/localstack/internal/provider/redis"
	"github.com/redis/go-redis/v9"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// PubSubProvider implements the pub/sub provider using Redis Streams
type PubSubProvider struct {
	redis         *redis.Client
	redisProvider *redisProvider.RedisProvider
}

// New creates a new PubSubProvider
func New(redisProvider *redisProvider.RedisProvider) *PubSubProvider {
	return &PubSubProvider{
		redisProvider: redisProvider,
	}
}

// Name returns the provider name
func (p *PubSubProvider) Name() string {
	return "pubsub"
}

// Version returns the provider version
func (p *PubSubProvider) Version() string {
	return "1.0.0"
}

// Init initializes the provider
func (p *PubSubProvider) Init(ctx context.Context) error {
	if p.redisProvider == nil {
		return fmt.Errorf("pubsub provider requires redis provider")
	}

	// Get Redis client from redis provider
	p.redis = p.redisProvider.Client()
	if p.redis == nil {
		return fmt.Errorf("redis client is nil")
	}

	// Test connection
	if err := p.redis.Ping(ctx).Err(); err != nil {
		return fmt.Errorf("redis ping failed: %w", err)
	}

	slog.Info("PubSub provider initialized", "backend", "redis-streams")
	return nil
}

// Health returns the provider health status
func (p *PubSubProvider) Health(ctx context.Context) (*provider.HealthStatus, error) {
	err := p.redis.Ping(ctx).Err()
	if err != nil {
		return &provider.HealthStatus{
			Status:  provider.StatusUnhealthy,
			Message: err.Error(),
		}, nil
	}
	return &provider.HealthStatus{
		Status: provider.StatusHealthy,
	}, nil
}

// Shutdown gracefully shuts down the provider
func (p *PubSubProvider) Shutdown(ctx context.Context) error {
	// Redis client is owned by redis provider, nothing to shutdown
	return nil
}

// RegisterHandlers registers the HTTP handlers
func (p *PubSubProvider) RegisterHandlers(mux *http.ServeMux) {
	path, handler := pubsubv1connect.NewPubSubServiceHandler(p)
	mux.Handle(path, handler)
	slog.Info("PubSub handlers registered", "path", path)
}

// GetLogStream returns the log stream for this provider (not applicable for pub/sub)
func (p *PubSubProvider) GetLogStream(ctx context.Context, req *logsv1.StreamLogsRequest) (<-chan *logsv1.LogEntry, error) {
	return nil, nil
}

// ============================================================================
// Topics
// ============================================================================

func (p *PubSubProvider) ListTopics(ctx context.Context, req *connect.Request[pubsubv1.ListTopicsRequest]) (*connect.Response[pubsubv1.ListTopicsResponse], error) {
	// Use SCAN to find all stream keys
	var topics []*pubsubv1.Topic
	iter := p.redis.Scan(ctx, 0, "pubsub:*", 0).Iterator()
	for iter.Next(ctx) {
		key := iter.Val()
		topicName := key[7:] // Remove "pubsub:" prefix

		// Get stream info
		info, err := p.redis.XInfoStream(ctx, key).Result()
		if err != nil {
			continue
		}

		// Get consumer groups count
		groupsInfo, _ := p.redis.XInfoGroups(ctx, key).Result()

		topics = append(topics, &pubsubv1.Topic{
			Name:          topicName,
			MessageCount:  info.Length,
			ConsumerCount: int32(len(groupsInfo)),
		})
	}

	return connect.NewResponse(&pubsubv1.ListTopicsResponse{
		Topics: topics,
	}), nil
}

func (p *PubSubProvider) CreateTopic(ctx context.Context, req *connect.Request[pubsubv1.CreateTopicRequest]) (*connect.Response[pubsubv1.Topic], error) {
	if req.Msg.Name == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, fmt.Errorf("topic name is required"))
	}

	key := "pubsub:" + req.Msg.Name

	// Check if stream already exists
	exists, err := p.redis.Exists(ctx, key).Result()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	if exists > 0 {
		return nil, connect.NewError(connect.CodeAlreadyExists, fmt.Errorf("topic already exists"))
	}

	// Create stream by adding a dummy message and deleting it
	// This ensures the stream exists
	id, err := p.redis.XAdd(ctx, &redis.XAddArgs{
		Stream: key,
		Values: map[string]interface{}{
			"_init": "true",
		},
	}).Result()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	// Delete the init message
	p.redis.XDel(ctx, key, id)

	return connect.NewResponse(&pubsubv1.Topic{
		Name:          req.Msg.Name,
		MessageCount:  0,
		ConsumerCount: 0,
		CreatedAt:     timestamppb.Now(),
	}), nil
}

func (p *PubSubProvider) DeleteTopic(ctx context.Context, req *connect.Request[pubsubv1.DeleteTopicRequest]) (*connect.Response[pubsubv1.DeleteTopicResponse], error) {
	key := "pubsub:" + req.Msg.Name

	// Delete the stream
	if err := p.redis.Del(ctx, key).Err(); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&pubsubv1.DeleteTopicResponse{}), nil
}

func (p *PubSubProvider) GetTopicInfo(ctx context.Context, req *connect.Request[pubsubv1.GetTopicInfoRequest]) (*connect.Response[pubsubv1.TopicInfo], error) {
	key := "pubsub:" + req.Msg.Topic

	// Get stream info
	info, err := p.redis.XInfoStream(ctx, key).Result()
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, err)
	}

	// Get consumer groups
	var groups []*pubsubv1.ConsumerGroup
	groupsInfo, err := p.redis.XInfoGroups(ctx, key).Result()
	if err == nil {
		for _, group := range groupsInfo {
			groups = append(groups, &pubsubv1.ConsumerGroup{
				Name:            group.Name,
				Topic:           req.Msg.Topic,
				ConsumerCount:   int32(group.Consumers),
				PendingMessages: group.Pending,
			})
		}
	}

	return connect.NewResponse(&pubsubv1.TopicInfo{
		Topic: &pubsubv1.Topic{
			Name:          req.Msg.Topic,
			MessageCount:  info.Length,
			ConsumerCount: int32(len(groupsInfo)),
		},
		TotalMessages:  info.Length,
		ConsumerGroups: groups,
	}), nil
}

// ============================================================================
// Publishing
// ============================================================================

func (p *PubSubProvider) Publish(ctx context.Context, req *connect.Request[pubsubv1.PublishRequest]) (*connect.Response[pubsubv1.PublishResponse], error) {
	key := "pubsub:" + req.Msg.Topic

	// Add message to stream
	headersBytes, _ := json.Marshal(req.Msg.Headers)
	id, err := p.redis.XAdd(ctx, &redis.XAddArgs{
		Stream: key,
		Values: map[string]interface{}{
			"data":    req.Msg.Data,
			"headers": headersBytes,
		},
	}).Result()

	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&pubsubv1.PublishResponse{
		MessageId: id,
	}), nil
}

func (p *PubSubProvider) PublishBatch(ctx context.Context, req *connect.Request[pubsubv1.PublishBatchRequest]) (*connect.Response[pubsubv1.PublishBatchResponse], error) {
	key := "pubsub:" + req.Msg.Topic

	var ids []string
	for _, msg := range req.Msg.Messages {
		headersBytes, _ := json.Marshal(msg.Headers)
		id, err := p.redis.XAdd(ctx, &redis.XAddArgs{
			Stream: key,
			Values: map[string]interface{}{
				"data":    msg.Data,
				"headers": headersBytes,
			},
		}).Result()

		if err != nil {
			return nil, connect.NewError(connect.CodeInternal, err)
		}
		ids = append(ids, id)
	}

	return connect.NewResponse(&pubsubv1.PublishBatchResponse{
		MessageIds: ids,
	}), nil
}

// ============================================================================
// Consuming
// ============================================================================

func (p *PubSubProvider) Subscribe(ctx context.Context, req *connect.Request[pubsubv1.SubscribeRequest], stream *connect.ServerStream[pubsubv1.Message]) error {
	key := "pubsub:" + req.Msg.Topic

	// Start reading from the latest message
	lastID := "$" // $ means "wait for new messages"

	for {
		select {
		case <-ctx.Done():
			return nil
		default:
		}

		// XREAD with BLOCK to wait for new messages
		result, err := p.redis.XRead(ctx, &redis.XReadArgs{
			Streams: []string{key, lastID},
			Block:   1 * time.Second,
			Count:   10,
		}).Result()

		if err != nil {
			if err == redis.Nil {
				// No new messages, continue
				continue
			}
			return connect.NewError(connect.CodeInternal, err)
		}

		// Send messages to stream
		for _, msg := range result[0].Messages {
			data, _ := msg.Values["data"].(string)
			headers := make(map[string]string)
			if hStr, ok := msg.Values["headers"].(string); ok {
				_ = json.Unmarshal([]byte(hStr), &headers)
			}

			// Parse timestamp from message ID
			timestamp := parseRedisTimestamp(msg.ID)

			if err := stream.Send(&pubsubv1.Message{
				Id:        msg.ID,
				Topic:     req.Msg.Topic,
				Data:      []byte(data),
				Headers:   headers,
				Timestamp: timestamppb.New(timestamp),
			}); err != nil {
				return err
			}

			lastID = msg.ID
		}
	}
}

func (p *PubSubProvider) Consume(ctx context.Context, req *connect.Request[pubsubv1.ConsumeRequest]) (*connect.Response[pubsubv1.ConsumeResponse], error) {
	key := "pubsub:" + req.Msg.Topic
	groupName := req.Msg.ConsumerGroup
	consumerName := req.Msg.ConsumerName

	if groupName == "" {
		// Read without consumer group
		result, err := p.redis.XRead(ctx, &redis.XReadArgs{
			Streams: []string{key, "0"},
			Count:   int64(req.Msg.MaxMessages),
		}).Result()

		if err != nil {
			if err == redis.Nil {
				return connect.NewResponse(&pubsubv1.ConsumeResponse{
					Messages: []*pubsubv1.Message{},
				}), nil
			}
			return nil, connect.NewError(connect.CodeInternal, err)
		}

		var messages []*pubsubv1.Message
		for _, msg := range result[0].Messages {
			data, _ := msg.Values["data"].(string)
			headers := make(map[string]string)
			if hStr, ok := msg.Values["headers"].(string); ok {
				_ = json.Unmarshal([]byte(hStr), &headers)
			}
			messages = append(messages, &pubsubv1.Message{
				Id:        msg.ID,
				Topic:     req.Msg.Topic,
				Data:      []byte(data),
				Headers:   headers,
				Timestamp: timestamppb.New(parseRedisTimestamp(msg.ID)),
			})
		}

		return connect.NewResponse(&pubsubv1.ConsumeResponse{
			Messages: messages,
		}), nil
	}

	// Read with consumer group
	result, err := p.redis.XReadGroup(ctx, &redis.XReadGroupArgs{
		Group:    groupName,
		Consumer: consumerName,
		Streams:  []string{key, ">"},
		Count:    int64(req.Msg.MaxMessages),
		Block:    time.Duration(req.Msg.TimeoutMs) * time.Millisecond,
	}).Result()

	if err != nil {
		if err == redis.Nil {
			return connect.NewResponse(&pubsubv1.ConsumeResponse{
				Messages: []*pubsubv1.Message{},
			}), nil
		}
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	var messages []*pubsubv1.Message
	for _, msg := range result[0].Messages {
		data, _ := msg.Values["data"].(string)
		messages = append(messages, &pubsubv1.Message{
			Id:        msg.ID,
			Topic:     req.Msg.Topic,
			Data:      []byte(data),
			Timestamp: timestamppb.New(parseRedisTimestamp(msg.ID)),
		})
	}

	return connect.NewResponse(&pubsubv1.ConsumeResponse{
		Messages: messages,
	}), nil
}

func (p *PubSubProvider) Acknowledge(ctx context.Context, req *connect.Request[pubsubv1.AcknowledgeRequest]) (*connect.Response[pubsubv1.AcknowledgeResponse], error) {
	key := "pubsub:" + req.Msg.Topic

	// XACK
	if err := p.redis.XAck(ctx, key, req.Msg.ConsumerGroup, req.Msg.MessageIds...).Err(); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&pubsubv1.AcknowledgeResponse{}), nil
}

// ============================================================================
// Consumer Groups
// ============================================================================

func (p *PubSubProvider) CreateConsumerGroup(ctx context.Context, req *connect.Request[pubsubv1.CreateConsumerGroupRequest]) (*connect.Response[pubsubv1.ConsumerGroup], error) {
	key := "pubsub:" + req.Msg.Topic

	// Create consumer group
	if err := p.redis.XGroupCreateMkStream(ctx, key, req.Msg.GroupName, "$").Err(); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&pubsubv1.ConsumerGroup{
		Name:            req.Msg.GroupName,
		Topic:           req.Msg.Topic,
		ConsumerCount:   0,
		PendingMessages: 0,
		CreatedAt:       timestamppb.Now(),
	}), nil
}

func (p *PubSubProvider) ListConsumerGroups(ctx context.Context, req *connect.Request[pubsubv1.ListConsumerGroupsRequest]) (*connect.Response[pubsubv1.ListConsumerGroupsResponse], error) {
	key := "pubsub:" + req.Msg.Topic

	// Get consumer group info
	info, err := p.redis.XInfoGroups(ctx, key).Result()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	var groups []*pubsubv1.ConsumerGroup
	for _, group := range info {
		groups = append(groups, &pubsubv1.ConsumerGroup{
			Name:            group.Name,
			Topic:           req.Msg.Topic,
			ConsumerCount:   int32(group.Consumers),
			PendingMessages: group.Pending,
		})
	}

	return connect.NewResponse(&pubsubv1.ListConsumerGroupsResponse{
		Groups: groups,
	}), nil
}

func (p *PubSubProvider) DeleteConsumerGroup(ctx context.Context, req *connect.Request[pubsubv1.DeleteConsumerGroupRequest]) (*connect.Response[pubsubv1.DeleteConsumerGroupResponse], error) {
	key := "pubsub:" + req.Msg.Topic

	// Delete consumer group
	if err := p.redis.XGroupDestroy(ctx, key, req.Msg.GroupName).Err(); err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&pubsubv1.DeleteConsumerGroupResponse{}), nil
}

// ============================================================================
// Helpers
// ============================================================================

// parseRedisTimestamp parses Redis Stream  ID (1234567890123-0) to time.Time
func parseRedisTimestamp(id string) time.Time {
	var ms int64
	fmt.Sscanf(id, "%d", &ms)
	return time.UnixMilli(ms)
}
