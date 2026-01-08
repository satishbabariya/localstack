import { useState, useMemo } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
    HardDriveIcon,
    Key01Icon,
    PlusSignIcon,
    Delete02Icon,
    Copy01Icon,
} from "@hugeicons/core-free-icons";
import {
    useKVNamespaces,
    useKVKeys,
    useKVGetKey,
    useKVSetKey,
    useKVDeleteKey,
} from "@/api/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PageHeader } from "@/components/ui/page-header";
import { StatsCard, StatsCardGroup } from "@/components/ui/stats-card";
import { SearchInput } from "@/components/ui/search-input";
import { Label } from "@/components/ui/label";

// Try to parse and format JSON
function formatValue(value: Uint8Array | undefined): { formatted: string; isJson: boolean } {
    if (!value) return { formatted: "", isJson: false };
    const text = new TextDecoder().decode(value);
    try {
        const parsed = JSON.parse(text);
        return { formatted: JSON.stringify(parsed, null, 2), isJson: true };
    } catch {
        return { formatted: text, isJson: false };
    }
}

// Simple JSON syntax highlighting
function JsonHighlight({ json }: { json: string }) {
    const highlighted = json
        .replace(/"([^"]+)":/g, '<span class="text-purple-400">"$1"</span>:')
        .replace(/: "([^"]*)"/g, ': <span class="text-green-400">"$1"</span>')
        .replace(/: (\d+)/g, ': <span class="text-orange-400">$1</span>')
        .replace(/: (true|false)/g, ': <span class="text-blue-400">$1</span>')
        .replace(/: (null)/g, ': <span class="text-gray-400">$1</span>');

    return <span dangerouslySetInnerHTML={{ __html: highlighted }} />;
}

