# LocalStack

### Open-Source Local Control Plane for Backend Primitives

> **LocalStack** is an open-source, local-first control plane for managing databases, caches, object storage, queues, secrets, and logs through a unified API and dashboard — inspired by Cloudflare Workers, powered by Go + Connect-RPC, and fully OSS.

---

## One-Line Pitch

**Cloudflare Workers–style control plane, running locally, fully open-source, with a beautiful dashboard and type-safe APIs.**

---

## Core Design Principles

1. **Type-Safe APIs**

   * Connect-Go backend + Connect-Web frontend
   * Proto definitions as single source of truth
   * Generated clients for Go, TypeScript, and more
2. **Beautiful Developer Experience**

   * Custom dashboard inspired by LocalFlare's elegant UI/UX
   * Real-time streaming for logs, jobs, and events
3. **Local-first**

   * Docker-native, reproducible, CI-friendly
4. **Control plane, not infra**

   * Infra runs externally, LocalStack orchestrates and observes
5. **Composable primitives**

   * Everything is a provider

---

## Technology Stack

### Backend

| Component | Technology |
|-----------|------------|
| Language | Go 1.22+ |
| API Protocol | Connect-RPC (gRPC + HTTP/JSON) |
| Proto Compiler | buf |
| HTTP Server | Connect-Go + net/http |
| Streaming | Server streaming RPCs |

### Frontend

| Component | Technology |
|-----------|------------|
| Framework | React 18 + TypeScript |
| API Client | Connect-Web |
| State Management | TanStack Query |
| Styling | Tailwind CSS |
| UI Inspiration | LocalFlare dashboard design |

---

## Managed Primitives

### 1. Databases — PostgreSQL

**Responsibilities**

* Lifecycle management
* Inspection & querying
* History & audit

#### Proto Definition

```protobuf
syntax = "proto3";
package localstack.database.v1;

service DatabaseService {
  rpc ListDatabases(ListDatabasesRequest) returns (ListDatabasesResponse);
  rpc CreateDatabase(CreateDatabaseRequest) returns (Database);
  rpc GetDatabase(GetDatabaseRequest) returns (Database);
  rpc DeleteDatabase(DeleteDatabaseRequest) returns (DeleteDatabaseResponse);

  rpc ListSchemas(ListSchemasRequest) returns (ListSchemasResponse);
  rpc ListTables(ListTablesRequest) returns (ListTablesResponse);
  rpc GetTable(GetTableRequest) returns (Table);

  rpc ExecuteQuery(ExecuteQueryRequest) returns (QueryResult);
  rpc StreamQueryHistory(StreamQueryHistoryRequest) returns (stream QueryHistoryEntry);
}

message Database {
  string id = 1;
  string name = 2;
  string provider = 3;  // "postgres"
  string connection_string = 4;
  google.protobuf.Timestamp created_at = 5;
}

message ExecuteQueryRequest {
  string database_id = 1;
  string sql = 2;
  bool read_only = 3;
}

message QueryResult {
  repeated string columns = 1;
  repeated Row rows = 2;
  int64 duration_ms = 3;
  int64 rows_affected = 4;
}

message QueryHistoryEntry {
  string id = 1;
  string sql = 2;
  int64 duration_ms = 3;
  google.protobuf.Timestamp executed_at = 4;
  optional string error = 5;
}
```

---

### 2. KV Cache — Redis / In-Memory

**Concept**

* Cloudflare KV–style namespaces

#### Proto Definition

