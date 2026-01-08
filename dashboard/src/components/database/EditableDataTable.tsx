/**
 * Editable Data Table Component
 *
 * A full-featured data table built on TanStack Table with:
 * - Inline cell editing
 * - Row selection for bulk operations
 * - Sorting (client-side and server-side)
 * - Column resizing
 * - Column visibility controls
 * - Global search
 * - Column-level filtering
 * - Pagination
 * - Responsive design
 */

import { useMemo, useCallback, useState, useEffect } from 'react'
import {
    useReactTable,
    getCoreRowModel,
    getSortedRowModel,
    getFilteredRowModel,
    flexRender,
    type ColumnDef,
    type SortingState,
    type RowSelectionState,
    type VisibilityState,
    type ColumnSizingState,
} from '@tanstack/react-table'
import { HugeiconsIcon } from '@hugeicons/react'
import {
    ArrowUp01Icon,
    ArrowDown01Icon,
    ArrowUpDownIcon,
    Delete02Icon,
    Edit02Icon,
    Copy01Icon,
    Tick01Icon,
    Search01Icon,
    FilterIcon,
    ViewIcon,
    Cancel01Icon,
    DatabaseIcon,
    SparklesIcon,
} from '@hugeicons/core-free-icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { EditableCell } from './EditableCell'
import type { RowData, CellValue, TableSchema, PaginationState, FilterOperator, ColumnFilter, EditableDataTableProps } from './types'

// ============================================================================
// Types
// ============================================================================

const FILTER_OPERATORS: { value: FilterOperator; label: string }[] = [
    { value: 'equals', label: 'Equals' },
    { value: 'notEquals', label: 'Not equals' },
    { value: 'contains', label: 'Contains' },
    { value: 'startsWith', label: 'Starts with' },
    { value: 'isNull', label: 'Is null' },
    { value: 'isNotNull', label: 'Is not null' },
]

// ============================================================================
// Debounce Hook
// ============================================================================

function useDebounce<T>(value: T, delay: number): T {
    const [debouncedValue, setDebouncedValue] = useState<T>(value)

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedValue(value), delay)
        return () => clearTimeout(timer)
    }, [value, delay])

    return debouncedValue
}

// ============================================================================
// Column Filter Popover Component
// ============================================================================

interface ColumnFilterPopoverProps {
    columnId: string
    columnName: string
    filter: ColumnFilter | undefined
    onFilterChange: (filter: ColumnFilter | null) => void
}

function ColumnFilterPopover({ columnId, columnName, filter, onFilterChange }: ColumnFilterPopoverProps) {
    const [open, setOpen] = useState(false)
    const [operator, setOperator] = useState<FilterOperator>(filter?.operator || 'contains')
    const [value, setValue] = useState(filter?.value || '')

    const handleApply = () => {
        if (operator === 'isNull' || operator === 'isNotNull') {
            onFilterChange({ columnId, operator, value: '' })
        } else if (value.trim()) {
            onFilterChange({ columnId, operator, value: value.trim() })
        }
        setOpen(false)
    }

    const handleClear = () => {
        onFilterChange(null)
        setOperator('contains')
        setValue('')
        setOpen(false)
    }

    const needsValue = operator !== 'isNull' && operator !== 'isNotNull'

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    className={cn(
                        "p-0.5 rounded hover:bg-accent transition-colors",
                        filter && "text-primary"
                    )}
                    title={filter ? `Filtered: ${filter.operator} ${filter.value}` : 'Filter column'}
                >
                    <HugeiconsIcon icon={FilterIcon} className="size-3" />
                </button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-3" align="start">
                <div className="space-y-3">
                    <div className="text-xs font-medium text-muted-foreground">
                        Filter: {columnName}
                    </div>

                    <select
                        value={operator}
                        onChange={(e) => setOperator(e.target.value as FilterOperator)}
                        className="w-full h-8 px-2 text-xs border border-border rounded bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                    >
                        {FILTER_OPERATORS.map(op => (
                            <option key={op.value} value={op.value}>{op.label}</option>
                        ))}
                    </select>

                    {needsValue && (
                        <Input
                            placeholder="Filter value..."
                            value={value}
                            onChange={(e) => setValue(e.target.value)}
                            className="h-8 text-xs"
                            onKeyDown={(e) => e.key === 'Enter' && handleApply()}
                        />
                    )}

                    <div className="flex gap-2">
                        <Button size="sm" className="flex-1 h-7 text-xs" onClick={handleApply}>
                            Apply
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={handleClear}>
                            Clear
                        </Button>
                    </div>
                </div>
            </PopoverContent>
        </Popover>
    )
}

