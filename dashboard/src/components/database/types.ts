/**
 * Database UI Types
 * 
 * Adapted from Localflare Database components for LocalStack.
 */

// ============================================================================
// Database & Schema Types
// ============================================================================

export interface Database {
    id: string
    name: string
    provider: string
    createdAt?: Date
}

export interface Column {
    name: string
    type: string
    primaryKey: boolean
    autoIncrement: boolean
    nullable: boolean
    unique: boolean
    defaultValue?: string
}

export interface Index {
    name: string
    columns: string[]
    unique: boolean
}

export interface ForeignKey {
    // Not currently fully supported in proto, but keeping for UI compatibility
    table: string
    from: string
    to: string
    onUpdate?: string
    onDelete?: string
}

export interface TableSchema {
    name: string
    rowCount: number
    sizeBytes: number
    columns: Column[]
    indexes: Index[]
    // Computed properties helpers
    primaryKeys: string[] // Derived from columns.primaryKey
    foreignKeys: ForeignKey[] // Placeholder
}

// ============================================================================
// Row & Data Types
// ============================================================================

/**
 * Generic row data type
 * Maps to google.protobuf.Value
 */
export type RowData = Record<string, any>

export type CellValue = string | number | boolean | null | undefined | object

/**
 * Editable cell state for inline editing
 */
export interface EditableCellState {
    rowIndex: number
    columnId: string
    originalValue: CellValue
    currentValue: CellValue
    isEditing: boolean
    isDirty: boolean
}

/**
 * Row selection state for bulk operations
 */
export interface RowSelectionState {
    [rowId: string]: boolean
}

// ============================================================================
// Query Types
// ============================================================================

export interface QueryResult {
    columns: string[]
    rows: RowData[]
    durationMs: number
    rowsAffected: number
    error?: string
}

export interface QueryHistoryEntry {
    id: string
    sql: string
    databaseId: string
    executedAt: Date
    durationMs: number
    error?: string
    success: boolean
    rowCount?: number
}

// ============================================================================
// UI State Types
// ============================================================================

export type SortDirection = 'asc' | 'desc' | null

export interface ColumnSort {
    columnId: string
    direction: SortDirection
}

export type FilterOperator = 'equals' | 'notEquals' | 'contains' | 'startsWith' | 'isNull' | 'isNotNull'

export interface ColumnFilter {
    columnId: string
    value: string
    operator: FilterOperator
}

export interface PaginationState {
    pageIndex: number
    pageSize: number
    totalRows: number
    totalPages: number
}

// ============================================================================
// Component Props Types
// ============================================================================

export interface SQLEditorProps {
    value: string
    onChange: (sql: string) => void
    onExecute?: () => void
    schema?: TableSchema[]
    autocomplete?: {
        tables: string[]
        columns: Record<string, string[]>
    }
    placeholder?: string
    disabled?: boolean
    height?: string | number
    className?: string
}

export interface EditableDataTableProps {
    schema: TableSchema
    data: RowData[]
    isLoading?: boolean
    pagination: PaginationState
    onPaginationChange: (pagination: Partial<PaginationState>) => void
    onCellEdit?: (rowId: string, columnId: string, value: CellValue) => void
    onRowDelete?: (row: RowData) => void
    onRowEdit?: (row: RowData) => void
    onSelectionChange?: (selectedRows: RowSelectionState) => void
    editable?: boolean
    onSortingChange?: (sorting: ColumnSort[]) => void
    serverSideSort?: boolean
    onServerSideSortChange?: (enabled: boolean) => void
    onGenerateData?: () => void
    className?: string
}

export interface RowEditorDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    schema: TableSchema
    row?: RowData | null
    onSave: (data: Record<string, CellValue>) => void
    isSaving?: boolean
}

export interface QueryHistoryProps {
    entries: QueryHistoryEntry[]
    onSelect: (entry: QueryHistoryEntry) => void
    onClear?: () => void
    maxEntries?: number
    className?: string
}

export interface TableSchemaPanelProps {
    schema: TableSchema
    className?: string
}
