import { useState } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import {
    TaskDone01Icon,
    Sent02Icon,
    InformationCircleIcon,
    Settings02Icon,
    CheckmarkCircle02Icon,
    AlertCircleIcon,
    PlusSignIcon,
} from "@hugeicons/core-free-icons"
import { useTopics, useCreateTopic, usePublishMessage } from "@/api/hooks"
import { ScrollArea } from "@/components/ui/scroll-area"
import { PageHeader } from "@/components/ui/page-header"
import { StatsCard, StatsCardGroup } from "@/components/ui/stats-card"
import { DataTableLoading } from "@/components/ui/data-table"
import { EmptyState } from "@/components/ui/empty-state"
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
import { Button } from "@/components/ui/button"
import type { Topic } from "@/api/gen/proto/localstack/pubsub/v1/pubsub_pb"

export function PubSubExplorer() {
    const [selectedTopic, setSelectedTopic] = useState<string | null>(null)
    const [messageInput, setMessageInput] = useState('{\n  "type": "event",\n  "data": "hello"\n}')
    const [sendStatus, setSendStatus] = useState<{ type: 'success' | 'error' | null; message: string }>({ type: null, message: '' })
    const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
    const [newTopicName, setNewTopicName] = useState("")

    const { data: topicsData, isLoading } = useTopics()
    const createTopicMutation = useCreateTopic()
    const publishMutation = usePublishMessage()

    const handleCreateTopic = async () => {
        if (!newTopicName.trim()) return
        try {
            await createTopicMutation.mutateAsync(newTopicName)
            setSelectedTopic(newTopicName)
            setIsCreateDialogOpen(false)
            setNewTopicName("")
        } catch (error) {
            console.error("Failed to create topic:", error)
        }
    }

    const handleSendMessage = async () => {
        if (!selectedTopic) return

        try {
            const message = JSON.parse(messageInput)
            await publishMutation.mutateAsync({ topic: selectedTopic, payload: JSON.stringify(message) })
            setSendStatus({ type: 'success', message: 'Message published successfully!' })
            setTimeout(() => setSendStatus({ type: null, message: '' }), 5000)
        } catch (error) {
            if (error instanceof SyntaxError) {
                setSendStatus({ type: 'error', message: 'Invalid JSON. Please check your message format.' })
            } else {
                setSendStatus({ type: 'error', message: (error as Error).message })
            }
        }
    }

    if (isLoading) {
        return (
            <div className="p-6">
                <DataTableLoading />
            </div>
        )
    }

    const topics = topicsData?.topics ?? []

    if (!topics.length) {
        return (
            <div className="p-6">
                <PageHeader
                    icon={TaskDone01Icon}
                    iconColor="text-queues"
                    title="Pub/Sub"
                    description="Redis-backed Pub/Sub for event-driven architectures"
                />
                <EmptyState
                    icon={TaskDone01Icon}
                    title="No Topics configured"
                    description="Create your first topic to get started"
                    className="mt-8"
                />
            </div>
        )
    }

    const selectedTopicData = topics.find((t: Topic) => t.name === selectedTopic)

    return (
        <div className="h-full flex flex-col">
            {/* Header */}
            <div className="p-6 border-b border-border">
                <PageHeader
                    icon={TaskDone01Icon}
                    iconColor="text-queues"
                    title="Pub/Sub"
                    description="Redis-backed Pub/Sub for event-driven architectures"
                />

                {/* Stats */}
                <StatsCardGroup className="mt-6">
                    <StatsCard
                        icon={TaskDone01Icon}
                        iconColor="text-queues"
                        label="Topics"
                        value={topics.length}
                        description="Message streams"
                    />
                    <StatsCard
                        icon={Sent02Icon}
                        iconColor="text-muted-foreground"
                        label="Total Messages"
                        value={topics.reduce((acc: number, t: Topic) => acc + Number(t.messageCount), 0)}
                        description="Across all topics"
                    />
                </StatsCardGroup>
            </div>

            <div className="flex-1 flex min-h-0">
                {/* Topic List */}
                <div className="w-64 border-r border-border flex flex-col bg-muted/30">
                    <div className="p-3 border-b border-border flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                            Topics
                        </span>
                        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
                            <DialogTrigger asChild>
                                <Button size="icon" variant="ghost" className="h-6 w-6">
                                    <HugeiconsIcon icon={PlusSignIcon} className="size-4" />
                                </Button>
                            </DialogTrigger>
                            <DialogContent>
                                <DialogHeader>
                                    <DialogTitle>Create Topic</DialogTitle>
                                    <DialogDescription>
                                        Enter a name for the new topic.
                                    </DialogDescription>
                                </DialogHeader>
                                <div className="grid gap-4 py-4">
                                    <Input
                                        id="name"
                                        placeholder="events.user"
                                        value={newTopicName}
                                        onChange={(e) => setNewTopicName(e.target.value)}
                                        onKeyDown={(e) => e.key === "Enter" && handleCreateTopic()}
                                    />
                                </div>
                                <DialogFooter>
                                    <Button onClick={handleCreateTopic} disabled={createTopicMutation.isPending || !newTopicName.trim()}>
                                        Create Topic
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    </div>
                    <ScrollArea className="flex-1">
                        <div className="p-2 space-y-1">
                            {topics.map((topic: Topic) => (
                                <button
                                    key={topic.name}
                                    onClick={() => setSelectedTopic(topic.name)}
                                    className={cn(
                                        "w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 transition-colors",
                                        selectedTopic === topic.name
                                            ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                                            : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                    )}
                                >
                                    <HugeiconsIcon
                                        icon={TaskDone01Icon}
                                        className={cn("size-4", selectedTopic === topic.name && "text-queues")}
                                        strokeWidth={2}
                                    />
                                    <div className="flex-1 min-w-0">
                                        <div className="truncate font-medium">{topic.name}</div>
                                        <div className="text-[10px] opacity-60">{Number(topic.messageCount)} messages</div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </ScrollArea>
                </div>

                {/* Main Content */}
                <div className="flex-1 flex flex-col min-w-0">
                    {selectedTopic ? (
                        <div className="flex-1 overflow-auto p-6">
                            <div className="max-w-2xl space-y-6">
                                {/* Send Message Form */}
                                <div className="border border-border rounded-lg p-4">
                                    <div className="flex items-center gap-2 mb-3">
                                        <HugeiconsIcon icon={Sent02Icon} className="size-5 text-queues" strokeWidth={2} />
                                        <h3 className="text-sm font-semibold">Publish to {selectedTopic}</h3>
                                    </div>

                                    <div className="space-y-3">
                                        <div>
                                            <label className="text-xs text-muted-foreground mb-1 block">Message (JSON)</label>
                                            <textarea
                                                value={messageInput}
                                                onChange={(e) => setMessageInput(e.target.value)}
                                                className="w-full h-32 px-3 py-2 rounded-md bg-muted border border-border font-mono text-xs resize-none focus:outline-none focus:ring-2 focus:ring-queues/50"
                                                placeholder='{"type": "event", "data": "hello"}'
                                            />
                                        </div>

                                        <div className="flex items-center gap-3">
                                            <button
                                                onClick={handleSendMessage}
                                                disabled={publishMutation.isPending}
                                                className="px-4 py-2 bg-queues text-white text-sm font-medium rounded-md hover:bg-queues/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                                            >
                                                {publishMutation.isPending ? (
                                                    <>
                                                        <span className="size-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                                        Publishing...
                                                    </>
                                                ) : (
                                                    <>
                                                        <HugeiconsIcon icon={Sent02Icon} className="size-4" strokeWidth={2} />
                                                        Publish Message
                                                    </>
                                                )}
                                            </button>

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

                                {/* How it works info */}
                                <div className="p-4 rounded-lg bg-blue-500/10 border border-blue-500/20">
                                    <div className="flex items-start gap-3">
                                        <HugeiconsIcon icon={InformationCircleIcon} className="size-5 text-blue-500 mt-0.5" strokeWidth={2} />
                                        <div className="space-y-2 text-sm">
                                            <p className="font-medium text-blue-600">How Pub/Sub Works</p>
                                            <ol className="list-decimal list-inside space-y-1 text-blue-600/80">
                                                <li><strong>Publish</strong> messages to a topic</li>
                                                <li><strong>Topics</strong> store messages in Redis Streams</li>
                                                <li><strong>Subscribers</strong> consume messages in real-time</li>
                                                <li><strong>Consumer Groups</strong> enable distributed processing</li>
                                            </ol>
                                        </div>
                                    </div>
                                </div>

                                {/* Topic Stats */}
                                {selectedTopicData && (
                                    <div className="border border-border rounded-lg p-4">
                                        <div className="flex items-center gap-2 mb-3">
                                            <HugeiconsIcon icon={Settings02Icon} className="size-5 text-muted-foreground" strokeWidth={2} />
                                            <h3 className="text-sm font-semibold">Topic Statistics</h3>
                                        </div>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div className="p-3 bg-muted rounded-md">
                                                <div className="text-xs text-muted-foreground">Total Messages</div>
                                                <div className="font-mono text-sm">{Number(selectedTopicData.messageCount)}</div>
                                            </div>
                                            <div className="p-3 bg-muted rounded-md">
                                                <div className="text-xs text-muted-foreground">Consumer Groups</div>
                                                <div className="font-mono text-sm">{selectedTopicData.consumerCount}</div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="flex-1 flex items-center justify-center p-6">
                            <div className="text-center max-w-md">
                                <HugeiconsIcon icon={TaskDone01Icon} className="size-12 text-muted-foreground/50 mx-auto mb-4" strokeWidth={1.5} />
                                <h3 className="text-lg font-semibold mb-2">Select a Topic</h3>
                                <p className="text-sm text-muted-foreground mb-4">
                                    Choose a topic from the sidebar to publish messages.
                                </p>
                                <div className="p-4 rounded-lg bg-muted/50 text-left text-sm">
                                    <p className="font-medium mb-2">With LocalStack Pub/Sub you can:</p>
                                    <ul className="space-y-1 text-muted-foreground text-xs">
                                        <li>• Publish messages to topics directly from the dashboard</li>
                                        <li>• View message counts and consumer groups</li>
                                        <li>• Test event-driven architectures locally</li>
                                    </ul>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
