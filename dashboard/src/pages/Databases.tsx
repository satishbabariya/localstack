import { useDatabases } from "@/api/hooks";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable } from "@/components/ui/data-table";
import { Database02Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { HugeiconsIcon } from "@hugeicons/react";

export function DatabasesPage() {
    const { data, isLoading } = useDatabases();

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
                    <Button size="sm">
                        <HugeiconsIcon icon={PlusSignIcon} className="size-4 mr-1" />
                        Create Database
                    </Button>
                }
            />

            <DataTable
                columns={columns}
                data={data?.databases || []}
                isLoading={isLoading}
                emptyTitle="No databases found"
                emptyDescription="Create your first database to get started."
                emptyIcon={Database02Icon}
            />
        </div>
    );
}
