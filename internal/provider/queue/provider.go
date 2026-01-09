package queue

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"

	connect "connectrpc.com/connect"
	logsv1 "github.com/localstack/localstack/gen/go/localstack/logs/v1"
	queuev1 "github.com/localstack/localstack/gen/go/localstack/queue/v1"
	"github.com/localstack/localstack/gen/go/localstack/queue/v1/queuev1connect"
	"github.com/localstack/localstack/internal/provider"
	redisProvider "github.com/localstack/localstack/internal/provider/redis"
	"github.com/redis/go-redis/v9"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	queuePrefix = "localstack:queue:"
	jobPrefix   = "localstack:job:"
	jobListKey  = "localstack:jobs:"
)

type QueueProvider struct {
	mu            sync.RWMutex
	client        *redis.Client
	redisProvider *redisProvider.RedisProvider
}

func New(rp *redisProvider.RedisProvider) *QueueProvider {
	return &QueueProvider{
		redisProvider: rp,
	}
}

func (p *QueueProvider) Name() string {
	return "queue"
}

func (p *QueueProvider) Version() string {
	return "0.1.0"
}

func (p *QueueProvider) Init(ctx context.Context) error {
	p.client = p.redisProvider.Client()
	if p.client == nil {
		return fmt.Errorf("redis client is not initialized")
	}
	return p.client.Ping(ctx).Err()
}

func (p *QueueProvider) Shutdown(ctx context.Context) error {
	// Client is shared, don't close here
	return nil
}

func (p *QueueProvider) Health(ctx context.Context) (*provider.HealthStatus, error) {
	if p.client == nil {
		return &provider.HealthStatus{Status: provider.StatusUnhealthy}, nil
	}
	if err := p.client.Ping(ctx).Err(); err != nil {
		return &provider.HealthStatus{Status: provider.StatusUnhealthy, Message: err.Error()}, nil
	}
	return &provider.HealthStatus{Status: provider.StatusHealthy}, nil
}

func (p *QueueProvider) RegisterHandlers(mux *http.ServeMux) {
	mux.Handle(queuev1connect.NewQueueServiceHandler(p))
}

func (p *QueueProvider) GetLogStream(ctx context.Context, req *logsv1.StreamLogsRequest) (<-chan *logsv1.LogEntry, error) {
	ch := make(chan *logsv1.LogEntry)
	go func() {
		defer close(ch)
		<-ctx.Done()
	}()
	return ch, nil
}

// QueueServiceHandler implementation

func (p *QueueProvider) ListQueues(ctx context.Context, req *connect.Request[queuev1.ListQueuesRequest]) (*connect.Response[queuev1.ListQueuesResponse], error) {
	keys, err := p.client.Keys(ctx, queuePrefix+"*").Result()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	queues := make([]*queuev1.Queue, 0, len(keys))
	for _, key := range keys {
		name := key[len(queuePrefix):]
		pending, _ := p.client.LLen(ctx, jobListKey+name+":pending").Result()
		running, _ := p.client.LLen(ctx, jobListKey+name+":running").Result()

		queues = append(queues, &queuev1.Queue{
			Name:         name,
			PendingCount: pending,
			RunningCount: running,
		})
	}

	return connect.NewResponse(&queuev1.ListQueuesResponse{Queues: queues}), nil
}

func (p *QueueProvider) CreateQueue(ctx context.Context, req *connect.Request[queuev1.CreateQueueRequest]) (*connect.Response[queuev1.Queue], error) {
	name := req.Msg.Name
	key := queuePrefix + name

	// Store queue metadata
	now := time.Now()
	err := p.client.HSet(ctx, key, map[string]interface{}{
		"name":       name,
		"created_at": now.Unix(),
	}).Err()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&queuev1.Queue{
		Name:      name,
		CreatedAt: timestamppb.New(now),
	}), nil
}

func (p *QueueProvider) DeleteQueue(ctx context.Context, req *connect.Request[queuev1.DeleteQueueRequest]) (*connect.Response[queuev1.DeleteQueueResponse], error) {
	name := req.Msg.Name

	// Delete queue metadata and all job lists
	pipe := p.client.Pipeline()
	pipe.Del(ctx, queuePrefix+name)
	pipe.Del(ctx, jobListKey+name+":pending")
	pipe.Del(ctx, jobListKey+name+":running")
	pipe.Del(ctx, jobListKey+name+":completed")
	pipe.Del(ctx, jobListKey+name+":failed")
	_, err := pipe.Exec(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&queuev1.DeleteQueueResponse{}), nil
}