```protobuf
syntax = "proto3";
package localstack.kv.v1;

service KVService {
  rpc ListNamespaces(ListNamespacesRequest) returns (ListNamespacesResponse);
  rpc CreateNamespace(CreateNamespaceRequest) returns (Namespace);
  rpc DeleteNamespace(DeleteNamespaceRequest) returns (DeleteNamespaceResponse);

  rpc ListKeys(ListKeysRequest) returns (ListKeysResponse);
  rpc GetKey(GetKeyRequest) returns (KeyValue);
  rpc SetKey(SetKeyRequest) returns (KeyValue);
  rpc DeleteKey(DeleteKeyRequest) returns (DeleteKeyResponse);
}

message Namespace {
  string name = 1;
  string provider = 2;  // "redis" | "memory"
  int64 key_count = 3;
  google.protobuf.Timestamp created_at = 4;
}

message KeyValue {
  string key = 1;
  bytes value = 2;
  string content_type = 3;  // "application/json", "text/plain", etc.
  optional int64 ttl_seconds = 4;
  google.protobuf.Timestamp expires_at = 5;
}

message SetKeyRequest {
  string namespace = 1;
  string key = 2;
  bytes value = 3;
  string content_type = 4;
  optional int64 ttl_seconds = 5;
}
```

---

### 3. Object Storage — MinIO

#### Proto Definition

```protobuf
syntax = "proto3";
package localstack.storage.v1;

service StorageService {
  rpc ListBuckets(ListBucketsRequest) returns (ListBucketsResponse);
  rpc CreateBucket(CreateBucketRequest) returns (Bucket);
  rpc DeleteBucket(DeleteBucketRequest) returns (DeleteBucketResponse);

  rpc ListObjects(ListObjectsRequest) returns (ListObjectsResponse);
  rpc GetObject(GetObjectRequest) returns (Object);
  rpc GetPresignedUrl(GetPresignedUrlRequest) returns (PresignedUrl);
  rpc DeleteObject(DeleteObjectRequest) returns (DeleteObjectResponse);
}

message Bucket {
  string name = 1;
  int64 object_count = 2;
  int64 size_bytes = 3;
  google.protobuf.Timestamp created_at = 4;
}

message Object {
  string key = 1;
  int64 size_bytes = 2;
  string content_type = 3;
  string etag = 4;
  google.protobuf.Timestamp last_modified = 5;
  map<string, string> metadata = 6;
}

message PresignedUrl {
  string url = 1;
  string method = 2;  // "GET" | "PUT"
  google.protobuf.Timestamp expires_at = 3;
}
```

**Features**

* Multipart upload support
* Presigned URLs for direct browser uploads
* S3-compatible via MinIO

---

### 4. Queues — Temporal (Local Workflow Engine)

**Why Temporal**

* Durable execution
* Retries, backoff, visibility
* Production-grade queues locally

**Queue Model**

* Each queue = Temporal task queue
* Jobs = workflows / activities

#### Proto Definition

```protobuf
syntax = "proto3";
package localstack.queue.v1;

service QueueService {
  rpc ListQueues(ListQueuesRequest) returns (ListQueuesResponse);
  rpc CreateQueue(CreateQueueRequest) returns (Queue);
  rpc DeleteQueue(DeleteQueueRequest) returns (DeleteQueueResponse);

  rpc Enqueue(EnqueueRequest) returns (Job);
  rpc ListJobs(ListJobsRequest) returns (ListJobsResponse);
  rpc GetJob(GetJobRequest) returns (Job);
  rpc StreamJobs(StreamJobsRequest) returns (stream Job);
}

enum JobStatus {
  JOB_STATUS_UNSPECIFIED = 0;
  JOB_STATUS_PENDING = 1;
  JOB_STATUS_RUNNING = 2;
  JOB_STATUS_COMPLETED = 3;
  JOB_STATUS_FAILED = 4;
  JOB_STATUS_CANCELLED = 5;
}

message Queue {
  string name = 1;
  int64 pending_count = 2;
  int64 running_count = 3;
  google.protobuf.Timestamp created_at = 4;
}

message Job {
  string id = 1;
  string queue = 2;
  JobStatus status = 3;
  bytes payload = 4;
  int32 attempts = 5;
  optional string last_error = 6;
  google.protobuf.Timestamp created_at = 7;
  optional google.protobuf.Timestamp completed_at = 8;
}

message EnqueueRequest {
  string queue = 1;
  bytes payload = 2;
  optional int64 delay_seconds = 3;
}
```

---

### 5. Environment Variables & Secrets — Vault

**Purpose**

* Centralized secret storage
* Local parity with cloud secrets
* Secure by default

#### Proto Definition

