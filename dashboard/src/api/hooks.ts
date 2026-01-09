import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { createPromiseClient } from "@connectrpc/connect";
import { transport } from "./transport";
import { DatabaseService, TableDataService } from "./gen/proto/localstack/database/v1/database_connect";
import { KVService } from "./gen/proto/localstack/kv/v1/kv_connect";
import { StorageService } from "./gen/proto/localstack/storage/v1/storage_connect";
import { LogsService } from "./gen/proto/localstack/logs/v1/logs_connect";
import { QueueService } from "./gen/proto/localstack/queue/v1/queue_connect";
import { PubSubService } from "./gen/proto/localstack/pubsub/v1/pubsub_connect";
import { JobStatus } from "./gen/proto/localstack/queue/v1/queue_pb";

const dbClient = createPromiseClient(DatabaseService, transport);
const tableClient = createPromiseClient(TableDataService, transport);
const kvClient = createPromiseClient(KVService, transport);
const storageClient = createPromiseClient(StorageService, transport);
export const logsClient = createPromiseClient(LogsService, transport);
const queueClient = createPromiseClient(QueueService, transport);
const pubsubClient = createPromiseClient(PubSubService, transport);

// Databases
export function useDatabases() {
    return useQuery({
        queryKey: ["databases"],
        queryFn: () => dbClient.listDatabases({}),
    });
}

// KV Namespaces
export function useKVNamespaces() {
    return useQuery({
        queryKey: ["kv-namespaces"],
        queryFn: () => kvClient.listNamespaces({}),
    });
}

// List Keys in namespace
export function useKVKeys(namespace: string, prefix?: string) {
    return useQuery({
        queryKey: ["kv-keys", namespace, prefix],
        queryFn: () => kvClient.listKeys({ namespace, prefix: prefix || "", limit: 1000 }),
        enabled: !!namespace,
    });
}

// Get Key value
export function useKVGetKey(namespace: string, key: string) {
    return useQuery({
        queryKey: ["kv-value", namespace, key],
        queryFn: () => kvClient.getKey({ namespace, key }),
        enabled: !!namespace && !!key,
    });
}

// Set Key
export function useKVSetKey() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ namespace, key, value, ttlSeconds }: { namespace: string; key: string; value: string; ttlSeconds?: number }) =>
            kvClient.setKey({
                namespace,
                key,
                value: new TextEncoder().encode(value),
                contentType: "text/plain",
                ttlSeconds: ttlSeconds ? BigInt(ttlSeconds) : undefined,
            }),
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ["kv-keys", variables.namespace] });
        },
    });
}

// Delete Key
export function useKVDeleteKey() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ namespace, key }: { namespace: string; key: string }) =>
            kvClient.deleteKey({ namespace, key }),
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ["kv-keys", variables.namespace] });
        },
    });
}

// Storage Buckets
export function useBuckets() {
    return useQuery({
        queryKey: ["buckets"],
        queryFn: () => storageClient.listBuckets({}),
    });
}

// Mutation examples
export function useCreateDatabase() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (name: string) => dbClient.createDatabase({ name, provider: "postgres" }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["databases"] });
        },
    });
}

// List Tables
export function useTables(databaseId: string) {
    return useQuery({
        queryKey: ["tables", databaseId],
        queryFn: () => dbClient.listTables({ databaseId, schema: "public" }),
        enabled: !!databaseId,
    });
}

// Execute Query
export function useExecuteQuery() {
    return useMutation({
        mutationFn: ({ databaseId, sql }: { databaseId: string; sql: string }) =>
            dbClient.executeQuery({ databaseId, sql }),
    });
}

// Get Table Details (including Schema)
export function useGetTable(databaseId: string, table: string) {
    return useQuery({
        queryKey: ["table", databaseId, table],
        queryFn: () => dbClient.getTable({ databaseId, table }),
        enabled: !!databaseId && !!table,
    });
}

// List Rows
export function useListRows(databaseId: string, table: string, page: number = 1, pageSize: number = 50) {
    return useQuery({
        queryKey: ["rows", databaseId, table, page, pageSize],
        queryFn: () => tableClient.listRows({ databaseId, table, page, pageSize }),
        enabled: !!databaseId && !!table,
    });
}

// Create Row
export function useCreateRow() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ databaseId, table, data }: { databaseId: string; table: string; data: any }) =>
            tableClient.createRow({ databaseId, table, data: toPbRowData(data) }),
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ["rows", variables.databaseId, variables.table] });
        },
    });
}

// Update Row
export function useUpdateRow() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ databaseId, table, primaryKey, data }: { databaseId: string; table: string; primaryKey: string; data: any }) =>
            tableClient.updateRow({ databaseId, table, primaryKey, data: toPbRowData(data) }),
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ["rows", variables.databaseId, variables.table] });
        },
    });
}

function toPbRowData(data: any): any {
    const out: any = {};
    for (const [key, value] of Object.entries(data)) {
        out[key] = toPbValue(value);
    }
    return out;
}

function toPbValue(value: any): any {
    if (value === null || value === undefined) {
        return { kind: { case: "nullValue", value: 0 } };
    }
    if (typeof value === "number") {
        return { kind: { case: "numberValue", value } };
    }
    if (typeof value === "boolean") {
        return { kind: { case: "boolValue", value } };
    }
    return { kind: { case: "stringValue", value: String(value) } };
}

