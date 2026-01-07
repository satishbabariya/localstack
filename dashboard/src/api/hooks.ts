import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { createPromiseClient } from "@connectrpc/connect";
import { transport } from "./transport";
import { DatabaseService } from "./gen/proto/localstack/database/v1/database_connect";
import { KVService } from "./gen/proto/localstack/kv/v1/kv_connect";
import { StorageService } from "./gen/proto/localstack/storage/v1/storage_connect";
import { LogsService } from "./gen/proto/localstack/logs/v1/logs_connect";

const dbClient = createPromiseClient(DatabaseService, transport);
const kvClient = createPromiseClient(KVService, transport);
const storageClient = createPromiseClient(StorageService, transport);
export const logsClient = createPromiseClient(LogsService, transport);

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