```protobuf
syntax = "proto3";
package localstack.secrets.v1;

service SecretsService {
  rpc ListSecrets(ListSecretsRequest) returns (ListSecretsResponse);
  rpc GetSecret(GetSecretRequest) returns (Secret);
  rpc SetSecret(SetSecretRequest) returns (Secret);
  rpc DeleteSecret(DeleteSecretRequest) returns (DeleteSecretResponse);
}

enum SecretScope {
  SECRET_SCOPE_UNSPECIFIED = 0;
  SECRET_SCOPE_GLOBAL = 1;
  SECRET_SCOPE_PROJECT = 2;
  SECRET_SCOPE_ENVIRONMENT = 3;
}

message Secret {
  string key = 1;
  string value = 2;  // Only returned when explicitly requested
  SecretScope scope = 3;
  bool is_encrypted = 4;
  google.protobuf.Timestamp created_at = 5;
  google.protobuf.Timestamp updated_at = 6;
}

message SetSecretRequest {
  string key = 1;
  string value = 2;
  SecretScope scope = 3;
}
```

**Notes**

* Backed by HashiCorp Vault (dev mode)
* UI shows keys, never values (unless explicitly revealed)

---

### 6. Logs Explorer — Unified Observability

**Sources**

* PostgreSQL
* Redis
* MinIO
* Temporal
* LocalStack control plane itself

#### Proto Definition

```protobuf
syntax = "proto3";
package localstack.logs.v1;

service LogsService {
  rpc QueryLogs(QueryLogsRequest) returns (QueryLogsResponse);
  rpc StreamLogs(StreamLogsRequest) returns (stream LogEntry);
}

enum LogLevel {
  LOG_LEVEL_UNSPECIFIED = 0;
  LOG_LEVEL_DEBUG = 1;
  LOG_LEVEL_INFO = 2;
  LOG_LEVEL_WARN = 3;
  LOG_LEVEL_ERROR = 4;
}

message LogEntry {
  google.protobuf.Timestamp timestamp = 1;
  string service = 2;  // "postgres", "redis", "minio", "temporal", "localstack"
  LogLevel level = 3;
  string message = 4;
  map<string, string> metadata = 5;
  optional string trace_id = 6;
}

message QueryLogsRequest {
  optional string service = 1;
  optional LogLevel level = 2;
  optional google.protobuf.Duration since = 3;
  optional string search = 4;
  int32 limit = 5;
  optional string cursor = 6;
}

message StreamLogsRequest {
  optional string service = 1;
  optional LogLevel level = 2;
  optional string search = 3;
  bool follow = 4;
}
```

**Implementation**

* Docker logs
* Structured logs (zap / slog)
* Indexed in-memory (Phase 1)
* Loki optional (Phase 2)

---

### 7. Durable Objects / Actors — Stateful Entities

**Purpose**

* Cloudflare Durable Objects–style stateful entities
* Single-threaded, consistent state per instance
* Persistent storage with transactional guarantees

**Concept**

* Each actor = uniquely addressable stateful entity
* Backed by SQLite or embedded KV per instance
* Supports Dapr-style virtual actors

#### Proto Definition

```protobuf
syntax = "proto3";
package localstack.actors.v1;

service ActorService {
  rpc ListActorClasses(ListActorClassesRequest) returns (ListActorClassesResponse);
  rpc ListActors(ListActorsRequest) returns (ListActorsResponse);
  rpc GetActor(GetActorRequest) returns (Actor);
  rpc DeleteActor(DeleteActorRequest) returns (DeleteActorResponse);

  rpc GetState(GetStateRequest) returns (GetStateResponse);
  rpc SetState(SetStateRequest) returns (SetStateResponse);
  rpc DeleteState(DeleteStateRequest) returns (DeleteStateResponse);

  rpc Invoke(InvokeRequest) returns (InvokeResponse);
}

message Actor {
  string id = 1;
  string class = 2;
  int64 state_size_bytes = 3;
  google.protobuf.Timestamp created_at = 4;
  google.protobuf.Timestamp last_accessed_at = 5;
}

message StateEntry {
  string key = 1;
  bytes value = 2;
  google.protobuf.Timestamp updated_at = 3;
}

message GetStateRequest {
  string class = 1;
  string actor_id = 2;
  optional string key = 3;  // If empty, returns all state
}

message SetStateRequest {
  string class = 1;
  string actor_id = 2;
  repeated StateEntry entries = 3;
}

message InvokeRequest {
  string class = 1;
  string actor_id = 2;
  string method = 3;
  bytes payload = 4;
}

message InvokeResponse {
  bytes result = 1;
  int64 duration_ms = 2;
}
```