func (p *QueueProvider) Enqueue(ctx context.Context, req *connect.Request[queuev1.EnqueueRequest]) (*connect.Response[queuev1.Job], error) {
	queueName := req.Msg.Queue
	jobID := fmt.Sprintf("%d", time.Now().UnixNano())

	job := &queuev1.Job{
		Id:        jobID,
		Queue:     queueName,
		Status:    queuev1.JobStatus_JOB_STATUS_PENDING,
		Payload:   req.Msg.Payload,
		Attempts:  0,
		CreatedAt: timestamppb.Now(),
	}

	// Store job metadata as JSON
	jobBytes, err := json.Marshal(job)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	pipe := p.client.Pipeline()
	pipe.Set(ctx, jobPrefix+jobID, jobBytes, 0)
	pipe.LPush(ctx, jobListKey+queueName+":pending", jobID)
	_, err = pipe.Exec(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(job), nil
}

func (p *QueueProvider) ListJobs(ctx context.Context, req *connect.Request[queuev1.ListJobsRequest]) (*connect.Response[queuev1.ListJobsResponse], error) {
	queueName := req.Msg.Queue
	status := req.Msg.Status
	limit := req.Msg.Limit
	if limit == 0 {
		limit = 50
	}

	statusStr := statusToString(status)
	listKey := jobListKey + queueName + ":" + statusStr

	jobIDs, err := p.client.LRange(ctx, listKey, 0, int64(limit)-1).Result()
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	jobs := make([]*queuev1.Job, 0, len(jobIDs))
	for _, id := range jobIDs {
		job, err := p.getJobByID(ctx, id)
		if err == nil && job != nil {
			jobs = append(jobs, job)
		}
	}

	return connect.NewResponse(&queuev1.ListJobsResponse{Jobs: jobs}), nil
}

func (p *QueueProvider) GetJob(ctx context.Context, req *connect.Request[queuev1.GetJobRequest]) (*connect.Response[queuev1.Job], error) {
	job, err := p.getJobByID(ctx, req.Msg.Id)
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, fmt.Errorf("job not found"))
	}
	return connect.NewResponse(job), nil
}

func (p *QueueProvider) StreamJobs(ctx context.Context, req *connect.Request[queuev1.StreamJobsRequest], stream *connect.ServerStream[queuev1.Job]) error {
	queueName := req.Msg.Queue

	// Send existing pending jobs first
	jobIDs, _ := p.client.LRange(ctx, jobListKey+queueName+":pending", 0, -1).Result()
	for _, id := range jobIDs {
		job, err := p.getJobByID(ctx, id)
		if err == nil && job != nil {
			if err := stream.Send(job); err != nil {
				return err
			}
		}
	}

	// If watch_new, poll for new jobs
	if req.Msg.WatchNew {
		ticker := time.NewTicker(1 * time.Second)
		defer ticker.Stop()

		lastLen := int64(len(jobIDs))
		for {
			select {
			case <-ctx.Done():
				return nil
			case <-ticker.C:
				newLen, _ := p.client.LLen(ctx, jobListKey+queueName+":pending").Result()
				if newLen > lastLen {
					// Fetch new jobs
					newIDs, _ := p.client.LRange(ctx, jobListKey+queueName+":pending", 0, newLen-lastLen-1).Result()
					for _, id := range newIDs {
						job, err := p.getJobByID(ctx, id)
						if err == nil && job != nil {
							if err := stream.Send(job); err != nil {
								return err
							}
						}
					}
					lastLen = newLen
				}
			}
		}
	}

	return nil
}

// Helper functions

func (p *QueueProvider) getJobByID(ctx context.Context, id string) (*queuev1.Job, error) {
	data, err := p.client.Get(ctx, jobPrefix+id).Bytes()
	if err != nil {
		return nil, err
	}

	var job queuev1.Job
	if err := json.Unmarshal(data, &job); err != nil {
		return nil, err
	}
	return &job, nil
}

func statusToString(status queuev1.JobStatus) string {
	switch status {
	case queuev1.JobStatus_JOB_STATUS_PENDING:
		return "pending"
	case queuev1.JobStatus_JOB_STATUS_RUNNING:
		return "running"
	case queuev1.JobStatus_JOB_STATUS_COMPLETED:
		return "completed"
	case queuev1.JobStatus_JOB_STATUS_FAILED:
		return "failed"
	case queuev1.JobStatus_JOB_STATUS_CANCELLED:
		return "cancelled"
	default:
		return "pending"
	}
}