export function KVExplorer() {
    const [selectedNs, setSelectedNs] = useState<string | null>(null);
    const [selectedKey, setSelectedKey] = useState<string | null>(null);
    const [searchPrefix, setSearchPrefix] = useState("");
    const [showAddForm, setShowAddForm] = useState(false);
    const [newKey, setNewKey] = useState("");
    const [newValue, setNewValue] = useState("");
    const [newTtl, setNewTtl] = useState("");

    const { data: namespacesData, isLoading: loadingNamespaces } = useKVNamespaces();
    const { data: keysData, isLoading: loadingKeys } = useKVKeys(selectedNs || "", searchPrefix);
    const { data: keyValue, isLoading: loadingValue } = useKVGetKey(selectedNs || "", selectedKey || "");

    const setKeyMutation = useKVSetKey();
    const deleteKeyMutation = useKVDeleteKey();

    const formattedValue = useMemo(() => {
        if (!keyValue?.value) return null;
        return formatValue(keyValue.value);
    }, [keyValue?.value]);

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text);
    };

    const handleSaveKey = () => {
        if (!selectedNs || !newKey.trim()) return;
        setKeyMutation.mutate(
            {
                namespace: selectedNs,
                key: newKey,
                value: newValue,
                ttlSeconds: newTtl ? parseInt(newTtl) : undefined,
            },
            {
                onSuccess: () => {
                    setNewKey("");
                    setNewValue("");
                    setNewTtl("");
                    setShowAddForm(false);
                },
            }
        );
    };

    const handleDeleteKey = () => {
        if (!selectedNs || !selectedKey) return;
        deleteKeyMutation.mutate(
            { namespace: selectedNs, key: selectedKey },
            { onSuccess: () => setSelectedKey(null) }
        );
    };

    const namespaces = namespacesData?.namespaces || [];
    const keys = keysData?.keys || [];
    const keyCount = keys.length;

    // Auto-select first namespace
    if (namespaces.length > 0 && !selectedNs) {
        setSelectedNs(namespaces[0].name);
    }

    if (loadingNamespaces) {
        return (
            <div className="p-6 flex items-center justify-center h-64">
                <div className="animate-pulse text-muted-foreground">Loading namespaces...</div>
            </div>
        );
    }

    return (
        <div className="h-full flex flex-col">
            {/* Header */}
            <div className="p-6 border-b border-border">
                <PageHeader
                    icon={HardDriveIcon}
                    title="KV Store"
                    description="Key-value storage for caching and configuration"
                    actions={
                        selectedNs && (
                            <Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => setShowAddForm(true)}>
                                <HugeiconsIcon icon={PlusSignIcon} className="size-4 mr-1" />
                                Add Key
                            </Button>
                        )
                    }
                />

                {/* Stats */}
                <StatsCardGroup className="mt-6">
                    <StatsCard
                        icon={Key01Icon}
                        label="KEYS"
                        value={keyCount}
                    />
                </StatsCardGroup>
            </div>

            <div className="flex-1 flex min-h-0">
                {/* Keys List */}
                <div className="w-72 border-r border-border flex flex-col">
                    {/* Filter */}
                    <div className="p-3 border-b border-border">
                        <SearchInput
                            value={searchPrefix}
                            onChange={setSearchPrefix}
                            placeholder="Filter by prefix..."
                        />
                    </div>

                    <ScrollArea className="flex-1">
                        {loadingKeys ? (
                            <div className="p-4 text-center text-muted-foreground text-sm">Loading keys...</div>
                        ) : keys.length === 0 ? (
                            <div className="p-8 text-center">
                                <HugeiconsIcon icon={Key01Icon} className="size-10 mx-auto text-muted-foreground/30 mb-3" />
                                <p className="text-sm text-muted-foreground">
                                    {searchPrefix ? "No keys match your search" : "No keys found"}
                                </p>
                            </div>
                        ) : (
                            <div className="p-2 space-y-0.5">
                                {keys.map((key) => (
                                    <button
                                        key={key}
                                        onClick={() => setSelectedKey(key)}
                                        className={`w-full text-left px-3 py-2.5 rounded-md transition-colors flex items-center justify-between group ${selectedKey === key
                                                ? "bg-sidebar-accent"
                                                : "hover:bg-muted"
                                            }`}
                                    >
                                        <div className="flex items-center gap-2 min-w-0">
                                            <HugeiconsIcon
                                                icon={Key01Icon}
                                                className={`size-4 shrink-0 ${selectedKey === key ? "text-green-500" : "text-muted-foreground"}`}
                                                strokeWidth={2}
                                            />
                                            <span className={`font-mono text-xs truncate ${selectedKey === key ? "font-medium" : "text-muted-foreground"}`}>
                                                {key}
                                            </span>
                                        </div>
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (selectedNs) {
                                                    deleteKeyMutation.mutate({ namespace: selectedNs, key });
                                                }
                                            }}
                                            className="p-1 rounded hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-opacity"
                                        >
                                            <HugeiconsIcon icon={Delete02Icon} className="size-3.5 text-destructive" />
                                        </button>
                                    </button>
                                ))}
                            </div>
                        )}
                    </ScrollArea>
                </div>

                {/* Value Panel */}
                <div className="flex-1 flex flex-col min-w-0 bg-background">
                    {showAddForm ? (
                        <div className="p-6">
                            <div className="max-w-xl space-y-4">
                                <h3 className="text-sm font-semibold flex items-center gap-2">
                                    <HugeiconsIcon icon={PlusSignIcon} className="size-4" />
                                    Add New Key
                                </h3>
                                <div className="space-y-2">
                                    <Label>Key</Label>
                                    <Input
                                        value={newKey}
                                        onChange={(e) => setNewKey(e.target.value)}
                                        placeholder="my-key"
                                        className="font-mono"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label>Value</Label>
                                    <textarea
                                        value={newValue}
                                        onChange={(e) => setNewValue(e.target.value)}
                                        placeholder="Enter value..."
                                        className="w-full min-h-32 p-3 rounded-md border border-input bg-background font-mono text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label>TTL (seconds, optional)</Label>
                                    <Input
                                        value={newTtl}
                                        onChange={(e) => setNewTtl(e.target.value)}
                                        placeholder="3600"
                                        type="number"
                                    />
                                </div>
                                <div className="flex gap-2 pt-2">
                                    <Button
                                        onClick={handleSaveKey}
                                        disabled={!newKey.trim() || setKeyMutation.isPending}
                                        className="bg-green-600 hover:bg-green-700"
                                    >
                                        Save Key
                                    </Button>
                                    <Button variant="outline" onClick={() => setShowAddForm(false)}>
                                        Cancel
                                    </Button>
                                </div>
                            </div>
                        </div>
                    ) : selectedKey ? (
                        <div className="flex flex-col h-full">
                            {/* Key Header */}
                            <div className="px-6 py-4 border-b border-border flex items-start justify-between gap-4">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                        <HugeiconsIcon icon={Key01Icon} className="size-4 text-green-500 shrink-0" strokeWidth={2} />
                                        <h3 className="font-mono text-sm font-semibold truncate">{selectedKey}</h3>
                                    </div>
                                </div>
                                <div className="flex gap-2 shrink-0">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => copyToClipboard(formattedValue?.formatted || "")}
                                    >
                                        <HugeiconsIcon icon={Copy01Icon} className="size-4 mr-1.5" />
                                        Copy
                                    </Button>
                                    <Button
                                        variant="destructive"
                                        size="sm"
                                        onClick={handleDeleteKey}
                                        disabled={deleteKeyMutation.isPending}
                                    >
                                        <HugeiconsIcon icon={Delete02Icon} className="size-4 mr-1.5" />
                                        Delete
                                    </Button>
                                </div>
                            </div>

                            {/* Value Display */}
                            <div className="flex-1 overflow-auto p-6">
                                {loadingValue ? (
                                    <div className="flex items-center justify-center h-32 text-muted-foreground">
                                        Loading value...
                                    </div>
                                ) : formattedValue ? (
                                    <div className="space-y-3">
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs font-medium text-muted-foreground">Value</span>
                                            {formattedValue.isJson && (
                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-500 font-medium">
                                                    JSON
                                                </span>
                                            )}
                                        </div>
                                        <pre className={`p-4 rounded-lg border border-border font-mono text-sm whitespace-pre-wrap break-all overflow-auto max-h-[calc(100vh-400px)] ${formattedValue.isJson ? "bg-muted/50" : "bg-muted/30"}`}>
                                            {formattedValue.isJson ? (
                                                <JsonHighlight json={formattedValue.formatted} />
                                            ) : (
                                                formattedValue.formatted
                                            )}
                                        </pre>
                                    </div>
                                ) : (
                                    <div className="text-muted-foreground text-sm">No value</div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="flex-1 flex items-center justify-center p-4">
                            <div className="text-center">
                                <HugeiconsIcon icon={Key01Icon} className="size-12 mx-auto text-muted-foreground/30 mb-3" />
                                <p className="text-sm font-medium text-muted-foreground">Select a key</p>
                                <p className="text-xs text-muted-foreground mt-1">Choose a key from the sidebar to view its value</p>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default KVExplorer;
