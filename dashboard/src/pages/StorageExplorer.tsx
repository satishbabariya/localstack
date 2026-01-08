import { useState, useRef } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
    Folder01Icon,
    File01Icon,
    Delete02Icon,
    Download01Icon,
    Image01Icon,
    Video01Icon,
    FileAttachmentIcon,
    CodeIcon,
    PlusSignIcon,
    Upload01Icon,
} from "@hugeicons/core-free-icons";
import {
    useBuckets,
    useListObjects,
    useGetObject,
    useDeleteObject,
    useGetPresignedUrl,
    useCreateBucket,
} from "@/api/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PageHeader } from "@/components/ui/page-header";
import { StatsCard, StatsCardGroup } from "@/components/ui/stats-card";
import { SearchInput } from "@/components/ui/search-input";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Utility functions
function formatBytes(bytes: number | bigint): string {
    const b = typeof bytes === "bigint" ? Number(bytes) : bytes;
    if (b === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(b) / Math.log(k));
    return parseFloat((b / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function formatDate(timestamp: { seconds?: bigint; nanos?: number } | undefined): string {
    if (!timestamp?.seconds) return "Unknown";
    const date = new Date(Number(timestamp.seconds) * 1000);
    return date.toLocaleDateString() + ", " + date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// File type detection
function getFileType(filename?: string): "image" | "video" | "audio" | "pdf" | "json" | "text" | "code" | "other" {
    const ext = filename?.split(".").pop()?.toLowerCase() || "";
    if (["png", "jpg", "jpeg", "gif", "webp", "svg", "ico"].includes(ext)) return "image";
    if (["mp4", "webm", "mov", "avi"].includes(ext)) return "video";
    if (["mp3", "wav", "ogg", "flac"].includes(ext)) return "audio";
    if (ext === "pdf") return "pdf";
    if (ext === "json") return "json";
    if (["txt", "md", "csv", "xml", "html", "css"].includes(ext)) return "text";
    if (["js", "ts", "jsx", "tsx", "py", "go", "rs", "java", "c", "cpp", "h", "rb"].includes(ext)) return "code";
    return "other";
}

function getFileIcon(filename?: string) {
    const type = getFileType(filename);
    switch (type) {
        case "image": return Image01Icon;
        case "video": return Video01Icon;
        case "json":
        case "code": return CodeIcon;
        case "pdf": return FileAttachmentIcon;
        default: return File01Icon;
    }
}

export function StorageExplorer() {
    const [selectedBucket, setSelectedBucket] = useState<string | null>(null);
    const [selectedObject, setSelectedObject] = useState<string | null>(null);
    const [currentPath, setCurrentPath] = useState(""); // Current folder path
    const [createBucketOpen, setCreateBucketOpen] = useState(false);
    const [newBucketName, setNewBucketName] = useState("");
    const [uploading, setUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const queryClient = useQueryClient();

    const { data: bucketsData, isLoading: loadingBuckets } = useBuckets();
    // Use delimiter="/" for folder-like listing, prefix is the current path
    const { data: objectsData, isLoading: loadingObjects } = useListObjects(selectedBucket || "", currentPath, "/");
    const { data: objectMeta } = useGetObject(selectedBucket || "", selectedObject || "");

    const deleteObjectMutation = useDeleteObject();
    const getPresignedUrlMutation = useGetPresignedUrl();
    const createBucketMutation = useCreateBucket();

    const handleDownload = async () => {
        if (!selectedBucket || !selectedObject) return;
        try {
            const result = await getPresignedUrlMutation.mutateAsync({
                bucket: selectedBucket,
                key: selectedObject,
                method: "GET",
                expiresInSeconds: 3600,
            });
            const link = document.createElement("a");
            link.href = result.url;
            link.download = selectedObject.split("/").pop() || selectedObject;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } catch (error) {
            console.error("Download failed:", error);
        }
    };

    const handleDelete = () => {
        if (!selectedBucket || !selectedObject) return;
        deleteObjectMutation.mutate(
            { bucket: selectedBucket, key: selectedObject },
            { onSuccess: () => setSelectedObject(null) }
        );
    };

    const handleCreateBucket = () => {
        if (!newBucketName.trim()) return;
        createBucketMutation.mutate(newBucketName, {
            onSuccess: () => {
                setNewBucketName("");
                setCreateBucketOpen(false);
            },
        });
    };

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !selectedBucket) return;

        setUploading(true);
        try {
            // Get presigned PUT URL
            const result = await getPresignedUrlMutation.mutateAsync({
                bucket: selectedBucket,
                key: file.name,
                method: "PUT",
                expiresInSeconds: 3600,
            });

            // Upload file directly to MinIO using presigned URL
            await fetch(result.url, {
                method: "PUT",
                body: file,
                headers: {
                    "Content-Type": file.type || "application/octet-stream",
                },
            });

            // Refresh object list
            queryClient.invalidateQueries({ queryKey: ["objects", selectedBucket] });
        } catch (error) {
            console.error("Upload failed:", error);
        } finally {
            setUploading(false);
            // Reset file input
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }
        }
    };

    const buckets = bucketsData?.buckets || [];
    const objects = objectsData?.objects || [];
    const folders = objectsData?.commonPrefixes || [];
    const objectCount = objects.length;
    const folderCount = folders.length;
    const totalSize = objects.reduce((acc: number, obj: { sizeBytes?: number | bigint }) => acc + Number(obj.sizeBytes || 0), 0);

    if (loadingBuckets) {
        return (
            <div className="p-6 flex items-center justify-center h-64">
                <div className="animate-pulse text-muted-foreground">Loading buckets...</div>
            </div>
        );
    }

    return (
        <div className="h-full flex flex-col">
            {/* Header */}
            <div className="p-6 border-b border-border">
                <PageHeader
                    icon={Folder01Icon}
                    title="Object Storage"
                    description="Object storage for files and assets"
                    actions={
                        <div className="flex gap-2">
                            <Dialog open={createBucketOpen} onOpenChange={setCreateBucketOpen}>
                                <DialogTrigger asChild>
                                    <Button size="sm" variant="outline">
                                        <HugeiconsIcon icon={PlusSignIcon} className="size-4 mr-1" />
                                        Create Bucket
                                    </Button>
                                </DialogTrigger>
                                <DialogContent>
                                    <DialogHeader>
                                        <DialogTitle>Create Bucket</DialogTitle>
                                    </DialogHeader>
                                    <div className="space-y-4 pt-4">
                                        <div className="space-y-2">
                                            <Label htmlFor="bucket-name">Bucket Name</Label>
                                            <Input
                                                id="bucket-name"
                                                value={newBucketName}
                                                onChange={(e) => setNewBucketName(e.target.value)}
                                                placeholder="my-bucket"
                                            />
                                        </div>
                                        <Button onClick={handleCreateBucket} disabled={createBucketMutation.isPending}>
                                            {createBucketMutation.isPending ? "Creating..." : "Create"}
                                        </Button>
                                    </div>
                                </DialogContent>
                            </Dialog>
                            {selectedBucket && (
                                <>
                                    <input
                                        type="file"
                                        ref={fileInputRef}
                                        onChange={handleFileSelect}
                                        className="hidden"
                                    />
                                    <Button
                                        size="sm"
                                        className="bg-orange-500 hover:bg-orange-600"
                                        onClick={() => fileInputRef.current?.click()}
                                        disabled={uploading}
                                    >
                                        <HugeiconsIcon icon={Upload01Icon} className="size-4 mr-1" />
                                        {uploading ? "Uploading..." : "Upload File"}
                                    </Button>
                                </>
                            )}
                        </div>
                    }
                />

                {/* Stats */}
                <StatsCardGroup className="mt-6">
                    <StatsCard
                        icon={File01Icon}
                        label="OBJECTS"
                        value={objectCount}
                    />
                    <StatsCard
                        icon={Folder01Icon}
                        label="TOTAL SIZE"
                        value={formatBytes(totalSize)}
                    />
                </StatsCardGroup>
            </div>

            <div className="flex-1 flex min-h-0">
                {/* Bucket List */}
                {buckets.length > 0 && (
                    <div className="w-48 border-r border-border flex flex-col bg-muted/30">
                        <div className="p-3 border-b border-border">
                            <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                                Buckets
                            </span>
                        </div>
                        <ScrollArea className="flex-1">
                            <div className="p-2 space-y-1">
                                {buckets.map((bucket) => (
                                    <button
                                        key={bucket.name}
                                        onClick={() => {
                                            setSelectedBucket(bucket.name);
                                            setSelectedObject(null);
                                        }}
                                        className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 transition-colors ${selectedBucket === bucket.name
                                            ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                                            : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                            }`}
                                    >
                                        <HugeiconsIcon
                                            icon={Folder01Icon}
                                            className={`size-4 ${selectedBucket === bucket.name && "text-orange-500"}`}
                                            strokeWidth={2}
                                        />
                                        {bucket.name}
                                    </button>
                                ))}
                            </div>
                        </ScrollArea>
                    </div>
                )}

                {/* Objects List */}
                <div className="flex-1 flex flex-col border-r border-border">
                    {/* Breadcrumb Navigation */}
                    <div className="p-3 border-b border-border flex items-center gap-1 text-sm">
                        <button
                            onClick={() => setCurrentPath("")}
                            className="text-muted-foreground hover:text-foreground transition-colors"
                        >
                            {selectedBucket}
                        </button>
                        {currentPath.split("/").filter(Boolean).map((part, idx, arr) => {
                            const pathUpToHere = arr.slice(0, idx + 1).join("/") + "/";
                            return (
                                <span key={pathUpToHere} className="flex items-center gap-1">
                                    <span className="text-muted-foreground">/</span>
                                    <button
                                        onClick={() => setCurrentPath(pathUpToHere)}
                                        className="text-muted-foreground hover:text-foreground transition-colors"
                                    >
                                        {part}
                                    </button>
                                </span>
                            );
                        })}
                    </div>

                    {/* Table Header */}
                    <div className="px-4 py-2 border-b border-border bg-muted/30 grid grid-cols-[1fr_100px_150px_80px] gap-4 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        <span>Name</span>
                        <span>Size</span>
                        <span>Modified</span>
                        <span></span>
                    </div>

                    {/* Folders and Objects */}
                    <ScrollArea className="flex-1">
                        {loadingObjects ? (
                            <div className="p-4 text-center text-muted-foreground text-sm">Loading...</div>
                        ) : folders.length === 0 && objects.length === 0 ? (
                            <div className="p-8 text-center">
                                <HugeiconsIcon icon={File01Icon} className="size-12 mx-auto text-muted-foreground/30 mb-3" />
                                <p className="text-sm text-muted-foreground">
                                    {currentPath ? "This folder is empty" : "This bucket is empty"}
                                </p>
                            </div>
                        ) : (
                            <div>
                                {/* Folders */}
                                {folders.map((folderPath) => {
                                    const folderName = folderPath.replace(currentPath, "").replace(/\/$/, "");
                                    return (
                                        <button
                                            key={folderPath}
                                            onClick={() => {
                                                setCurrentPath(folderPath);
                                                setSelectedObject(null);
                                            }}
                                            className="w-full text-left px-4 py-3 grid grid-cols-[1fr_100px_150px_80px] gap-4 items-center border-b border-border/50 transition-colors hover:bg-muted/50"
                                        >
                                            <div className="flex items-center gap-2 min-w-0">
                                                <HugeiconsIcon
                                                    icon={Folder01Icon}
                                                    className="size-4 shrink-0 text-orange-500"
                                                    strokeWidth={2}
                                                />
                                                <span className="text-sm font-medium truncate">{folderName}/</span>
                                            </div>
                                            <span className="text-sm text-muted-foreground">—</span>
                                            <span className="text-sm text-muted-foreground">—</span>
                                            <div></div>
                                        </button>
                                    );
                                })}
                                {/* Files */}
                                {objects.map((obj) => {
                                    const fileName = obj.key.replace(currentPath, "");
                                    const FileIcon = getFileIcon(fileName);
                                    return (
                                        <div
                                            role="button"
                                            tabIndex={0}
                                            key={obj.key}
                                            onClick={() => setSelectedObject(obj.key)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    setSelectedObject(obj.key);
                                                }
                                            }}
                                            className={`w-full text-left px-4 py-3 grid grid-cols-[1fr_100px_150px_80px] gap-4 items-center border-b border-border/50 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring ${selectedObject === obj.key
                                                ? "bg-sidebar-accent/50"
                                                : "hover:bg-muted/50"
                                                }`}
                                        >
                                            <div className="flex items-center gap-2 min-w-0">
                                                <HugeiconsIcon
                                                    icon={FileIcon}
                                                    className={`size-4 shrink-0 ${selectedObject === obj.key ? "text-orange-500" : "text-muted-foreground"}`}
                                                    strokeWidth={2}
                                                />
                                                <span className="font-mono text-sm truncate">{fileName}</span>
                                            </div>
                                            <span className="text-sm text-muted-foreground">{formatBytes(obj.sizeBytes)}</span>
                                            <span className="text-sm text-muted-foreground">{formatDate(obj.lastModified)}</span>
                                            <div className="flex gap-1 justify-end">
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setSelectedObject(obj.key);
                                                        handleDownload();
                                                    }}
                                                    className="p-1.5 rounded hover:bg-muted cursor-pointer"
                                                >
                                                    <HugeiconsIcon icon={Download01Icon} className="size-4 text-muted-foreground" />
                                                </button>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        if (selectedBucket) {
                                                            deleteObjectMutation.mutate({ bucket: selectedBucket, key: obj.key });
                                                        }
                                                    }}
                                                    className="p-1.5 rounded hover:bg-destructive/10 cursor-pointer"
                                                >
                                                    <HugeiconsIcon icon={Delete02Icon} className="size-4 text-destructive" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </ScrollArea>
                </div>

                {/* Details Panel */}
                <div className="w-72 flex flex-col bg-muted/10">
                    {selectedObject && objectMeta ? (
                        <>
                            <div className="p-4 border-b border-border">
                                <h3 className="text-sm font-semibold mb-1">File Details</h3>
                            </div>
                            <div className="p-4 space-y-4">
                                <div>
                                    <span className="text-xs text-muted-foreground uppercase tracking-wide">KEY</span>
                                    <p className="font-mono text-sm mt-1 break-all">{objectMeta.key}</p>
                                </div>
                                <div>
                                    <span className="text-xs text-muted-foreground uppercase tracking-wide">SIZE</span>
                                    <p className="text-sm mt-1">{formatBytes(objectMeta.sizeBytes)}</p>
                                </div>
                                <div>
                                    <span className="text-xs text-muted-foreground uppercase tracking-wide">UPLOADED</span>
                                    <p className="text-sm mt-1">{formatDate(objectMeta.lastModified)}</p>
                                </div>
                                {objectMeta.contentType && (
                                    <div>
                                        <span className="text-xs text-muted-foreground uppercase tracking-wide">CONTENT TYPE</span>
                                        <p className="text-sm mt-1">{objectMeta.contentType}</p>
                                    </div>
                                )}
                                {objectMeta.etag && (
                                    <div>
                                        <span className="text-xs text-muted-foreground uppercase tracking-wide">ETAG</span>
                                        <p className="font-mono text-sm mt-1 break-all">{objectMeta.etag}</p>
                                    </div>
                                )}

                                <div className="pt-4 space-y-2">
                                    <Button
                                        variant="outline"
                                        className="w-full"
                                        onClick={handleDownload}
                                        disabled={getPresignedUrlMutation.isPending}
                                    >
                                        <HugeiconsIcon icon={Download01Icon} className="size-4 mr-2" />
                                        Download
                                    </Button>
                                    <Button
                                        variant="outline"
                                        className="w-full border-destructive/30 text-destructive hover:bg-destructive/10"
                                        onClick={handleDelete}
                                        disabled={deleteObjectMutation.isPending}
                                    >
                                        <HugeiconsIcon icon={Delete02Icon} className="size-4 mr-2" />
                                        Delete
                                    </Button>
                                </div>
                            </div>
                        </>
                    ) : (
                        <div className="flex-1 flex items-center justify-center p-4">
                            <p className="text-sm text-muted-foreground text-center">
                                Select a file to view details
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {/* Auto-select first bucket */}
            {buckets.length > 0 && !selectedBucket && (() => {
                setSelectedBucket(buckets[0].name);
                return null;
            })()}
        </div>
    );
}

export default StorageExplorer;
