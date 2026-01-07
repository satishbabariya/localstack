import { useBuckets } from "@/api/hooks";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable } from "@/components/ui/data-table";
import { Folder01Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { HugeiconsIcon } from "@hugeicons/react";

export function StoragePage() {
    const { data, isLoading } = useBuckets();

    const columns = [
        {
            key: "name",
            header: "Bucket Name",
            render: (val: string) => <span className="font-medium">{val}</span>,
        },
        {
            key: "region",
            header: "Region",
            render: (val: string) => <span className="text-muted-foreground">{val || "us-east-1"}</span>,
        },
        {
            key: "status",
            header: "Status",
            render: () => <Badge variant="outline" className="text-green-500 border-green-500/20">Active</Badge>,
        },
    ];

    return (
        <div className="p-6 space-y-6">
            <PageHeader
                title="Storage Buckets"
                description="Object storage for your files"
                icon={Folder01Icon}
                actions={
                    <Button size="sm">
                        <HugeiconsIcon icon={PlusSignIcon} className="size-4 mr-1" />
                        Create Bucket
                    </Button>
                }
            />

            <DataTable
                columns={columns}
                data={data?.buckets || []}
                isLoading={isLoading}
                emptyTitle="No buckets found"
                emptyIcon={Folder01Icon}
            />
        </div>
    );
}