// ============================================================================
// Pagination Component
// ============================================================================

interface PaginationControlsProps {
    pagination: PaginationState
    onPageChange: (page: number) => void
    onPageSizeChange: (size: number) => void
}

function PaginationControls({
    pagination,
    onPageChange,
    onPageSizeChange
}: PaginationControlsProps) {
    const { pageIndex, pageSize, totalRows, totalPages } = pagination
    const startRow = pageIndex * pageSize + 1
    const endRow = Math.min((pageIndex + 1) * pageSize, totalRows)

    return (
        <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/30">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>
                    {totalRows > 0 ? (
                        <>Showing {startRow}-{endRow} of {totalRows} rows</>
                    ) : (
                        'No rows'
                    )}
                </span>
                <span className="text-border">|</span>
                <select
                    value={pageSize}
                    onChange={(e) => onPageSizeChange(Number(e.target.value))}
                    className="bg-transparent border border-border rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                >
                    {[25, 50, 100, 250].map(size => (
                        <option key={size} value={size}>{size} per page</option>
                    ))}
                </select>
            </div>

            <div className="flex items-center gap-1">
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onPageChange(0)}
                    disabled={pageIndex === 0}
                    className="h-7 px-2 text-xs"
                >
                    First
                </Button>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onPageChange(pageIndex - 1)}
                    disabled={pageIndex === 0}
                    className="h-7 px-2 text-xs"
                >
                    Prev
                </Button>
                <span className="px-3 text-xs text-muted-foreground">
                    Page {pageIndex + 1} of {totalPages || 1}
                </span>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onPageChange(pageIndex + 1)}
                    disabled={pageIndex >= totalPages - 1}
                    className="h-7 px-2 text-xs"
                >
                    Next
                </Button>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onPageChange(totalPages - 1)}
                    disabled={pageIndex >= totalPages - 1}
                    className="h-7 px-2 text-xs"
                >
                    Last
                </Button>
            </div>
        </div>
    )
}

// ============================================================================
// Row Actions Component
// ============================================================================

interface RowActionsProps {
    row: RowData
    onEdit?: () => void
    onDelete?: () => void
}

function RowActions({ row, onEdit, onDelete }: RowActionsProps) {
    const [copied, setCopied] = useState(false)

    const handleCopy = useCallback(() => {
        navigator.clipboard.writeText(JSON.stringify(row, null, 2))
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
    }, [row])

    return (
        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
            {onEdit && (
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={onEdit}
                    title="Edit row"
                >
                    <HugeiconsIcon icon={Edit02Icon} className="size-3.5" strokeWidth={2} />
                </Button>
            )}
            <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={handleCopy}
                title="Copy as JSON"
            >
                <HugeiconsIcon
                    icon={copied ? Tick01Icon : Copy01Icon}
                    className={cn("size-3.5", copied && "text-green-500")}
                    strokeWidth={2}
                />
            </Button>
            {onDelete && (
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 hover:text-destructive"
                    onClick={onDelete}
                    title="Delete row"
                >
                    <HugeiconsIcon icon={Delete02Icon} className="size-3.5" strokeWidth={2} />
                </Button>
            )}
        </div>
    )
}

