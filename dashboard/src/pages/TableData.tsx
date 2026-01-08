import { useState } from "react";
import { useParams } from "react-router-dom";
import { useListRows, useGetTable, useUpdateRow, useCreateRow, useDeleteRows } from "@/api/hooks";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Delete02Icon, ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
    DialogFooter
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

export default function TableDataPage() {
    const { id: databaseId, table } = useParams<{ id: string; table: string }>();
    const [page, setPage] = useState(1);
    const pageSize = 50;

    const { data: tableInfo } = useGetTable(databaseId || "", table || "");
    const { data: rowsData, isLoading, refetch } = useListRows(databaseId || "", table || "", page, pageSize);
    const updateRow = useUpdateRow();
    const createRow = useCreateRow();
    const deleteRow = useDeleteRows();

    const [editingCell, setEditingCell] = useState<{ rowKey: string; col: string } | null>(null);
    const [editValue, setEditValue] = useState("");
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [newRowData, setNewRowData] = useState<Record<string, any>>({});

    // Identify Primary Key column
    const pkColumn = tableInfo?.columns?.find(c => c.primaryKey)?.name || "id";

    // Handle Inline Edit
    const handleCellClick = (row: any, col: string, value: any) => {
        setEditingCell({ rowKey: getRowKey(row), col });
        setEditValue(String(value));
    };

    const handleEditComplete = async () => {
        if (!editingCell || !databaseId || !table) return;

        try {
            await updateRow.mutateAsync({
                databaseId,
                table,
                primaryKey: editingCell.rowKey,
                data: { [editingCell.col]: editValue }
            });
            setEditingCell(null);
        } catch (e) {
            console.error("Update failed", e);
        }
    };

    const handleCreateRow = async () => {
        if (!databaseId || !table) return;
        try {
            await createRow.mutateAsync({
                databaseId,
                table,
                data: newRowData
            });
            setIsCreateOpen(false);
            setNewRowData({});
        } catch (e) {
            console.error("Create failed", e);
        }
    };

    const handleDeleteRow = async (pk: string) => {
        if (!databaseId || !table) return;
        if (!confirm("Are you sure you want to delete this row?")) return;
        try {
            await deleteRow.mutateAsync({
                databaseId,
                table,
                primaryKeys: [pk]
            });
        } catch (e) {
            console.error("Delete failed", e);
        }
    };

    const getRowKey = (row: any) => {
        // Backend returns "columns" map
        if (row.columns && row.columns[pkColumn]) {
            const val = row.columns[pkColumn];
            if (val.kindCase === 'stringValue') return val.stringValue;
            if (val.kindCase === 'numberValue') return String(val.numberValue);
        }
        return "unknown";
    };

    const columns = tableInfo?.columns?.map(col => ({
        key: col.name,
        header: col.name,
        render: (val: any, row: any) => {
            const cellVal = extractValue(row.columns?.[col.name]);

            // Safer check for editingCell
            const isEditing = editingCell && editingCell.rowKey === getRowKey(row) && editingCell.col === col.name;

            if (isEditing) {
                return (
                    <Input
                        value={editValue}
                        onChange={e => setEditValue(e.target.value)}
                        onBlur={handleEditComplete}
                        onKeyDown={e => e.key === 'Enter' && handleEditComplete()}
                        autoFocus
                        className="h-8"
                    />
                );
            }

            return (
                <div
                    className="cursor-pointer hover:bg-muted/50 p-1 rounded"
                    onClick={() => handleCellClick(row, col.name, cellVal)}
                >
                    {cellVal === null ? <span className="text-muted-foreground italic">NULL</span> : String(cellVal)}
                </div>
            );
        }
    })) || [];

    const columnsWithActions = [
        ...columns,
        {
            key: "actions",
            header: "",
            width: "50px",
            render: (_: any, row: any) => (
                <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); handleDeleteRow(getRowKey(row)); }}>
                    <HugeiconsIcon icon={Delete02Icon} className="size-4 text-red-500" />
                </Button>
            )
        }
    ];

    return (
        <div className="h-full flex flex-col">
            <div className="p-6 border-b border-border">
                <PageHeader
                    title={table || "Table"}
                    description={`Data for table ${table} in ${databaseId}`}
                    backUrl={`/databases/${databaseId}`}
                    actions={
                        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
                            <DialogTrigger asChild>
                                <Button>
                                    <HugeiconsIcon icon={Add01Icon} className="size-4 mr-2" />
                                    Add Row
                                </Button>
                            </DialogTrigger>
                            <DialogContent>
                                <DialogHeader>
                                    <DialogTitle>Add New Row</DialogTitle>
                                </DialogHeader>
                                <div className="grid gap-4 py-4">
                                    {tableInfo?.columns?.map(col => (
                                        <div key={col.name} className="grid grid-cols-4 items-center gap-4">
                                            <Label htmlFor={col.name} className="text-right">{col.name}</Label>
                                            <Input
                                                id={col.name}
                                                className="col-span-3"
                                                onChange={e => setNewRowData({ ...newRowData, [col.name]: e.target.value })}
                                            />
                                        </div>
                                    ))}
                                </div>
                                <DialogFooter>
                                    <Button onClick={handleCreateRow}>Create</Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    }
                />
            </div>

            <div className="flex-1 p-6 overflow-hidden flex flex-col">
                <div className="flex-1 overflow-auto border border-border rounded-lg">
                    <DataTable
                        columns={columnsWithActions}
                        data={rowsData?.rows || []}
                        isLoading={isLoading}
                    />
                </div>

                <div className="flex items-center justify-end gap-2 mt-4">
                    <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                        <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4 mr-2" />
                        Previous
                    </Button>
                    <span className="text-sm font-medium">Page {page}</span>
                    <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={!rowsData?.rows?.length || rowsData.rows.length < pageSize}>
                        Next
                        <HugeiconsIcon icon={ArrowRight01Icon} className="size-4 ml-2" />
                    </Button>
                </div>
            </div>
        </div>
    );
}

function extractValue(val: any) {
    if (!val) return null;
    if (val.kindCase === 'stringValue') return val.stringValue;
    if (val.kindCase === 'numberValue') return val.numberValue;
    if (val.kindCase === 'boolValue') return val.boolValue;
    if (val.kindCase === 'nullValue') return null;
    return JSON.stringify(val);
}