// Delete Rows
export function useDeleteRows() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ databaseId, table, primaryKeys }: { databaseId: string; table: string; primaryKeys: string[] }) =>
            tableClient.deleteRows({ databaseId, table, primaryKeys }),
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ["rows", variables.databaseId, variables.table] });
        },
    });
}

// Generate Dummy Data
export function useGenerateDummyData() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ databaseId, table, count, columnGenerators }: { databaseId: string; table: string; count: number; columnGenerators?: Record<string, string> }) =>
            tableClient.generateDummyData({ databaseId, table, count, columnGenerators }),
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ["rows", variables.databaseId, variables.table] });
        },
    });
}

// Get Autocomplete
export function useGetAutocomplete(databaseId: string) {
    return useQuery({
        queryKey: ["autocomplete", databaseId],
        queryFn: () => tableClient.getAutocomplete({ databaseId }),
        enabled: !!databaseId,
    });
}

// Explain Query
export function useExplainQuery() {
    return useMutation({
        mutationFn: ({ databaseId, sql }: { databaseId: string; sql: string }) =>
            tableClient.explainQuery({ databaseId, sql }),
    });
}

// ==================== Storage Hooks ====================

// List Objects in a bucket (set delimiter="/" for folder-like listing)
export function useListObjects(bucket: string, prefix?: string, delimiter?: string) {
    return useQuery({
        queryKey: ["objects", bucket, prefix, delimiter],
        queryFn: () => storageClient.listObjects({ bucket, prefix: prefix || "", delimiter: delimiter || "", limit: 1000 }),
        enabled: !!bucket,
    });
}

// Get Object metadata
export function useGetObject(bucket: string, key: string) {
    return useQuery({
        queryKey: ["object", bucket, key],
        queryFn: () => storageClient.getObject({ bucket, key }),
        enabled: !!bucket && !!key,
    });
}

// Get Presigned URL for download/upload
export function useGetPresignedUrl() {
    return useMutation({
        mutationFn: ({ bucket, key, method, expiresInSeconds }: { bucket: string; key: string; method: string; expiresInSeconds: number }) =>
            storageClient.getPresignedUrl({ bucket, key, method, expiresInSeconds: BigInt(expiresInSeconds) }),
    });
}

// Delete Object
export function useDeleteObject() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ bucket, key }: { bucket: string; key: string }) =>
            storageClient.deleteObject({ bucket, key }),
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ["objects", variables.bucket] });
        },
    });
}

// Create Bucket
export function useCreateBucket() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (name: string) => storageClient.createBucket({ name }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["buckets"] });
        },
    });
}

// Delete Bucket
export function useDeleteBucket() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (name: string) => storageClient.deleteBucket({ name }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["buckets"] });
        },
    });
}

export type ProviderStatus = {
    enabled: boolean;
    connected: boolean;
};

export type SystemStatus = {
    postgres: ProviderStatus;
    redis: ProviderStatus;
    minio: ProviderStatus;
};

// Get System Status (Streaming via SSE)
export function useSystemStatus() {
    const queryClient = useQueryClient();

    useEffect(() => {
        const eventSource = new EventSource("http://localhost:8080/status/stream");

        eventSource.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                queryClient.setQueryData(["status"], data);
            } catch (err) {
                console.error("Failed to parse status event", err);
            }
        };

        return () => {
            eventSource.close();
        };
    }, [queryClient]);

    return useQuery({
        queryKey: ["status"],
        queryFn: async (): Promise<SystemStatus> => {
            const res = await fetch("http://localhost:8080/status");
            if (!res.ok) {
                throw new Error("Failed to fetch status");
            }
            return res.json();
        },
        // Disable automatic refetching since we rely on SSE
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        staleTime: Infinity,
    });
}

// ==================== Pub/Sub Hooks ====================

export function useTopics() {
    return useQuery({
        queryKey: ["topics"],
        queryFn: () => pubsubClient.listTopics({}),
    });
}

export function useCreateTopic() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (name: string) => pubsubClient.createTopic({ name }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["topics"] });
        },
    });
}

export function usePublishMessage() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ topic, payload }: { topic: string; payload: string }) =>
            pubsubClient.publish({
                topic,
                data: new TextEncoder().encode(payload),
            }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["topics"] });
        },
    });
}

// ==================== Queue Hooks ====================

export function useQueues() {
    return useQuery({
        queryKey: ["queues"],
        queryFn: () => queueClient.listQueues({}),
    });
}

export function useCreateQueue() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (name: string) => queueClient.createQueue({ name }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["queues"] });
        },
    });
}

export function useDeleteQueue() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (name: string) => queueClient.deleteQueue({ name }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["queues"] });
        },
    });
}

export function useEnqueue() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ queue, payload }: { queue: string; payload: string }) =>
            queueClient.enqueue({
                queue,
                payload: new TextEncoder().encode(payload),
            }),
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ["jobs", variables.queue] });
            queryClient.invalidateQueries({ queryKey: ["queues"] }); // Update counts
        },
    });
}

export function useJobs(queue: string, status: JobStatus, limit: number = 50) {
    return useQuery({
        queryKey: ["jobs", queue, status],
        queryFn: () => queueClient.listJobs({ queue, status, limit }),
        enabled: !!queue,
    });
}

export function useJob(queue: string, id: string) {
    return useQuery({
        queryKey: ["job", queue, id],
        queryFn: () => queueClient.getJob({ queue, id }),
        enabled: !!queue && !!id,
    });
}