**Implementation**

* Virtual actor pattern (lazily instantiated)
* State persisted to embedded SQLite
* Optional Redis-backed for distributed mode

---

### 8. Services — Internal Service Discovery

**Purpose**

* Service binding registry
* Health monitoring
* Internal proxying

#### Proto Definition

```protobuf
syntax = "proto3";
package localstack.services.v1;

service ServiceRegistry {
  rpc ListServices(ListServicesRequest) returns (ListServicesResponse);
  rpc RegisterService(RegisterServiceRequest) returns (Service);
  rpc GetService(GetServiceRequest) returns (Service);
  rpc DeregisterService(DeregisterServiceRequest) returns (DeregisterServiceResponse);

  rpc GetHealth(GetHealthRequest) returns (HealthStatus);
  rpc StreamHealth(StreamHealthRequest) returns (stream HealthStatus);
}

enum ServiceStatus {
  SERVICE_STATUS_UNSPECIFIED = 0;
  SERVICE_STATUS_HEALTHY = 1;
  SERVICE_STATUS_UNHEALTHY = 2;
  SERVICE_STATUS_UNKNOWN = 3;
}

message Service {
  string name = 1;
  string url = 2;
  HealthCheck health_check = 3;
  map<string, string> metadata = 4;
  ServiceStatus status = 5;
  google.protobuf.Timestamp registered_at = 6;
}

message HealthCheck {
  string endpoint = 1;
  int32 interval_seconds = 2;
  int32 timeout_seconds = 3;
}

message HealthStatus {
  string service = 1;
  ServiceStatus status = 2;
  optional string message = 3;
  int64 latency_ms = 4;
  google.protobuf.Timestamp checked_at = 5;
}
```

---

## Enhanced Database Features (Localflare-Inspired)

### Data Browser Capabilities

The database explorer supports rich client-side features:

| Feature | Description |
|---------|-------------|
| Inline editing | Edit cells directly with auto-save |
| Pagination | Configurable page sizes (25, 50, 100, 250) |
| Column visibility | Show/hide columns dynamically |
| Global search | Filter across all columns |
| Column filtering | equals, not equals, contains, starts with, is null |
| Resizable columns | Drag to resize column widths |
| Bulk operations | Select multiple rows, bulk delete |
| Copy as JSON | Export row data |

#### Extended Proto Definition

```protobuf
// Extends DatabaseService from localstack.database.v1

service TableDataService {
  rpc ListRows(ListRowsRequest) returns (ListRowsResponse);
  rpc GetRow(GetRowRequest) returns (Row);
  rpc CreateRow(CreateRowRequest) returns (Row);
  rpc UpdateRow(UpdateRowRequest) returns (Row);
  rpc DeleteRows(DeleteRowsRequest) returns (DeleteRowsResponse);

  rpc GenerateDummyData(GenerateDummyDataRequest) returns (GenerateDummyDataResponse);
  rpc GetAutocomplete(GetAutocompleteRequest) returns (AutocompleteResponse);
  rpc ExplainQuery(ExplainQueryRequest) returns (ExplainQueryResponse);
}

enum FilterOperator {
  FILTER_OPERATOR_UNSPECIFIED = 0;
  FILTER_OPERATOR_EQ = 1;
  FILTER_OPERATOR_NEQ = 2;
  FILTER_OPERATOR_CONTAINS = 3;
  FILTER_OPERATOR_STARTS_WITH = 4;
  FILTER_OPERATOR_ENDS_WITH = 5;
  FILTER_OPERATOR_IS_NULL = 6;
  FILTER_OPERATOR_IS_NOT_NULL = 7;
  FILTER_OPERATOR_GT = 8;
  FILTER_OPERATOR_GTE = 9;
  FILTER_OPERATOR_LT = 10;
  FILTER_OPERATOR_LTE = 11;
}

message ColumnFilter {
  string column = 1;
  FilterOperator operator = 2;
  optional string value = 3;
}

message ListRowsRequest {
  string database_id = 1;
  string table = 2;
  int32 page = 3;
  int32 page_size = 4;  // 25, 50, 100, 250
  optional string search = 5;
  optional string sort_column = 6;
  bool sort_desc = 7;
  repeated ColumnFilter filters = 8;
}

message ListRowsResponse {
  repeated Row rows = 1;
  int64 total_count = 2;
  int32 page = 3;
  int32 page_size = 4;
}

message Row {
  map<string, google.protobuf.Value> columns = 1;
  string primary_key = 2;
}

message DeleteRowsRequest {
  string database_id = 1;
  string table = 2;
  repeated string primary_keys = 3;
}
```

