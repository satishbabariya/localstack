import { useKVNamespaces } from "@/api/hooks";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable } from "@/components/ui/data-table";
import { HardDriveIcon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { HugeiconsIcon } from "@hugeicons/react";

export function KVPage() {
    const { data, isLoading } = useKVNamespaces();

    const columns = [
        {
            key: "name",
            header: "Namespace Name",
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
            render: () => <Badge variant="outline">Redis</Badge>,
        },
    ];

    return (
        <div className="p-6 space-y-6">
            <PageHeader
                title="KV Namespaces"
                description="Key-value storage for your applications"
                icon={HardDriveIcon}
                actions={
                    <Button size="sm">
                        <HugeiconsIcon icon={PlusSignIcon} className="size-4 mr-1" />
                        Create Namespace
                    </Button>
                }
            />

            <DataTable
                columns={columns}
                data={data?.namespaces || []}
                isLoading={isLoading}
                emptyTitle="No namespaces found"
                emptyIcon={HardDriveIcon}
            />
        </div>
    );
}
