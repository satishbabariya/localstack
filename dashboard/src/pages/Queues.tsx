import { useState, useEffect } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import {
    TaskDone01Icon,
    Sent02Icon,
    InformationCircleIcon,
    Settings02Icon,
    CheckmarkCircle02Icon,
    AlertCircleIcon,
    PlusSignIcon,
    Delete02Icon,
    RefreshIcon,
    PlayIcon,
    StopIcon,
    Time02Icon,
    Cancel01Icon,
} from "@hugeicons/core-free-icons"
import { useQueryClient } from "@tanstack/react-query"
import {
    useQueues,
    useCreateQueue,
    useDeleteQueue,
    useEnqueue,
    useJobs,
} from "@/api/hooks"
import { JobStatus } from "@/api/gen/proto/localstack/queue/v1/queue_pb"
import { ScrollArea } from "@/components/ui/scroll-area"
import { PageHeader } from "@/components/ui/page-header"
import { StatsCard, StatsCardGroup } from "@/components/ui/stats-card"
import { EmptyState } from "@/components/ui/empty-state"
import { Button } from "@/components/ui/button"
import {
    ResizableHandle,
    ResizablePanel,
    ResizablePanelGroup,
} from "@/components/ui/resizable"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Separator } from "@/components/ui/separator"

export default function QueuesPage() {
    const [selectedQueue, setSelectedQueue] = useState<string | null>(null)
    const [activeTab, setActiveTab] = useState("overview")
    const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
    const [newQueueName, setNewQueueName] = useState("")

    const { data: queuesData, isLoading } = useQueues()
    const createQueueMutation = useCreateQueue()
    const deleteQueueMutation = useDeleteQueue()

    const handleCreateQueue = async () => {
        if (!newQueueName.trim()) return
        try {
            await createQueueMutation.mutateAsync(newQueueName)
            setSelectedQueue(newQueueName)
            setIsCreateDialogOpen(false)
            setNewQueueName("")
        } catch (error) {
            console.error("Failed to create queue:", error)
        }
    }

    const handleDeleteQueue = async (name: string) => {
        if (!confirm(`Are you sure you want to delete queue "${name}"? This will delete all jobs in it.`)) return
        try {
            await deleteQueueMutation.mutateAsync(name)
            if (selectedQueue === name) {
                setSelectedQueue(null)
            }
        } catch (error) {
            console.error("Failed to delete queue:", error)
        }
    }

    // Select first queue if none selected
    useEffect(() => {
        if (!selectedQueue && queuesData?.queues && queuesData.queues.length > 0) {
            setSelectedQueue(queuesData.queues[0].name)
        }
    }, [queuesData, selectedQueue])

    return (
        <div className="flex h-screen w-full flex-col bg-background text-foreground overflow-hidden">
            {/* Header */}
            <div className="p-6 border-b border-border">
                <PageHeader
                    icon={TaskDone01Icon}
                    iconColor="text-queues"
                    title="Queues"
                    description="Redis-backed Message Queues"
                />

                {/* Stats */}
                <StatsCardGroup className="mt-6">
                    <StatsCard
                        icon={TaskDone01Icon}
                        iconColor="text-queues"
                        label="Total Queues"
                        value={queuesData?.queues?.length ?? 0}
                    />
                    <StatsCard
                        icon={PlayIcon}
                        iconColor="text-blue-500"
                        label="Active Jobs"
                        value={(queuesData?.queues || []).reduce((acc, q) => acc + Number(q.runningCount), 0)}
                    />
                    <StatsCard
                        icon={Time02Icon}
                        iconColor="text-orange-500"
                        label="Pending Jobs"
                        value={(queuesData?.queues || []).reduce((acc, q) => acc + Number(q.pendingCount), 0)}
                    />
                </StatsCardGroup>
            </div>

            <div className="flex-1 flex overflow-hidden">
                <ResizablePanelGroup direction="horizontal">
                    {/* Sidebar */}
                    <ResizablePanel defaultSize={20} className="bg-muted/10 border-r border-border flex flex-col min-w-[200px]">
                        <div className="p-3 border-b border-border flex items-center justify-between">
                            <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                                Queues
                            </span>
                            <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
                                <DialogTrigger asChild>
                                    <Button size="icon" variant="ghost" className="h-6 w-6">
                                        <HugeiconsIcon icon={PlusSignIcon} className="size-4" />
                                    </Button>
                                </DialogTrigger>
                                <DialogContent>
                                    <DialogHeader>
                                        <DialogTitle>Create Queue</DialogTitle>
                                        <DialogDescription>
                                            Enter a name for the new queue.
                                        </DialogDescription>
                                    </DialogHeader>
                                    <div className="grid gap-4 py-4">
                                        <Input
                                            id="name"
                                            placeholder="my-queue"
                                            value={newQueueName}
                                            onChange={(e) => setNewQueueName(e.target.value)}
                                            onKeyDown={(e) => e.key === "Enter" && handleCreateQueue()}
                                        />
                                    </div>
                                    <DialogFooter>
                                        <Button onClick={handleCreateQueue} disabled={createQueueMutation.isPending || !newQueueName.trim()}>
                                            Create Queue
                                        </Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                        </div>

                        <ScrollArea className="flex-1">
                            <div className="p-2 space-y-1">
                                {queuesData?.queues?.map((queue) => (
                                    <div key={queue.name} className="flex items-center group">
                                        <button
                                            onClick={() => setSelectedQueue(queue.name)}
                                            className={cn(
                                                "flex-1 text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 transition-colors min-w-0",
                                                selectedQueue === queue.name
                                                    ? "bg-accent text-accent-foreground font-medium"
                                                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                            )}
                                        >
                                            <HugeiconsIcon
                                                icon={TaskDone01Icon}
                                                className={cn("size-4 shrink-0", selectedQueue === queue.name && "text-queues")}
                                                strokeWidth={2}
                                            />
                                            <div className="flex-1 min-w-0">
                                                <div className="truncate font-medium">{queue.name}</div>
                                                <div className="flex items-center gap-2 text-[10px] opacity-60">
                                                    <span>{Number(queue.pendingCount)} pending</span>
                                                    <span>•</span>
                                                    <span>{Number(queue.runningCount)} running</span>
                                                </div>
                                            </div>
                                        </button>
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                                            onClick={(e) => { e.stopPropagation(); handleDeleteQueue(queue.name); }}
                                        >
                                            <HugeiconsIcon icon={Delete02Icon} className="size-3.5 text-muted-foreground hover:text-destructive" />
                                        </Button>
                                    </div>
                                ))}
                                {queuesData?.queues?.length === 0 && (
                                    <div className="px-4 py-8 text-center">
                                        <p className="text-sm text-muted-foreground">No queues found</p>
                                        <Button variant="link" size="sm" onClick={() => setIsCreateDialogOpen(true)}>
                                            Create one
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </ScrollArea>
                    </ResizablePanel>

                    <ResizableHandle withHandle />

                    {/* Main Content */}
                    <ResizablePanel defaultSize={80}>
                        {selectedQueue ? (
                            <Tabs value={activeTab} onValueChange={setActiveTab} className="h-full flex flex-col">
                                <div className="border-b border-border px-4 bg-muted/30 flex items-center justify-between shrink-0">
                                    <TabsList className="h-11 bg-transparent p-0 gap-4">
                                        <TabsTrigger
                                            value="overview"
                                            className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-11 px-0"
                                        >
                                            <HugeiconsIcon icon={InformationCircleIcon} className="size-3.5 mr-1.5" />
                                            Overview
                                        </TabsTrigger>
                                        <TabsTrigger
                                            value="jobs"
                                            className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-11 px-0"
                                        >
                                            <HugeiconsIcon icon={TaskDone01Icon} className="size-3.5 mr-1.5" />
                                            Jobs
                                        </TabsTrigger>
                                    </TabsList>
                                </div>

                                <div className="flex-1 overflow-hidden p-6 bg-muted/5">
                                    <TabsContent value="overview" className="h-full m-0 data-[state=inactive]:hidden overflow-auto">
                                        <QueueOverview queueName={selectedQueue} />
                                    </TabsContent>

                                    <TabsContent value="jobs" className="h-full m-0 data-[state=inactive]:hidden flex flex-col">
                                        <QueueJobs queueName={selectedQueue} />
                                    </TabsContent>
                                </div>
                            </Tabs>
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center text-muted-foreground">
                                <HugeiconsIcon icon={TaskDone01Icon} className="size-16 mb-4 opacity-20" />
                                <h3 className="text-lg font-medium">Select a Queue</h3>
                                <p className="text-sm opacity-70">Choose a queue from the sidebar or create a new one.</p>
                            </div>
                        )}
                    </ResizablePanel>
                </ResizablePanelGroup>
            </div>
        </div>
    )
}

function QueueOverview({ queueName }: { queueName: string }) {
    const [messageInput, setMessageInput] = useState('{\n  "type": "task",\n  "data": "hello"\n}')
    const [sendStatus, setSendStatus] = useState<{ type: 'success' | 'error' | null; message: string }>({ type: null, message: '' })
    const enqueueMutation = useEnqueue()

    const handleSendMessage = async () => {
        try {
            // Verify JSON validity (optional, payload is just bytes)
            JSON.parse(messageInput)

            await enqueueMutation.mutateAsync({
                queue: queueName,
                payload: messageInput,
            })
            setSendStatus({ type: 'success', message: 'Message enqueued successfully!' })
            setTimeout(() => setSendStatus({ type: null, message: '' }), 3000)
        } catch (error) {
            setSendStatus({ type: 'error', message: error instanceof Error ? error.message : "Failed to send message" })
        }
    }

    return (
        <div className="max-w-2xl space-y-6">
            <div className="border border-border rounded-lg p-4 bg-background">
                <div className="flex items-center gap-2 mb-3">
                    <HugeiconsIcon icon={Sent02Icon} className="size-5 text-queues" strokeWidth={2} />
                    <h3 className="text-sm font-semibold">Enqueue Message</h3>
                </div>

                <div className="space-y-3">
                    <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Message Payload (JSON)</label>
                        <Textarea
                            value={messageInput}
                            onChange={(e) => setMessageInput(e.target.value)}
                            className="font-mono text-xs h-32"
                            placeholder='{"key": "value"}'
                        />
                    </div>

                    <div className="flex items-center gap-3">
                        <Button
                            onClick={handleSendMessage}
                            disabled={enqueueMutation.isPending}
                            className="bg-queues hover:bg-queues/90 text-white"
                        >
                            {enqueueMutation.isPending ? "Sending..." : "Send Message"}
                        </Button>

                        {sendStatus.type && (
                            <div className={cn(
                                "flex items-center gap-2 text-sm",
                                sendStatus.type === 'success' ? "text-green-600" : "text-red-600"
                            )}>
                                <HugeiconsIcon
                                    icon={sendStatus.type === 'success' ? CheckmarkCircle02Icon : AlertCircleIcon}
                                    className="size-4"
                                    strokeWidth={2}
                                />
                                <span>{sendStatus.message}</span>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="p-4 rounded-lg bg-blue-500/10 border border-blue-500/20">
                <div className="flex items-start gap-3">
                    <HugeiconsIcon icon={InformationCircleIcon} className="size-5 text-blue-500 mt-0.5" strokeWidth={2} />
                    <div className="space-y-2 text-sm">
                        <p className="font-medium text-blue-600">How Queues Work</p>
                        <p className="text-blue-600/80">
                            Messages are stored in Redis lists. You can consume them via your application or standard Redis clients.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    )
}

function QueueJobs({ queueName }: { queueName: string }) {
    const [statusFilter, setStatusFilter] = useState<JobStatus>(JobStatus.PENDING)
    const { data: jobsResponse, isLoading, refetch } = useJobs(queueName, statusFilter)

    return (
        <div className="flex-1 flex flex-col min-h-0 bg-background border border-border rounded-lg overflow-hidden">
            <div className="p-2 border-b border-border flex items-center justify-between bg-muted/20">
                <div className="flex gap-1">
                    {[
                        { label: "Pending", value: JobStatus.PENDING },
                        { label: "Running", value: JobStatus.RUNNING },
                        { label: "Completed", value: JobStatus.COMPLETED },
                        { label: "Failed", value: JobStatus.FAILED },
                    ].map((status) => (
                        <button
                            key={status.label}
                            onClick={() => setStatusFilter(status.value)}
                            className={cn(
                                "px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                                statusFilter === status.value
                                    ? "bg-accent text-accent-foreground shadow-sm"
                                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                            )}
                        >
                            {status.label}
                        </button>
                    ))}
                </div>
                <Button size="sm" variant="ghost" onClick={() => refetch()} disabled={isLoading}>
                    <HugeiconsIcon icon={RefreshIcon} className={cn("size-3.5 mr-1.5", isLoading && "animate-spin")} />
                    Refresh
                </Button>
            </div>

            <div className="flex-1 overflow-auto">
                {isLoading ? (
                    <div className="p-8 flex items-center justify-center text-muted-foreground">
                        Loading jobs...
                    </div>
                ) : !jobsResponse?.jobs?.length ? (
                    <div className="flex flex-col items-center justify-center h-full text-muted-foreground/50 p-8">
                        <HugeiconsIcon icon={TaskDone01Icon} className="size-10 mb-2 opacity-20" />
                        <p>No {getStatusLabel(statusFilter).toLowerCase()} jobs found</p>
                    </div>
                ) : (
                    <table className="w-full text-sm">
                        <thead className="bg-muted/50 sticky top-0">
                            <tr>
                                <th className="px-4 py-2 text-left font-medium text-muted-foreground text-xs w-[100px]">ID</th>
                                <th className="px-4 py-2 text-left font-medium text-muted-foreground text-xs">Payload</th>
                                <th className="px-4 py-2 text-left font-medium text-muted-foreground text-xs w-[100px]">Attempts</th>
                                <th className="px-4 py-2 text-left font-medium text-muted-foreground text-xs w-[150px]">Created</th>
                                <th className="px-4 py-2 text-left font-medium text-muted-foreground text-xs w-[100px]">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {jobsResponse.jobs.map((job) => (
                                <tr key={job.id} className="hover:bg-muted/30">
                                    <td className="px-4 py-2 font-mono text-xs">{job.id}</td>
                                    <td className="px-4 py-2">
                                        <div className="font-mono text-xs text-muted-foreground truncate max-w-[300px]" title={decodePayload(job.payload)}>
                                            {decodePayload(job.payload)}
                                        </div>
                                    </td>
                                    <td className="px-4 py-2">{job.attempts}</td>
                                    <td className="px-4 py-2 text-xs text-muted-foreground">
                                        {job.createdAt ? formatRelativeTime(job.createdAt.toDate()) : "-"}
                                    </td>
                                    <td className="px-4 py-2">
                                        <Badge status={job.status} />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    )
}

function formatRelativeTime(date: Date): string {
    const now = new Date()
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000)

    if (diffInSeconds < 60) return "just now"
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`
    return `${Math.floor(diffInSeconds / 86400)}d ago`
}

function getStatusLabel(status: JobStatus): string {
    switch (status) {
        case JobStatus.PENDING: return "Pending"
        case JobStatus.RUNNING: return "Running"
        case JobStatus.COMPLETED: return "Completed"
        case JobStatus.FAILED: return "Failed"
        case JobStatus.CANCELLED: return "Cancelled"
        default: return "Unknown"
    }
}

function Badge({ status }: { status: JobStatus }) {
    let colorClass = "bg-gray-100 text-gray-800"
    let label = getStatusLabel(status)

    switch (status) {
        case JobStatus.PENDING:
            colorClass = "bg-yellow-100 text-yellow-800 border-yellow-200"
            break
        case JobStatus.RUNNING:
            colorClass = "bg-blue-100 text-blue-800 border-blue-200"
            break
        case JobStatus.COMPLETED:
            colorClass = "bg-green-100 text-green-800 border-green-200"
            break
        case JobStatus.FAILED:
            colorClass = "bg-red-100 text-red-800 border-red-200"
            break
    }

    return (
        <span className={cn("px-2 py-0.5 rounded-full text-[10px] uppercase font-bold border", colorClass)}>
            {label}
        </span>
    )
}

function decodePayload(bytes: Uint8Array): string {
    try {
        return new TextDecoder().decode(bytes)
    } catch {
        return "<binary>"
    }
}