---

### Dummy Data Generation

Generate test data using Faker-like patterns:

```protobuf
message GenerateDummyDataRequest {
  string database_id = 1;
  string table = 2;
  int32 count = 3;  // 1-100 rows
  map<string, string> column_generators = 4;  // column -> faker pattern
}

// Supported faker patterns:
// - faker.name.fullName
// - faker.internet.email
// - faker.date.recent
// - faker.lorem.sentence
// - faker.number.int
// - faker.datatype.boolean
```

**Supported Types**

* INTEGER, REAL, TEXT, BOOLEAN
* DATE, DATETIME, TIMESTAMP, TIME
* NUMERIC, DECIMAL
* Auto-skips auto-increment primary keys

---

### Schema Viewer with Statistics

Enhanced table metadata with statistics:

```protobuf
message Table {
  string name = 1;
  int64 row_count = 2;
  int64 size_bytes = 3;
  repeated Column columns = 4;
  repeated Index indexes = 5;
}

message Column {
  string name = 1;
  string type = 2;  // INTEGER, TEXT, REAL, BLOB, etc.
  bool primary_key = 3;
  bool auto_increment = 4;
  bool nullable = 5;
  bool unique = 6;
  optional string default_value = 7;
}

message Index {
  string name = 1;
  repeated string columns = 2;
  bool unique = 3;
}
```

---

### SQL Editor Enhancements

```protobuf
message AutocompleteResponse {
  repeated string tables = 1;
  map<string, StringList> columns = 2;  // table -> columns
  repeated string keywords = 3;
  repeated string functions = 4;
}

message StringList {
  repeated string values = 1;
}

message ExplainQueryRequest {
  string database_id = 1;
  string sql = 2;
}

message ExplainQueryResponse {
  string plan = 1;
  int64 estimated_rows = 2;
  bool uses_index = 3;
  repeated string warnings = 4;
}
```

---

## Zero Config & Attach Mode

### Auto-Detection

LocalStack auto-detects infrastructure from:

* `docker-compose.yml` — Parse service definitions
* `.env` / `.env.local` — Extract connection strings
* `localstack.yaml` — Project-specific config

```yaml
# localstack.yaml (optional)
databases:
  - name: app_db
    provider: postgres
    connection: ${DATABASE_URL}

kv:
  - name: cache
    provider: redis
    connection: ${REDIS_URL}
```

### Attach Mode (Sidecar)

Run LocalStack alongside existing infrastructure:

```bash
# Share state with existing docker-compose stack
localstack attach --state-dir ./.localstack

# Connect to existing services
localstack attach --compose ./docker-compose.yml
```

**Attach Mode Architecture**

```
Your Existing Stack (docker-compose up)
├── postgres:5432
├── redis:6379
└── minio:9000

LocalStack (attach mode)
├── Discovers running containers
├── Connects to existing services
├── Shares same data/state
└── Provides unified API + UI
```

---

## Control Plane API Responsibilities

* Resource registry & lifecycle management
* Health checks & monitoring
* Metadata & configuration
* Audit logs & observability
* Proto-first API design (Connect-RPC)

