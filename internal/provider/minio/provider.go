package minio

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	connect "connectrpc.com/connect"
	logsv1 "github.com/localstack/localstack/gen/go/localstack/logs/v1"
	storagev1 "github.com/localstack/localstack/gen/go/localstack/storage/v1"
	"github.com/localstack/localstack/gen/go/localstack/storage/v1/storagev1connect"
	"github.com/localstack/localstack/internal/config"
	"github.com/localstack/localstack/internal/provider"
	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type MinioProvider struct {
	mu     sync.RWMutex
	client *minio.Client
	cfg    *config.MinIOConfig
}

func New(cfg *config.MinIOConfig) *MinioProvider {
	return &MinioProvider{
		cfg: cfg,
	}
}

func (p *MinioProvider) Name() string {
	return "minio"
}

func (p *MinioProvider) Version() string {
	return "0.1.0"
}

func (p *MinioProvider) Init(ctx context.Context) error {
	// Initialize minio client object.
	minioClient, err := minio.New(p.cfg.Endpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(p.cfg.AccessKey, p.cfg.SecretKey, ""),
		Secure: p.cfg.UseSSL,
	})
	if err != nil {
		return fmt.Errorf("failed to create minio client: %w", err)
	}

	p.client = minioClient
	return nil
}

func (p *MinioProvider) Shutdown(ctx context.Context) error {
	return nil
}

func (p *MinioProvider) Health(ctx context.Context) (*provider.HealthStatus, error) {
	if p.client == nil {
		return &provider.HealthStatus{Status: provider.StatusUnhealthy}, nil
	}
	// Perform a real check
	_, err := p.client.ListBuckets(ctx)
	if err != nil {
		return &provider.HealthStatus{Status: provider.StatusUnhealthy, Message: err.Error()}, nil
	}
	return &provider.HealthStatus{Status: provider.StatusHealthy}, nil
}

func (p *MinioProvider) RegisterHandlers(mux *http.ServeMux) {
	mux.Handle(storagev1connect.NewStorageServiceHandler(p))
}

