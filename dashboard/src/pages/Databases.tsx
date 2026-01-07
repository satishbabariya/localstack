import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDatabases, useCreateDatabase } from "@/api/hooks";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable } from "@/components/ui/data-table";
import { Database02Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { HugeiconsIcon } from "@hugeicons/react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function DatabasesPage() {
    const navigate = useNavigate();
    const { data: databasesData, isLoading } = useDatabases();
    const createDatabase = useCreateDatabase();
    const [open, setOpen] = useState(false);
    const [name, setName] = useState("");

    const handleCreate = async () => {
        if (!name) return;
        try {
            await createDatabase.mutateAsync(name);
            setOpen(false);
            setName("");
        } catch (error) {
            console.error("Failed to create database:", error);
        }
    };

    const columns = [
        {
            key: "name",
            header: "Name",
            render: (val: string) => <span className="font-medium">{val}</span>,
        },
        {
            key: "id",
            header: "ID",
            render: (val: string) => <code className="text-[10px] text-muted-foreground">{val}</code>,
        },
        {
            key: "provider",
            header: "Provider",
            render: (val: string) => (
                <Badge variant="outline" className="capitalize">
                    {val || "postgres"}
                </Badge>
            ),
        },
        {
            key: "status",
            header: "Status",
            render: () => (
                <Badge variant="secondary" className="bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20">
                    Online
                </Badge>
            ),
        },
    ];

    return (
        <div className="p-6 space-y-6">
            <PageHeader
                title="Databases"
                description="Manage your PostgreSQL databases"
                icon={Database02Icon}
                actions={
                    <Dialog open={open} onOpenChange={setOpen}>
                        <DialogTrigger asChild>
                            <Button size="sm">
                                <HugeiconsIcon icon={PlusSignIcon} className="size-4 mr-1" />
                                Create Database
                            </Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>Create Database</DialogTitle>
                                <DialogDescription>
                                    Add a new PostgreSQL database to your local stack.
                                </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-4 py-4">
                                <div className="space-y-2">
                                    <Label htmlFor="name">Database Name</Label>
                                    <Input
                                        id="name"
                                        placeholder="my-database"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") handleCreate();
                                        }}
                                    />
                                </div>
                            </div>
                            <DialogFooter>
                                <Button variant="outline" onClick={() => setOpen(false)}>
                                    Cancel
                                </Button>
                                <Button onClick={handleCreate} disabled={!name || createDatabase.isPending}>
                                    {createDatabase.isPending ? "Creating..." : "Create"}
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                }
            />

            <DataTable
                columns={columns}
                data={databasesData?.databases || []}
                isLoading={isLoading}
                emptyTitle="No databases found"
                emptyDescription="Create your first database to get started."
                emptyIcon={Database02Icon}
                onRowClick={(row) => navigate(`/databases/${row.name}`)}
            />
        </div>
    );
}