---

## Provider Interface (Unified)

```go
package provider

import (
    "context"

    "connectrpc.com/connect"
)

type Provider interface {
    // Identity
    Name() string
    Version() string

    // Lifecycle
    Init(ctx context.Context) error
    Shutdown(ctx context.Context) error

    // Health
    Health(ctx context.Context) (*HealthStatus, error)

    // Connect-RPC handlers
    RegisterHandlers(mux *http.ServeMux)

    // Streaming logs
    StreamLogs(ctx context.Context, req *StreamLogsRequest) (<-chan *LogEntry, error)
}

type HealthStatus struct {
    Status  Status
    Message string
    Latency time.Duration
}
```

---

## System Architecture

```
┌───────────────────────────────────────────────┐
│        Custom Dashboard (React + Connect-Web)  │
│        Inspired by LocalFlare UI/UX           │
└───────────────────────┬───────────────────────┘
                        │ Connect-RPC (HTTP/2 + JSON)
┌───────────────────────▼───────────────────────┐
│         LocalStack Control Plane (Go)          │
│                                                │
│  ┌─────────────────────────────────────────┐   │
│  │  Connect-Go Server                       │   │
│  │  - Proto-generated handlers              │   │
│  │  - Server streaming for logs/events      │   │
│  └─────────────────────────────────────────┘   │
│                                                │
│  ┌─────────────────────────────────────────┐   │
│  │  Core Services                           │   │
│  │  - Resource registry                     │   │
│  │  - Provider manager                      │   │
│  │  - Audit & observability                 │   │
│  └─────────────────────────────────────────┘   │
└───────────────────────┬───────────────────────┘
                        │
┌───────────────────────▼───────────────────────┐
│  Providers                                     │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐          │
│  │Postgres │ │  Redis  │ │  MinIO  │          │
│  └─────────┘ └─────────┘ └─────────┘          │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐          │
│  │Temporal │ │  Vault  │ │  Logs   │          │
│  └─────────┘ └─────────┘ └─────────┘          │
│  ┌─────────┐ ┌─────────┐                       │
│  │ Actors  │ │Services │                       │
│  └─────────┘ └─────────┘                       │
└───────────────────────┬───────────────────────┘
                        │
                Docker Engine
```

---

## Roadmap

### Phase 1 — MVP

* Connect-Go server with proto definitions
* Postgres provider (CRUD + query)
* Redis KV namespaces
* MinIO object storage
* Basic React dashboard (Connect-Web)
* Zero config detection (docker-compose, .env)
* Attach mode (sidecar)

### Phase 2 — Enhanced Experience

* Logs explorer with streaming
* Enhanced database browser (inline editing, filtering, pagination)
* Dummy data generation (Faker-like)
* Schema viewer with statistics
* SQL autocomplete & explain
* Temporal queues
* Vault secrets

### Phase 3 — Runtime & Actors

* Durable Objects / Actors
* Services registry & discovery
* RBAC
* Snapshots & backups

### Phase 4 — Workers-Like Platform

* WASM workers
* HTTP functions
* Event triggers
* Multi-project support
* Distributed actor mode

---

## Why This Is Strong

* **Type-safe APIs** = Connect-Go eliminates API drift
* **Beautiful dashboard** = LocalFlare-inspired, built with modern React
* **Streaming-first** = Real-time logs, job updates, health monitoring
* **Temporal + Vault** = Production parity locally
* **Durable Objects** = Stateful edge computing in your dev environment
* **Go control plane** = Fast, safe, single binary
* **Proto definitions** = Generate SDKs for any language
* **OSS** = Community-driven innovation

---

## Final Taglines

* **"Cloudflare control plane, fully open."**
* **"Type-safe local infrastructure."**
* **"Beautiful dashboard. Your infra."**

---

## Next Steps

* [ ] Generate proto files with `buf`
* [ ] Scaffold Connect-Go server
* [ ] Create React dashboard with Connect-Web
* [ ] Draft Docker Compose
* [ ] Create v0.1 GitHub milestones

---

This proposal is now **complete and implementation-ready**.
