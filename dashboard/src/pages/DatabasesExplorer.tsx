/**
 * Databases Explorer Page
 * 
 * Main interface for managing databases, tables, and executing SQL.
 * Loosely adapted from Localflare's Database Explorer.
 */

import { useState, useMemo, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { HugeiconsIcon } from '@hugeicons/react'
import {
    Database02Icon,
    TableIcon,
    CodeCircleIcon,
    File01Icon,
    PlusSignIcon,
    RefreshIcon,
    Delete02Icon,
    Settings01Icon,
    Table01Icon,
    Clock01Icon,
} from '@hugeicons/core-free-icons'
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from '@/components/ui/sheet'
import { PageHeader } from '@/components/ui/page-header'
import { StatsCard, StatsCardGroup } from '@/components/ui/stats-card'
import {
    ResizableHandle,
    ResizablePanel,
    ResizablePanelGroup,
} from "@/components/ui/resizable"
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import {
    useDatabases,
    useTables,
    useGetTable,
    useListRows,
    useCreateRow,
    useUpdateRow,
    useDeleteRows,
    useExecuteQuery,
    useGenerateDummyData,
    useGetAutocomplete,
} from '@/api/hooks'
import { EditableDataTable } from '@/components/database/EditableDataTable'
import { SQLEditor } from '@/components/database/SQLEditor'
import { TableSchemaPanel } from '@/components/database/TableSchemaPanel'
import { RowEditorDialog } from '@/components/database/RowEditorDialog'
import { QueryHistory } from '@/components/database/QueryHistory'
import type {
    TableSchema,
    RowData,
    CellValue,
    PaginationState,
    QueryHistoryEntry,
    Column,
    Index
} from '@/components/database/types'

// ============================================================================
// Helpers
// ============================================================================

/**
 * Convert Protobuf Value to JS Value
 */
function fromPbValue(value: any): CellValue {
    if (!value || !value.kind) return null

    switch (value.kind.case) {
        case 'nullValue': return null
        case 'numberValue': return value.kind.value
        case 'stringValue': return value.kind.value
        case 'boolValue': return value.kind.value
        case 'structValue': return value.kind.value // simplified
        case 'listValue': return value.kind.value // simplified
        default: return String(value)
    }
}

/**
 * Convert Protobuf Row to RowData
 */
function fromPbRow(row: any): RowData {
    const out: RowData = {}
    if (row.columns) {
        Object.entries(row.columns).forEach(([key, val]) => {
            out[key] = fromPbValue(val)
        })
    }
    return out
}

/**
 * Convert Protobuf Table to TableSchema
 */
function fromPbTable(table: any): TableSchema {
    if (!table) return {
        name: '',
        rowCount: 0,
        sizeBytes: 0,
        columns: [],
        indexes: [],
        primaryKeys: [],
        foreignKeys: [],
    }

    const columns: Column[] = (table.columns || []).map((col: any) => ({
        name: col.name,
        type: col.type,
        primaryKey: col.primaryKey,
        autoIncrement: col.autoIncrement,
        nullable: col.nullable,
        unique: col.unique,
        defaultValue: col.defaultValue,
    }))

    const indexes: Index[] = (table.indexes || []).map((idx: any) => ({
        name: idx.name,
        columns: idx.columns || [],
        unique: idx.unique
    }))

    return {
        name: table.name,
        rowCount: Number(table.rowCount || 0),
        sizeBytes: Number(table.sizeBytes || 0),
        columns,
        indexes,
        primaryKeys: columns.filter((c: Column) => c.primaryKey).map((c: Column) => c.name),
        foreignKeys: [], // Not yet available in proto
    }
}

// ============================================================================
// Main Component
// ============================================================================

export default function DatabasesExplorer() {
    // State
    const [selectedDatabaseId, setSelectedDatabaseId] = useState<string | null>(null)
    const [selectedTableName, setSelectedTableName] = useState<string | null>(null)
    const [activeTab, setActiveTab] = useState<string>('data')

    // Data Table State
    const [pagination, setPagination] = useState<PaginationState>({
        pageIndex: 0,
        pageSize: 50,
        totalRows: 0,
        totalPages: 0,
    })
    const [isRowDialogOpen, setIsRowDialogOpen] = useState(false)
    const [editingRow, setEditingRow] = useState<RowData | null>(null)
    const [serverSideSort, setServerSideSort] = useState(false) // Not fully implemented in backend yet

    // SQL Editor State
    const [sqlQuery, setSqlQuery] = useState('')
    const [queryResults, setQueryResults] = useState<{
        columns: string[]
        rows: RowData[]
        durationMs: number
        error?: string
    } | null>(null)
    const [queryHistory, setQueryHistory] = useState<QueryHistoryEntry[]>([])

    // Queries
    const { data: databases, isLoading: isLoadingDbs } = useDatabases()
    const { data: tables, isLoading: isLoadingTables } = useTables(selectedDatabaseId || '')
    const { data: autocompleteProto } = useGetAutocomplete(selectedDatabaseId || '')

    const autocomplete = useMemo(() => {
        if (!autocompleteProto) return undefined
        const cols: Record<string, string[]> = {}
        Object.entries(autocompleteProto.columns || {}).forEach(([table, list]) => {
            cols[table] = list.values || []
        })
        return {
            tables: autocompleteProto.tables || [],
            columns: cols
        }
    }, [autocompleteProto])

    // Selected Table Data
    const { data: tableDetails, isLoading: isLoadingSchema } = useGetTable(selectedDatabaseId || '', selectedTableName || '')
    const { data: tableRows, isLoading: isLoadingRows, refetch: refetchRows } = useListRows(
        selectedDatabaseId || '',
        selectedTableName || '',
        pagination.pageIndex + 1,
        pagination.pageSize
    )

    // Mutations
    const createRowMutation = useCreateRow()
    const updateRowMutation = useUpdateRow()
    const deleteRowsMutation = useDeleteRows()
    const executeQueryMutation = useExecuteQuery()
    const generateDataMutation = useGenerateDummyData()

    // Select first DB if none selected
    useEffect(() => {
        if (!selectedDatabaseId && databases?.databases && databases.databases.length > 0) {
            setSelectedDatabaseId(databases.databases[0].id)
        }
    }, [databases, selectedDatabaseId])

    // Reset state when table changes
    useEffect(() => {
        setPagination(prev => ({ ...prev, pageIndex: 0 }))
        setQueryResults(null)
        // Don't change tab automatically, user might want to query new table
    }, [selectedTableName])

    // Transform Data
    const schema = useMemo(() => fromPbTable(tableDetails), [tableDetails])
    const rows = useMemo(() => (tableRows?.rows || []).map(fromPbRow), [tableRows])

    // Update pagination total
    useEffect(() => {
        if (tableRows) {
            setPagination(prev => ({
                ...prev,
                totalRows: Number(tableRows.totalCount || 0),
                totalPages: Math.ceil(Number(tableRows.totalCount || 0) / prev.pageSize)
            }))
        }
    }, [tableRows])

    // Handlers
    const handleDatabaseSelect = (id: string) => {
        setSelectedDatabaseId(id)
        setSelectedTableName(null)
        setActiveTab('query') // Default to query for DB level
    }

    const handleTableSelect = (name: string) => {
        setSelectedTableName(name)
        setActiveTab('data')
    }

    const handleExecuteQuery = async () => {
        if (!selectedDatabaseId || !sqlQuery.trim()) return

        const startTime = Date.now()
        try {
            const result = await executeQueryMutation.mutateAsync({
                databaseId: selectedDatabaseId,
                sql: sqlQuery
            })

            const duration = Date.now() - startTime
            const resultRows = (result.rows || []).map(fromPbRow)

            setQueryResults({
                columns: result.columns,
                rows: resultRows,
                durationMs: result.rowsAffected ? 0 : duration, // If DML, simple duration
                error: undefined
            })

            // Add to history
            const entry: QueryHistoryEntry = {
                id: crypto.randomUUID(),
                sql: sqlQuery,
                databaseId: selectedDatabaseId,
                executedAt: new Date(),
                durationMs: duration,
                success: true,
                rowCount: resultRows.length
            }
            setQueryHistory(prev => [entry, ...prev])

            // Refresh table data if we modified current table
            if (selectedTableName && sqlQuery.toUpperCase().includes(selectedTableName.toUpperCase())) {
                refetchRows()
            }

        } catch (err: any) {
            const duration = Date.now() - startTime
            setQueryResults({
                columns: [],
                rows: [],
                durationMs: duration,
                error: err.message
            })

            // Add error to history
            const entry: QueryHistoryEntry = {
                id: crypto.randomUUID(),
                sql: sqlQuery,
                databaseId: selectedDatabaseId,
                executedAt: new Date(),
                durationMs: duration,
                success: false,
                error: err.message
            }
            setQueryHistory(prev => [entry, ...prev])
        }
    }

    const handleCellEdit = async (rowId: string, columnId: string, value: CellValue) => {
        if (!selectedDatabaseId || !selectedTableName || !schema.primaryKeys.length) return

        // Find row to get explicit PKs
        // rowId is simplified string, we need actual PK values passed to updateRow
        // If rowId is complex (composite PK), we might need to parse it or use the row object.
        // simpler: use row object from data if possible.
        // For now, assuming single PK or we pass rowId as primaryKey string to updateRow api

        try {
            await updateRowMutation.mutateAsync({
                databaseId: selectedDatabaseId,
                table: selectedTableName,
                primaryKey: rowId,
                data: { [columnId]: value }
            })
            // Optimistic upate or refetch handled by hook invalidation
        } catch (err) {
            console.error("Failed to update cell:", err)
        }
    }

    const handleSaveRow = async (data: Record<string, CellValue>) => {
        if (!selectedDatabaseId || !selectedTableName) return

        try {
            if (editingRow) {
                // Edit mode
                // Construct PK
                const pkValue = schema.primaryKeys.length === 1
                    ? String(editingRow[schema.primaryKeys[0]])
                    : schema.primaryKeys.map(k => editingRow[k]).join('::')

                await updateRowMutation.mutateAsync({
                    databaseId: selectedDatabaseId,
                    table: selectedTableName,
                    primaryKey: pkValue,
                    data
                })
            } else {
                // Create mode
                await createRowMutation.mutateAsync({
                    databaseId: selectedDatabaseId,
                    table: selectedTableName,
                    data
                })
            }
            setIsRowDialogOpen(false)
            setEditingRow(null)
        } catch (err) {
            console.error("Failed to save row:", err)
        }
    }

    const handleDeleteRow = async (row: RowData) => {
        if (!selectedDatabaseId || !selectedTableName) return
        if (!confirm('Are you sure you want to delete this row?')) return

        const pkValue = schema.primaryKeys.length === 1
            ? String(row[schema.primaryKeys[0]])
            : schema.primaryKeys.map(k => row[k]).join('::')

        try {
            await deleteRowsMutation.mutateAsync({
                databaseId: selectedDatabaseId,
                table: selectedTableName,
                primaryKeys: [pkValue]
            })
        } catch (err) {
            console.error("Failed to delete row:", err)
        }
    }

    const handleGenerateData = async () => {
        if (!selectedDatabaseId || !selectedTableName) return
        try {
            await generateDataMutation.mutateAsync({
                databaseId: selectedDatabaseId,
                table: selectedTableName,
                count: 10
            })
        } catch (err) {
            console.error("Failed to generate data:", err)
        }
    }

    return (
        <div className="flex h-screen w-full flex-col bg-background text-foreground overflow-hidden">
            {/* Header */}
            <div className="p-6 border-b border-border">
                <PageHeader
                    icon={Database02Icon}
                    iconColor="text-blue-500"
                    title="Databases"
                    description="Manage your LocalStack databases"
                />

                {/* Stats */}
                <StatsCardGroup className="mt-6">
                    <StatsCard
                        icon={Database02Icon}
                        iconColor="text-blue-500"
                        label="Databases"
                        value={databases?.databases?.length ?? 0}
                    />
                    <StatsCard
                        icon={Table01Icon}
                        iconColor="text-muted-foreground"
                        label="Tables"
                        value={tables?.tables?.length ?? 0}
                        description={selectedDatabaseId ? `in ${databases?.databases?.find(d => d.id === selectedDatabaseId)?.name || selectedDatabaseId}` : 'Select a database'}
                    />
                    <StatsCard
                        icon={Table01Icon} // Or Rows icon if available
                        iconColor="text-muted-foreground"
                        label="Rows"
                        value={schema?.rowCount?.toLocaleString() ?? 0}
                        description={selectedTableName ? `in ${selectedTableName}` : 'Select a table'}
                    />
                </StatsCardGroup>
            </div>

            <div className="flex-1 flex overflow-hidden">
                <ResizablePanelGroup direction="horizontal">

                    {/* Sidebar */}
                    <ResizablePanel defaultSize={20} className="bg-muted/10 border-r border-border flex flex-col">
                        <div className="p-3 border-b border-border flex items-center justify-between">
                            <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                                Databases
                            </span>
                            <Button size="icon" variant="ghost" className="h-6 w-6">
                                <HugeiconsIcon icon={PlusSignIcon} className="size-4" />
                            </Button>
                        </div>

                        <ScrollArea className="flex-1">
                            <div className="p-2 space-y-4">
                                {/* Database List */}
                                {databases?.databases?.map(db => (
                                    <div key={db.id} className="space-y-1">
                                        <button
                                            onClick={() => handleDatabaseSelect(db.id)}
                                            className={cn(
                                                "w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors",
                                                selectedDatabaseId === db.id
                                                    ? "bg-accent text-accent-foreground font-medium"
                                                    : "hover:bg-muted text-foreground/80"
                                            )}
                                        >
                                            <HugeiconsIcon icon={Database02Icon} className="size-4 opacity-70" />
                                            {db.name}
                                        </button>

                                        {/* Tables List (Nested) */}
                                        {selectedDatabaseId === db.id && (
                                            <div className="ml-3 mt-1 pl-3 border-l border-border space-y-0.5">
                                                {tables?.tables?.map(table => (
                                                    <button
                                                        key={table.name}
                                                        onClick={() => handleTableSelect(table.name)}
                                                        className={cn(
                                                            "w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors",
                                                            selectedTableName === table.name
                                                                ? "bg-accent text-accent-foreground font-medium"
                                                                : "hover:bg-muted text-muted-foreground"
                                                        )}
                                                    >
                                                        <HugeiconsIcon icon={TableIcon} className="size-3.5 opacity-70" />
                                                        {table.name}
                                                        <span className="ml-auto text-[10px] opacity-50">{table.rowCount}</span>
                                                    </button>
                                                ))}
                                                {(!tables?.tables || tables.tables.length === 0) && (
                                                    <div className="px-2 py-1 text-xs text-muted-foreground italic">No tables</div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </ScrollArea>
                    </ResizablePanel>

                    <ResizableHandle withHandle />

                    {/* Main Content */}
                    <ResizablePanel defaultSize={80}>
                        {selectedDatabaseId ? (
                            <Tabs value={activeTab} onValueChange={setActiveTab} className="h-full flex flex-col">
                                <div className="border-b border-border px-4 bg-muted/30 flex items-center justify-between">
                                    <TabsList className="h-11 bg-transparent p-0 gap-4">
                                        <TabsTrigger
                                            value="data"
                                            disabled={!selectedTableName}
                                            className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-11 px-0"
                                        >
                                            <HugeiconsIcon icon={TableIcon} className="size-3.5 mr-1.5" />
                                            Data
                                        </TabsTrigger>
                                        <TabsTrigger
                                            value="query"
                                            className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-11 px-0"
                                        >
                                            <HugeiconsIcon icon={CodeCircleIcon} className="size-3.5 mr-1.5" />
                                            SQL Query
                                        </TabsTrigger>
                                        <TabsTrigger
                                            value="schema"
                                            disabled={!selectedTableName}
                                            className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-11 px-0"
                                        >
                                            <HugeiconsIcon icon={File01Icon} className="size-3.5 mr-1.5" />
                                            Schema
                                        </TabsTrigger>
                                    </TabsList>

                                    <div className="flex items-center gap-2">
                                        {activeTab === 'data' && selectedTableName && (
                                            <Button size="sm" onClick={() => { setEditingRow(null); setIsRowDialogOpen(true); }}>
                                                <HugeiconsIcon icon={PlusSignIcon} className="size-3.5 mr-1.5" />
                                                Add Row
                                            </Button>
                                        )}
                                        {activeTab === 'query' && (
                                            <Button size="sm" onClick={handleExecuteQuery} disabled={!sqlQuery.trim()}>
                                                <HugeiconsIcon icon={Settings01Icon} className="size-3.5 mr-1.5" />
                                                Run
                                            </Button>
                                        )}
                                    </div>
                                </div>

                                <div className="flex-1 bg-muted/5 p-4 overflow-hidden">

                                    {/* Data Tab */}
                                    <TabsContent value="data" className="h-full m-0 data-[state=inactive]:hidden flex flex-col">
                                        {selectedTableName ? (
                                            <EditableDataTable
                                                schema={schema}
                                                data={rows}
                                                isLoading={isLoadingRows}
                                                pagination={pagination}
                                                onPaginationChange={(updates) => setPagination(p => ({ ...p, ...updates }))}
                                                onCellEdit={handleCellEdit}
                                                onRowDelete={handleDeleteRow}
                                                onRowEdit={(row) => { setEditingRow(row); setIsRowDialogOpen(true); }}
                                                onGenerateData={handleGenerateData}
                                                serverSideSort={serverSideSort}
                                                onServerSideSortChange={setServerSideSort}
                                                className="flex-1 bg-background"
                                            />
                                        ) : (
                                            <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground/50">
                                                <HugeiconsIcon icon={TableIcon} className="size-12 mb-4 opacity-20" />
                                                <p>Select a table to view data</p>
                                            </div>
                                        )}
                                    </TabsContent>

                                    {/* Query Tab */}
                                    <TabsContent value="query" className="h-full m-0 data-[state=inactive]:hidden flex flex-col gap-4">
                                        <div className="flex-1 flex flex-col gap-4">
                                            <div className="min-h-[200px] flex flex-col gap-2">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-xs font-medium text-muted-foreground">SQL Editor</span>
                                                    <div className="flex items-center gap-2">
                                                        <Sheet>
                                                            <SheetTrigger asChild>
                                                                <Button variant="ghost" size="sm" className="h-6 text-xs gap-1.5 text-muted-foreground hover:text-foreground">
                                                                    <HugeiconsIcon icon={Clock01Icon} className="size-3" />
                                                                    History
                                                                </Button>
                                                            </SheetTrigger>
                                                            <SheetContent side="right" className="w-[400px] sm:w-[540px] p-0 flex flex-col overflow-hidden">
                                                                <SheetHeader className="px-4 py-3 border-b border-border flex-none">
                                                                    <SheetTitle className="text-sm">Query History</SheetTitle>
                                                                </SheetHeader>
                                                                <div className="flex-1 overflow-hidden">
                                                                    <QueryHistory
                                                                        entries={queryHistory}
                                                                        onSelect={(entry) => {
                                                                            setSqlQuery(entry.sql)
                                                                            if (entry.databaseId !== selectedDatabaseId) {
                                                                                setSelectedDatabaseId(entry.databaseId)
                                                                            }
                                                                        }}
                                                                        onClear={() => setQueryHistory([])}
                                                                        className="h-full border-0 rounded-none w-full"
                                                                    />
                                                                </div>
                                                            </SheetContent>
                                                        </Sheet>
                                                        <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setSqlQuery('')}>Clear</Button>
                                                    </div>
                                                </div>
                                                <SQLEditor
                                                    value={sqlQuery}
                                                    onChange={setSqlQuery}
                                                    onExecute={handleExecuteQuery}
                                                    schema={schema ? [schema] : undefined}
                                                    autocomplete={autocomplete}
                                                    className="flex-1 min-h-[150px]"
                                                    height="100%"
                                                />
                                            </div>

                                            <div className="flex-1 flex flex-col gap-2 min-h-0">
                                                <span className="text-xs font-medium text-muted-foreground">Results</span>
                                                {queryResults ? (
                                                    <div className="flex-1 border border-border rounded-md bg-background overflow-hidden flex flex-col">
                                                        {queryResults.error ? (
                                                            <div className="p-4 text-destructive text-sm font-mono whitespace-pre-wrap">
                                                                {queryResults.error}
                                                            </div>
                                                        ) : (
                                                            <div className="flex-1 overflow-auto">
                                                                <table className="w-full text-xs font-mono">
                                                                    <thead className="bg-muted sticky top-0">
                                                                        <tr>
                                                                            {queryResults.columns.map(col => (
                                                                                <th key={col} className="px-3 py-2 text-left border-b border-border">{col}</th>
                                                                            ))}
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody>
                                                                        {queryResults.rows.map((row, i) => (
                                                                            <tr key={i} className="border-b border-border/50 hover:bg-muted/30">
                                                                                {queryResults.columns.map(col => (
                                                                                    <td key={col} className="px-3 py-1.5 align-top whitespace-pre-wrap">
                                                                                        {String(row[col] ?? 'NULL')}
                                                                                    </td>
                                                                                ))}
                                                                            </tr>
                                                                        ))}
                                                                        {queryResults.rows.length === 0 && (
                                                                            <tr>
                                                                                <td colSpan={queryResults.columns.length || 1} className="p-4 text-center text-muted-foreground">
                                                                                    No results returned ({queryResults.durationMs}ms)
                                                                                </td>
                                                                            </tr>
                                                                        )}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        )}
                                                        {!queryResults.error && (
                                                            <div className="px-3 py-1 bg-muted/30 border-t border-border text-[10px] text-muted-foreground flex justify-between">
                                                                <span>{queryResults.rows.length} rows</span>
                                                                <span>{queryResults.durationMs}ms</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div className="flex-1 border border-border rounded-md bg-muted/5 flex items-center justify-center text-muted-foreground">
                                                        <p>Run a query to see results</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </TabsContent>

                                    {/* Schema Tab */}
                                    <TabsContent value="schema" className="h-full m-0 data-[state=inactive]:hidden">
                                        {selectedTableName ? (
                                            <TableSchemaPanel schema={schema} className="h-full bg-background" />
                                        ) : (
                                            <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground/50">
                                                <p>Select a table to view schema</p>
                                            </div>
                                        )}
                                    </TabsContent>
                                </div>
                            </Tabs>
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center text-muted-foreground">
                                <HugeiconsIcon icon={Database02Icon} className="size-16 mb-4 opacity-20" />
                                <h3 className="text-lg font-medium">Select a Database</h3>
                                <p className="text-sm opacity-70">Choose a database from the sidebar to get started</p>
                            </div>
                        )}
                    </ResizablePanel>

                </ResizablePanelGroup>
            </div>

            {/* Row Editor Dialog */}
            <RowEditorDialog
                open={isRowDialogOpen}
                onOpenChange={setIsRowDialogOpen}
                schema={schema}
                row={editingRow}
                onSave={handleSaveRow}
                isSaving={createRowMutation.isPending || updateRowMutation.isPending}
            />
        </div>
    )
}
