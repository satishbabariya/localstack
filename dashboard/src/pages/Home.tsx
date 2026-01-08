import { useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
    Database02Icon,
    HardDriveIcon,
    Folder01Icon,
    Layers01Icon,
    TaskDone01Icon,
    Settings02Icon,
    ArrowRight01Icon,
} from "@hugeicons/core-free-icons";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/ui/page-header";
import { StatsCard, StatsCardGroup } from "@/components/ui/stats-card";
import { DataTableLoading } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { useDatabases, useBuckets, useKVNamespaces } from "@/api/hooks";
import { LandingPage } from "@/components/landing/LandingPage";

const services = [
    {
        key: "databases",
        title: "Databases",
        description: "PostgreSQL databases",
        icon: Database02Icon,
        colorClass: "text-database",
        bgClass: "bg-database/10",
        path: "/databases",
        getCount: (data: any) => data.dbData?.databases?.length ?? 0,
        getItems: (data: any) => data.dbData?.databases?.map((d: any) => d.name) ?? [],
    },
    {
        key: "kv",
        title: "KV Storage",
        description: "Redis-backed storage",
        icon: HardDriveIcon,
        colorClass: "text-kv",
        bgClass: "bg-kv/10",
        path: "/kv",
        getCount: (data: any) => data.kvData?.namespaces?.length ?? 0,
        getItems: (data: any) => data.kvData?.namespaces?.map((k: any) => k.name) ?? [],
    },
    {
        key: "storage",
        title: "Storage Buckets",
        description: "MinIO object storage",
        icon: Folder01Icon,
        colorClass: "text-storage",
        bgClass: "bg-storage/10",
        path: "/storage",
        getCount: (data: any) => data.storageData?.buckets?.length ?? 0,
        getItems: (data: any) => data.storageData?.buckets?.map((r: any) => r.name) ?? [],
    },
    {
        key: "actors",
        title: "Actors",
        description: "Temporal-powered stateful objects",
        icon: Layers01Icon,
        colorClass: "text-do",
        bgClass: "bg-do/10",
        path: "/actors",
        getCount: () => 0,
        getItems: () => [],
    },
    {
        key: "queues",
        title: "Queues",
        description: "Message queues",
        icon: TaskDone01Icon,
        colorClass: "text-queues",
        bgClass: "bg-queues/10",
        path: "/queues",
        getCount: () => 0,
        getItems: () => [],
    },
];

export function Home() {
    const queryClient = useQueryClient();
    const { data: dbData, isLoading: dbLoading, error: dbError } = useDatabases();
    const { data: kvData, isLoading: kvLoading, error: kvError } = useKVNamespaces();
    const { data: storageData, isLoading: storageLoading, error: storageError } = useBuckets();

    const isLoading = dbLoading || kvLoading || storageLoading;
    const error = dbError || kvError || storageError;

    const handleRetry = () => {
        queryClient.invalidateQueries();
    };

    if (isLoading) {
        return (
            <div className="p-6">
                <DataTableLoading />
            </div>
        );
    }

    if (error) {
        return <LandingPage onRetry={handleRetry} />;
    }

    const allData = { dbData, kvData, storageData };

    // Calculate totals
    const totalDB = dbData?.databases?.length ?? 0;
    const totalKV = kvData?.namespaces?.length ?? 0;
    const totalBuckets = storageData?.buckets?.length ?? 0;
    const totalBindings = totalDB + totalKV + totalBuckets;

    return (
        <div className="h-full overflow-auto">
            <div className="p-6 border-b border-border">
                <PageHeader
                    title="Overview"
                    description="Manage your local cloud primitives"
                />

                {/* Stats */}
                <StatsCardGroup className="mt-6">
                    <StatsCard
                        icon={Database02Icon}
                        iconColor="text-database"
                        label="Databases"
                        value={totalDB}
                    />
                    <StatsCard
                        icon={HardDriveIcon}
                        iconColor="text-kv"
                        label="Keyspaces"
                        value={totalKV}
                    />
                    <StatsCard
                        icon={Folder01Icon}
                        iconColor="text-storage"
                        label="Buckets"
                        value={totalBuckets}
                    />
                    <StatsCard
                        icon={Settings02Icon}
                        iconColor="text-muted-foreground"
                        label="Total Resources"
                        value={totalBindings}
                    />
                </StatsCardGroup>
            </div>

            <div className="p-6">
                <h2 className="text-base font-semibold mb-4">Services</h2>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {services.map((service) => {
                        const count = service.getCount(allData);
                        const items = service.getItems(allData);

                        return (
                            <Link key={service.key} to={service.path}>
                                <div className="group border border-border rounded-lg bg-card hover:border-primary/50 hover:shadow-sm transition-all">
                                    <div className="p-4">
                                        <div className="flex items-start justify-between">
                                            <div className="flex items-center gap-3">
                                                <div className={cn("p-2 rounded-lg", service.bgClass)}>
                                                    <HugeiconsIcon
                                                        icon={service.icon}
                                                        className={cn("size-5", service.colorClass)}
                                                        strokeWidth={2}
                                                    />
                                                </div>
                                                <div>
                                                    <h3 className="font-medium text-sm">{service.title}</h3>
                                                    <p className="text-xs text-muted-foreground mt-0.5">
                                                        {count} {count === 1 ? "resource" : "resources"}
                                                    </p>
                                                </div>
                                            </div>
                                            <HugeiconsIcon
                                                icon={ArrowRight01Icon}
                                                className="size-4 text-muted-foreground group-hover:text-foreground transition-colors"
                                                strokeWidth={2}
                                            />
                                        </div>
                                        {items.length > 0 && (
                                            <div className="mt-3 pt-3 border-t border-border">
                                                <div className="flex flex-wrap gap-1.5">
                                                    {items.slice(0, 3).map((item: string) => (
                                                        <span
                                                            key={item}
                                                            className="text-xs font-mono px-2 py-0.5 bg-muted rounded"
                                                        >
                                                            {item}
                                                        </span>
                                                    ))}
                                                    {items.length > 3 && (
                                                        <span className="text-xs text-muted-foreground px-2 py-0.5">
                                                            +{items.length - 3} more
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
