import { useState } from "react";
import { NavLink } from "react-router-dom";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
    Database02Icon,
    HardDriveIcon,
    Folder01Icon,
    Layers01Icon,
    TaskDone01Icon,
    ArrowLeft01Icon,
    ArrowRight01Icon,
    Home01Icon,
    CommandLineIcon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { useDatabases, useKVNamespaces, useBuckets } from "@/api/hooks";

interface NavItem {
    icon: IconSvgElement;
    label: string;
    path: string;
    colorClass: string;
}

interface NavGroup {
    title: string;
    items: NavItem[];
}

const navGroups: NavGroup[] = [
    {
        title: "Storage",
        items: [
            {
                icon: Database02Icon,
                label: "Databases",
                path: "/databases",
                colorClass: "text-d1",
            },
            {
                icon: HardDriveIcon,
                label: "KV Namespaces",
                path: "/kv",
                colorClass: "text-kv",
            },
            {
                icon: Folder01Icon,
                label: "Storage Buckets",
                path: "/storage",
                colorClass: "text-r2",
            },
        ],
    },
    {
        title: "Compute",
        items: [
            {
                icon: Layers01Icon,
                label: "Actors",
                path: "/actors",
                colorClass: "text-do",
            },
            {
                icon: TaskDone01Icon,
                label: "Queues",
                path: "/queues",
                colorClass: "text-queues",
            },
        ],
    },
    {
        title: "Monitoring",
        items: [
            {
                icon: CommandLineIcon,
                label: "Tail Logs",
                path: "/logs",
                colorClass: "text-green-500",
            },
        ],
    },
];

export function Sidebar() {
    const [isCollapsed, setIsCollapsed] = useState(false);

    const { data: dbData } = useDatabases();
    const { data: kvData } = useKVNamespaces();
    const { data: storageData } = useBuckets();

    const getCount = (path: string): number => {
        switch (path) {
            case "/databases":
                return dbData?.databases?.length ?? 0;
            case "/kv":
                return kvData?.namespaces?.length ?? 0;
            case "/storage":
                return storageData?.buckets?.length ?? 0;
            default:
                return 0;
        }
    };

    return (
        <aside
            className={cn(
                "flex flex-col border-r border-sidebar-border bg-sidebar transition-all duration-200",
                isCollapsed ? "w-16" : "w-60"
            )}
        >
            <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-3">
                {!isCollapsed && (
                    <NavLink to="/" className="flex items-center gap-2.5 min-w-0">
                        <div className="size-8 rounded-lg bg-primary flex items-center justify-center shrink-0">
                            <span className="text-white font-bold text-sm">L</span>
                        </div>
                        <div className="min-w-0">
                            <span className="text-sm font-semibold text-sidebar-foreground">
                                LocalStack
                            </span>
                            <p className="text-[10px] text-muted-foreground truncate">
                                Control Plane
                            </p>
                        </div>
                    </NavLink>
                )}
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setIsCollapsed(!isCollapsed)}
                    className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
                >
                    <HugeiconsIcon
                        icon={isCollapsed ? ArrowRight01Icon : ArrowLeft01Icon}
                        size={16}
                        strokeWidth={2}
                    />
                </Button>
            </div>

            <ScrollArea className="flex-1">
                <nav className="p-2">
                    <NavLink
                        to="/"
                        end
                        className={({ isActive }) =>
                            cn(
                                "flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors mb-2",
                                isCollapsed && "justify-center px-2",
                                isActive
                                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                                    : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                            )
                        }
                    >
                        <HugeiconsIcon icon={Home01Icon} className="size-4 shrink-0" strokeWidth={2} />
                        {!isCollapsed && <span>Overview</span>}
                    </NavLink>

                    {navGroups.map((group) => (
                        <div key={group.title} className="mt-4">
                            {!isCollapsed && (
                                <div className="px-2.5 mb-2">
                                    <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                                        {group.title}
                                    </span>
                                </div>
                            )}
                            <div className="space-y-0.5">
                                {group.items.map((item) => {
                                    const count = getCount(item.path);
                                    return (
                                        <NavLink
                                            key={item.path}
                                            to={item.path}
                                            className={({ isActive }) =>
                                                cn(
                                                    "flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors",
                                                    isCollapsed && "justify-center px-2",
                                                    isActive
                                                        ? "bg-sidebar-accent text-sidebar-accent-foreground"
                                                        : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                                                )
                                            }
                                        >
                                            {({ isActive }) => (
                                                <>
                                                    <HugeiconsIcon
                                                        icon={item.icon}
                                                        className={cn(
                                                            "size-4 shrink-0",
                                                            isActive ? item.colorClass : ""
                                                        )}
                                                        strokeWidth={2}
                                                    />
                                                    {!isCollapsed && (
                                                        <>
                                                            <span className="flex-1 truncate">{item.label}</span>
                                                            {count > 0 && (
                                                                <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded-md tabular-nums">
                                                                    {count}
                                                                </span>
                                                            )}
                                                        </>
                                                    )}
                                                </>
                                            )}
                                        </NavLink>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </nav>
            </ScrollArea>

            {!isCollapsed && (
                <div className="p-3 border-t border-sidebar-border">
                    <p className="px-2.5 text-[10px] text-muted-foreground">
                        LocalStack v0.1.0
                    </p>
                </div>
            )}
        </aside>
    );
}
