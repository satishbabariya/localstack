import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTables, useExecuteQuery } from "@/api/hooks";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Database02Icon, PlayIcon, TableIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";

export default function DatabaseDetailsPage() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { data: tablesData, isLoading: isLoadingTables } = useTables(id || "");
    const executeQuery = useExecuteQuery();

    const [sql, setSql] = useState("SELECT * FROM information_schema.tables;");
    const [queryResult, setQueryResult] = useState<any>(null);
    const [error, setError] = useState<string | null>(null);

    const handleRunQuery = async () => {
        if (!id || !sql) return;
        setError(null);
        try {
            const result = await executeQuery.mutateAsync({ databaseId: id, sql });
            setQueryResult(result);
        } catch (err: any) {
            setError(err.message || "Failed to execute query");
            setQueryResult(null);
        }
    };

    const tableColumns = [
        {
            key: "name",
            header: "Table Name",
            render: (val: string) => <span className="font-medium font-mono">{val}</span>,
        },
        {
            key: "rowCount",
            header: "Rows (Est.)",
            render: (val: number) => <span className="text-muted-foreground">{Number(val).toLocaleString()}</span>,
        },
        {
            key: "sizeBytes",
            header: "Size",
            render: (val: number) => <span className="text-muted-foreground">{(Number(val) / 1024).toFixed(2)} KB</span>,
        },
    ];

    // Dynamic columns for query results
    const resultColumns = queryResult?.columns?.map((col: string) => ({
        key: col,
        header: col,
        render: (val: any) => {
            if (val === undefined || val === null) return <span className="text-muted-foreground italic">null</span>;
            // Handle structured values from protobuf
            if (val && typeof val === 'object') {
                if (val.kindCase === 'stringValue') return val.stringValue;
                if (val.kindCase === 'numberValue') return val.numberValue;
                if (val.kindCase === 'boolValue') return String(val.boolValue);
                if (val.kindCase === 'nullValue') return <span className="text-muted-foreground italic">null</span>;
                return JSON.stringify(val);
            }
            return String(val);
        }
    })) || [];

    // Transform rows for data table
    const resultRows = queryResult?.rows?.map((row: any) => {
        const rowData: Record<string, any> = {};
        Object.entries(row.columns).forEach(([key, value]) => {
            rowData[key] = value;
        });
        return rowData;
    }) || [];

    return (
        <div className="h-full flex flex-col">
            <div className="p-6 border-b border-border">
                <PageHeader
                    title={id || "Database"}
                    description="Database details and SQL execution"
                    icon={Database02Icon}
                    backUrl="/databases"
                />
            </div>

            <div className="flex-1 p-6 overflow-hidden flex flex-col">
                <Tabs defaultValue="tables" className="h-full flex flex-col">
                    <TabsList>
                        <TabsTrigger value="tables">Tables</TabsTrigger>
                        <TabsTrigger value="query">SQL Studio</TabsTrigger>
                    </TabsList>

                    <TabsContent value="tables" className="flex-1 overflow-auto mt-4">
                        <DataTable
                            columns={tableColumns}
                            data={tablesData?.tables || []}
                            isLoading={isLoadingTables}
                            emptyTitle="No tables found"
                            emptyIcon={TableIcon}
                            onRowClick={(row) => navigate(`/databases/${id}/tables/${row.name}`)}
                        />
                    </TabsContent>

                    <TabsContent value="query" className="flex-1 flex flex-col gap-4 mt-4 overflow-hidden">
                        <div className="flex flex-col gap-2 p-1">
                            <Textarea
                                value={sql}
                                onChange={(e) => setSql(e.target.value)}
                                className="font-mono min-h-[150px]"
                                placeholder="Enter SQL query..."
                            />
                            <div className="flex justify-end">
                                <Button onClick={handleRunQuery} disabled={executeQuery.isPending}>
                                    <HugeiconsIcon icon={PlayIcon} className="size-4 mr-1" />
                                    {executeQuery.isPending ? "Running..." : "Run Query"}
                                </Button>
                            </div>
                        </div>

                        {error && (
                            <div className="p-4 rounded-md bg-red-500/10 text-red-500 text-sm font-mono border border-red-500/20">
                                {error}
                            </div>
                        )}

                        {queryResult && (
                            <div className="flex-1 overflow-auto border border-border rounded-md">
                                <DataTable
                                    columns={resultColumns}
                                    data={resultRows}
                                    emptyTitle="No results"
                                />
                            </div>
                        )}
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}