// ============================================================================
// Custom Filter Function
// ============================================================================

function applyColumnFilters(data: RowData[], filters: ColumnFilter[]): RowData[] {
    if (filters.length === 0) return data

    return data.filter(row => {
        return filters.every(filter => {
            const cellValue = row[filter.columnId]
            const strValue = (cellValue === null || cellValue === undefined) ? '' : String(cellValue).toLowerCase()
            const filterValue = filter.value.toLowerCase()

            switch (filter.operator) {
                case 'equals':
                    return strValue === filterValue
                case 'notEquals':
                    return strValue !== filterValue
                case 'contains':
                    return strValue.includes(filterValue)
                case 'startsWith':
                    return strValue.startsWith(filterValue)
                case 'isNull':
                    return cellValue === null || cellValue === undefined
                case 'isNotNull':
                    return cellValue !== null && cellValue !== undefined
                default:
                    return true
            }
        })
    })
}

// ============================================================================
// Main Component
// ============================================================================

export function EditableDataTable({
    schema,
    data,
    isLoading = false,
    pagination,
    onPaginationChange,
    onCellEdit,
    onRowDelete,
    onRowEdit,
    editable = true,
    onSortingChange,
    serverSideSort = false,
    onServerSideSortChange,
    onGenerateData,
    className,
}: EditableDataTableProps) {
    const [sorting, setSorting] = useState<SortingState>([])
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({})
    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})
    const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({})
    const [globalFilter, setGlobalFilter] = useState('')
    const [columnFilters, setColumnFilters] = useState<ColumnFilter[]>([])

    const debouncedGlobalFilter = useDebounce(globalFilter, 300)

    // Notify parent of sorting changes for server-side sorting
    useEffect(() => {
        if (serverSideSort && onSortingChange) {
            // Map tanstack sort state to our ColumnSort type
            const mappedSort = sorting.map(s => ({
                columnId: s.id,
                direction: s.desc ? 'desc' : 'asc'
            })) as any
            // Actually user passed handler expects ColumnSort[], but our prop type is defined.
            // The original file used specific type adapter, but here we can expose raw or mapped.
            // Let's pass the mapping. ColumnSort matches { columnId, direction }
            onSortingChange(mappedSort)
        }
    }, [sorting, serverSideSort, onSortingChange])

    // Get primary key column(s) for row identification
    const getRowId = useCallback((row: RowData): string => {
        if (schema.primaryKeys.length === 0) {
            return JSON.stringify(row)
        }
        if (schema.primaryKeys.length === 1) {
            return String(row[schema.primaryKeys[0]])
        }
        return schema.primaryKeys.map(pk => row[pk]).join('::')
    }, [schema.primaryKeys])

    // Apply column filters manually (client-side)
    const filteredData = useMemo(() => {
        let result = data

        // Apply column filters
        result = applyColumnFilters(result, columnFilters)

        // Apply global filter
        if (debouncedGlobalFilter) {
            const search = debouncedGlobalFilter.toLowerCase()
            result = result.filter(row =>
                Object.values(row).some(val =>
                    (val !== null && val !== undefined) && String(val).toLowerCase().includes(search)
                )
            )
        }

        return result
    }, [data, columnFilters, debouncedGlobalFilter])

    // Handle column filter changes
    const handleColumnFilterChange = useCallback((columnId: string, filter: ColumnFilter | null) => {
        setColumnFilters(prev => {
            if (filter === null) {
                return prev.filter(f => f.columnId !== columnId)
            }
            const existing = prev.findIndex(f => f.columnId === columnId)
            if (existing >= 0) {
                const updated = [...prev]
                updated[existing] = filter
                return updated
            }
            return [...prev, filter]
        })
    }, [])

    // Get filter for a specific column
    const getColumnFilter = useCallback((columnId: string) => {
        return columnFilters.find(f => f.columnId === columnId)
    }, [columnFilters])

    // Build columns from schema
    const columns = useMemo<ColumnDef<RowData>[]>(() => {
        const cols: ColumnDef<RowData>[] = [
            // Selection column
            {
                id: 'select',
                header: ({ table }) => (
                    <input
                        type="checkbox"
                        checked={table.getIsAllRowsSelected()}
                        onChange={table.getToggleAllRowsSelectedHandler()}
                        className="rounded border-border"
                    />
                ),
                cell: ({ row }) => (
                    <input
                        type="checkbox"
                        checked={row.getIsSelected()}
                        onChange={row.getToggleSelectedHandler()}
                        className="rounded border-border"
                    />
                ),
                size: 40,
                minSize: 40,
                maxSize: 40,
                enableSorting: false,
                enableResizing: false,
                enableHiding: false,
            },
        ]

        // Data columns
        for (const col of schema.columns) {
            const isPK = schema.primaryKeys.includes(col.name)

            cols.push({
                id: col.name,
                accessorKey: col.name,
                header: ({ column }) => {
                    const sorted = column.getIsSorted()
                    return (
                        <div className="flex items-center gap-1.5">
                            <button
                                className="flex items-center gap-1 hover:text-foreground transition-colors group/sort"
                                onClick={() => column.toggleSorting()}
                                title={sorted ? `Sorted ${sorted}ending` : 'Click to sort'}
                            >
                                <span className={cn(isPK && 'text-primary')}>{col.name}</span>
                                {isPK && <span className="text-[9px] text-primary/60 ml-0.5">PK</span>}
                                <span className="text-[9px] text-muted-foreground/60 ml-1">
                                    {col.type.toUpperCase()}
                                </span>
                                {/* Sort indicator - always visible */}
                                <span className={cn(
                                    "inline-flex items-center justify-center size-4 rounded transition-colors",
                                    sorted ? "text-primary bg-primary/10" : "text-muted-foreground/40 group-hover/sort:text-muted-foreground group-hover/sort:bg-muted"
                                )}>
                                    {sorted === 'asc' ? (
                                        <HugeiconsIcon icon={ArrowUp01Icon} className="size-3" />
                                    ) : sorted === 'desc' ? (
                                        <HugeiconsIcon icon={ArrowDown01Icon} className="size-3" />
                                    ) : (
                                        <HugeiconsIcon icon={ArrowUpDownIcon} className="size-3" />
                                    )}
                                </span>
                            </button>
                            <ColumnFilterPopover
                                columnId={col.name}
                                columnName={col.name}
                                filter={getColumnFilter(col.name)}
                                onFilterChange={(filter) => handleColumnFilterChange(col.name, filter)}
                            />
                        </div>
                    )
                },
                cell: ({ row }) => {
                    const value = row.getValue(col.name) as CellValue
                    const rowId = getRowId(row.original)

                    return (
                        <EditableCell
                            value={value}
                            column={col}
                            editable={editable}
                            isPrimaryKey={isPK}
                            onSave={(newValue) => {
                                onCellEdit?.(rowId, col.name, newValue)
                            }}
                        />
                    )
                },
                enableSorting: true,
                enableResizing: true,
                enableHiding: true,
                size: 150,
                minSize: 80,
                maxSize: 400,
            })
        }

        // Actions column
        cols.push({
            id: 'actions',
            header: () => null,
            cell: ({ row }) => (
                <RowActions
                    row={row.original}
                    onEdit={onRowEdit ? () => onRowEdit(row.original) : undefined}
                    onDelete={onRowDelete ? () => onRowDelete(row.original) : undefined}
                />
            ),
            size: 100,
            minSize: 100,
            maxSize: 100,
            enableSorting: false,
            enableResizing: false,
            enableHiding: false,
        })

        return cols
    }, [schema, editable, getRowId, onCellEdit, onRowDelete, onRowEdit, getColumnFilter, handleColumnFilterChange])

    // Handle sorting change - update local state and notify parent for server-side sorting
    const handleSortingChange = useCallback((updater: SortingState | ((old: SortingState) => SortingState)) => {
        const newSorting = typeof updater === 'function' ? updater(sorting) : updater
        setSorting(newSorting)
        // Parent notification already handled in useEffect
    }, [sorting])

    // Initialize table
    const table = useReactTable({
        data: filteredData,
        columns,
        state: {
            sorting,
            rowSelection,
            columnVisibility,
            columnSizing,
        },
        onSortingChange: handleSortingChange,
        onRowSelectionChange: setRowSelection,
        onColumnVisibilityChange: setColumnVisibility,
        onColumnSizingChange: setColumnSizing,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: serverSideSort ? undefined : getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getRowId: (row) => getRowId(row),
        enableRowSelection: true,
        enableColumnResizing: true,
        columnResizeMode: 'onChange',
    })

    // Handle pagination
    const handlePageChange = useCallback((pageIndex: number) => {
        onPaginationChange({ pageIndex })
    }, [onPaginationChange])

    const handlePageSizeChange = useCallback((pageSize: number) => {
        onPaginationChange({ pageSize, pageIndex: 0 })
    }, [onPaginationChange])

    // Clear all filters
    const clearAllFilters = useCallback(() => {
        setColumnFilters([])
        setGlobalFilter('')
    }, [])

    // Loading skeleton
    if (isLoading) {
        return (
            <div className={cn("border border-border rounded-lg overflow-hidden", className)}>
                <div className="animate-pulse">
                    <div className="h-12 bg-muted/50 border-b border-border" />
                    <div className="h-10 bg-muted/50 border-b border-border" />
                    {[...Array(5)].map((_, i) => (
                        <div key={i} className="h-10 border-b border-border flex">
                            {[...Array(schema.columns.length + 2)].map((_, j) => (
                                <div key={j} className="flex-1 p-3">
                                    <div className="h-4 bg-muted rounded" />
                                </div>
                            ))}
                        </div>
                    ))}
                </div>
            </div>
        )
    }

    // Selected rows count
    const selectedCount = Object.keys(rowSelection).length
    const hasFilters = columnFilters.length > 0 || globalFilter.length > 0

    return (
        <div className={cn("border border-border rounded-lg overflow-hidden flex flex-col", className)}>
            {/* Toolbar */}
            <div className="px-4 py-2 border-b border-border bg-muted/30 flex items-center gap-3 flex-wrap">
                {/* Search */}
                <div className="relative flex-1 min-w-[200px] max-w-[300px]">
                    <HugeiconsIcon
                        icon={Search01Icon}
                        className="size-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                        placeholder="Search all columns..."
                        value={globalFilter}
                        onChange={(e) => setGlobalFilter(e.target.value)}
                        className="h-8 pl-8 text-xs"
                    />
                </div>

                {/* Column Visibility */}
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                            <HugeiconsIcon icon={ViewIcon} className="size-3.5" />
                            Columns
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuLabel className="text-xs">Toggle columns</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        {table
                            .getAllColumns()
                            .filter(column => column.getCanHide())
                            .map(column => (
                                <DropdownMenuCheckboxItem
                                    key={column.id}
                                    className="text-xs capitalize"
                                    checked={column.getIsVisible()}
                                    onCheckedChange={(value) => column.toggleVisibility(!!value)}
                                >
                                    {column.id}
                                </DropdownMenuCheckboxItem>
                            ))}
                    </DropdownMenuContent>
                </DropdownMenu>

                {/* Generate Data Button */}
                {onGenerateData && (
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5"
                        onClick={onGenerateData}
                    >
                        <HugeiconsIcon icon={SparklesIcon} className="size-3.5" />
                        Generate Data
                    </Button>
                )}

                {/* Filter count badge */}
                {hasFilters && (
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5"
                        onClick={clearAllFilters}
                    >
                        <HugeiconsIcon icon={FilterIcon} className="size-3.5" />
                        Filters ({columnFilters.length + (globalFilter ? 1 : 0)})
                        <HugeiconsIcon icon={Cancel01Icon} className="size-3" />
                    </Button>
                )}

                {/* Server-side sort toggle */}
                {onServerSideSortChange && (
                    <div className="flex items-center gap-2 ml-auto">
                        <Checkbox
                            id="server-sort"
                            checked={serverSideSort}
                            onCheckedChange={(checked) => onServerSideSortChange(!!checked)}
                        />
                        <Label
                            htmlFor="server-sort"
                            className="text-xs text-muted-foreground cursor-pointer"
                            title="When enabled, sorting queries the database with ORDER BY to sort across all pages. When disabled, only the current page is sorted."
                        >
                            <span className="flex items-center gap-1">
                                <HugeiconsIcon icon={DatabaseIcon} className="size-3" />
                                <span>Sort via DB</span>
                                <span className="text-[10px] opacity-60">(ORDER BY)</span>
                            </span>
                        </Label>
                    </div>
                )}
            </div>

            {/* Bulk actions toolbar */}
            {selectedCount > 0 && (
                <div className="px-4 py-2 bg-primary/10 border-b border-border flex items-center gap-3">
                    <span className="text-xs font-medium">
                        {selectedCount} row{selectedCount !== 1 ? 's' : ''} selected
                    </span>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-destructive hover:text-destructive"
                        onClick={() => {
                            const selectedRows = table.getSelectedRowModel().rows
                            selectedRows.forEach(row => onRowDelete?.(row.original))
                            setRowSelection({})
                        }}
                    >
                        <HugeiconsIcon icon={Delete02Icon} className="size-3.5 mr-1" strokeWidth={2} />
                        Delete Selected
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => setRowSelection({})}
                    >
                        Clear Selection
                    </Button>
                </div>
            )}

            {/* Main Table */}
            <div className="flex-1 overflow-auto">
                <table className="w-full border-collapse text-xs">
                    <thead className="bg-muted/50 sticky top-0 z-10">
                        {table.getHeaderGroups().map(headerGroup => (
                            <tr key={headerGroup.id} className="border-b border-border">
                                {headerGroup.headers.map(header => (
                                    <th
                                        key={header.id}
                                        className="h-9 px-4 text-left font-medium text-muted-foreground select-none"
                                        style={{ width: header.getSize() }}
                                    >
                                        {!header.isPlaceholder &&
                                            flexRender(
                                                header.column.columnDef.header,
                                                header.getContext()
                                            )}
                                        {header.column.getCanResize() && (
                                            <div
                                                onMouseDown={header.getResizeHandler()}
                                                onTouchStart={header.getResizeHandler()}
                                                className={cn(
                                                    "absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-primary/50 touch-none",
                                                    header.column.getIsResizing() && "bg-primary"
                                                )}
                                            />
                                        )}
                                    </th>
                                ))}
                            </tr>
                        ))}
                    </thead>
                    <tbody className="bg-card divide-y divide-border">
                        {table.getRowModel().rows.length > 0 ? (
                            table.getRowModel().rows.map(row => (
                                <tr
                                    key={row.id}
                                    className={cn(
                                        "hover:bg-muted/30 transition-colors group",
                                        (row.getIsSelected()) && "bg-muted/50"
                                    )}
                                >
                                    {row.getVisibleCells().map(cell => (
                                        <td
                                            key={cell.id}
                                            className="px-4 py-1.5 overflow-hidden"
                                            style={{ width: cell.column.getSize() }}
                                        >
                                            {flexRender(
                                                cell.column.columnDef.cell,
                                                cell.getContext()
                                            )}
                                        </td>
                                    ))}
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td
                                    colSpan={columns.length}
                                    className="h-24 text-center text-muted-foreground"
                                >
                                    No rows found.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            <PaginationControls
                pagination={pagination}
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
            />
        </div>
    )
}

export default EditableDataTable