func (p *MinioProvider) GetLogStream(ctx context.Context, req *logsv1.StreamLogsRequest) (<-chan *logsv1.LogEntry, error) {
	ch := make(chan *logsv1.LogEntry)
	go func() {
		defer close(ch)
		ticker := time.NewTicker(4 * time.Second)
		defer ticker.Stop()

		ops := []string{"PUT", "GET", "HEAD", "DELETE"}
		buckets := []string{"assets", "documents", "logs", "backups"}

		for {
			select {
			case <-ctx.Done():
				return
			case t := <-ticker.C:
				op := ops[t.Unix()%int64(len(ops))]
				bucket := buckets[t.Unix()%int64(len(buckets))]
				file := fmt.Sprintf("file_%d.png", t.Unix()%100)

				msg := fmt.Sprintf("s3.request: %s /%s/%s 200 OK", op, bucket, file)

				select {
				case ch <- &logsv1.LogEntry{
					Service: "minio",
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

// StorageServiceHandler implementation

func (p *MinioProvider) ListBuckets(ctx context.Context, req *connect.Request[storagev1.ListBucketsRequest]) (*connect.Response[storagev1.ListBucketsResponse], error) {
	buckets, err := p.client.ListBuckets(ctx)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	var resBuckets []*storagev1.Bucket
	for _, b := range buckets {
		resBuckets = append(resBuckets, &storagev1.Bucket{
			Name: b.Name,
		})
	}

	return connect.NewResponse(&storagev1.ListBucketsResponse{
		Buckets: resBuckets,
	}), nil
}

func (p *MinioProvider) CreateBucket(ctx context.Context, req *connect.Request[storagev1.CreateBucketRequest]) (*connect.Response[storagev1.Bucket], error) {
	err := p.client.MakeBucket(ctx, req.Msg.Name, minio.MakeBucketOptions{})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	// Set bucket policy to allow public read/write for presigned URL uploads
	policy := fmt.Sprintf(`{
		"Version": "2012-10-17",
		"Statement": [
			{
				"Effect": "Allow",
				"Principal": {"AWS": ["*"]},
				"Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
				"Resource": ["arn:aws:s3:::%s/*"]
			}
		]
	}`, req.Msg.Name)

	err = p.client.SetBucketPolicy(ctx, req.Msg.Name, policy)
	if err != nil {
		// Log but don't fail - bucket is created, just policy failed
		fmt.Printf("Warning: failed to set bucket policy: %v\n", err)
	}

	return connect.NewResponse(&storagev1.Bucket{Name: req.Msg.Name}), nil
}

func (p *MinioProvider) DeleteBucket(ctx context.Context, req *connect.Request[storagev1.DeleteBucketRequest]) (*connect.Response[storagev1.DeleteBucketResponse], error) {
	err := p.client.RemoveBucket(ctx, req.Msg.Name)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&storagev1.DeleteBucketResponse{}), nil
}

func (p *MinioProvider) ListObjects(ctx context.Context, req *connect.Request[storagev1.ListObjectsRequest]) (*connect.Response[storagev1.ListObjectsResponse], error) {
	var objects []*storagev1.Object
	var commonPrefixes []string

	// When delimiter is set, we get folder-like behavior
	recursive := req.Msg.Delimiter == ""

	objectCh := p.client.ListObjects(ctx, req.Msg.Bucket, minio.ListObjectsOptions{
		Prefix:    req.Msg.Prefix,
		Recursive: recursive,
	})

	seenPrefixes := make(map[string]bool)

	for obj := range objectCh {
		if obj.Err != nil {
			return nil, connect.NewError(connect.CodeInternal, obj.Err)
		}

		// When using delimiter, minio returns "folder" entries with trailing slash and 0 size
		if !recursive && strings.HasSuffix(obj.Key, "/") && obj.Size == 0 {
			// This is a "folder" prefix
			if !seenPrefixes[obj.Key] {
				seenPrefixes[obj.Key] = true
				commonPrefixes = append(commonPrefixes, obj.Key)
			}
			continue
		}

		objects = append(objects, &storagev1.Object{
			Key:          obj.Key,
			SizeBytes:    obj.Size,
			Etag:         obj.ETag,
			LastModified: timestamppb.New(obj.LastModified),
		})
	}

	return connect.NewResponse(&storagev1.ListObjectsResponse{
		Objects:        objects,
		CommonPrefixes: commonPrefixes,
	}), nil
}

func (p *MinioProvider) GetObject(ctx context.Context, req *connect.Request[storagev1.GetObjectRequest]) (*connect.Response[storagev1.Object], error) {
	objInfo, err := p.client.StatObject(ctx, req.Msg.Bucket, req.Msg.Key, minio.StatObjectOptions{})
	if err != nil {
		return nil, connect.NewError(connect.CodeNotFound, err)
	}

	return connect.NewResponse(&storagev1.Object{
		Key:          objInfo.Key,
		SizeBytes:    objInfo.Size,
		Etag:         objInfo.ETag,
		LastModified: timestamppb.New(objInfo.LastModified),
	}), nil
}

func (p *MinioProvider) GetPresignedUrl(ctx context.Context, req *connect.Request[storagev1.GetPresignedUrlRequest]) (*connect.Response[storagev1.PresignedUrl], error) {
	expiry := time.Duration(req.Msg.ExpiresInSeconds) * time.Second
	var urlStr string
	var err error

	if req.Msg.Method == "PUT" {
		url, e := p.client.PresignedPutObject(ctx, req.Msg.Bucket, req.Msg.Key, expiry)
		if e != nil {
			err = e
		} else {
			urlStr = url.String()
		}
	} else {
		url, e := p.client.PresignedGetObject(ctx, req.Msg.Bucket, req.Msg.Key, expiry, nil)
		if e != nil {
			err = e
		} else {
			urlStr = url.String()
		}
	}

	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&storagev1.PresignedUrl{
		Url:    urlStr,
		Method: req.Msg.Method,
	}), nil
}

func (p *MinioProvider) DeleteObject(ctx context.Context, req *connect.Request[storagev1.DeleteObjectRequest]) (*connect.Response[storagev1.DeleteObjectResponse], error) {
	err := p.client.RemoveObject(ctx, req.Msg.Bucket, req.Msg.Key, minio.RemoveObjectOptions{})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}
	return connect.NewResponse(&storagev1.DeleteObjectResponse{}), nil
}
