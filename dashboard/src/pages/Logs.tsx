import { useState, useEffect, useRef, useCallback } from "react";
import { ConnectError, Code } from "@connectrpc/connect";
import { HugeiconsIcon } from "@hugeicons/react";
import {
    Delete02Icon,
    PauseIcon,
    PlayIcon,
    CommandLineIcon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/utils";
import { logsClient } from "@/api/hooks";
import { LogEntry, LogLevel } from "@/api/gen/proto/localstack/logs/v1/logs_pb";

const levelColors: Record<LogLevel, string> = {
    [LogLevel.UNSPECIFIED]: "text-foreground",
    [LogLevel.DEBUG]: "text-muted-foreground",
    [LogLevel.INFO]: "text-blue-600 dark:text-blue-400",
    [LogLevel.WARN]: "text-yellow-600 dark:text-yellow-400",
    [LogLevel.ERROR]: "text-red-600 dark:text-red-400",
};

const levelNames: Record<LogLevel, string> = {
    [LogLevel.UNSPECIFIED]: "LOG",
    [LogLevel.DEBUG]: "DEBUG",
    [LogLevel.INFO]: "INFO",
    [LogLevel.WARN]: "WARN",
    [LogLevel.ERROR]: "ERROR",
};

export default function LogsPage() {
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [isPaused, setIsPaused] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);
    const abortControllerRef = useRef<AbortController | null>(null);

    const connect = useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }

        const abortController = new AbortController();
        abortControllerRef.current = abortController;

        const stream = logsClient.streamLogs(
            { follow: true },
            { signal: abortController.signal }
        );

        console.log("Starting log stream...");

        (async () => {
            try {
                for await (const log of stream) {
                    if (isPaused) continue;
                    setLogs((prev) => {
                        const newLogs = [...prev, log];
                        return newLogs.length > 500 ? newLogs.slice(-500) : newLogs;
                    });
                }
            } catch (err: any) {
                if (err instanceof ConnectError && err.code === Code.Canceled) {
                    // Ignore cancellation
                    console.log("Stream canceled");
                    return;
                }
                if (err.name === "AbortError") {
                    return;
                }

                console.error("Stream error:", err);
            }
        })();
    }, [isPaused]);

    useEffect(() => {
        connect();
        return () => {
            abortControllerRef.current?.abort();
        };
    }, [connect]);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [logs]);

    const formatTime = (log: LogEntry) => {
        if (!log.timestamp) return "";
        return new Date(Number(log.timestamp.seconds) * 1000).toLocaleTimeString("en-US", {
            hour12: false,
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });
    };

    return (
        <div className="h-full flex flex-col">
            <div className="p-6 border-b border-border">
                <PageHeader
                    icon={CommandLineIcon}
                    iconColor="text-green-500"
                    title="Tail Logs"
                    description="Real-time control plane and provider logs"
                />

                <div className="mt-4 flex items-center gap-2">
                    <Button
                        variant={isPaused ? "default" : "outline"}
                        size="sm"
                        onClick={() => setIsPaused(!isPaused)}
                    >
                        <HugeiconsIcon
                            icon={isPaused ? PlayIcon : PauseIcon}
                            className="size-4 mr-1.5"
                            strokeWidth={2}
                        />
                        {isPaused ? "Resume" : "Pause"}
                    </Button>

                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setLogs([])}
                    >
                        <HugeiconsIcon
                            icon={Delete02Icon}
                            className="size-4 mr-1.5"
                            strokeWidth={2}
                        />
                        Clear
                    </Button>

                    <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                        <span
                            className={cn(
                                "size-2 rounded-full",
                                isPaused ? "bg-yellow-500" : "bg-green-500"
                            )}
                        />
                        {isPaused ? "Paused" : "Streaming"}
                        <span className="text-muted-foreground/60">
                            ({logs.length} logs)
                        </span>
                    </div>
                </div>
            </div>

            <ScrollArea ref={scrollRef} className="flex-1">
                <div className="p-4 font-mono text-sm">
                    {logs.length === 0 ? (
                        <div className="text-muted-foreground text-center py-20">
                            <HugeiconsIcon
                                icon={CommandLineIcon}
                                className="size-10 mx-auto opacity-30"
                                strokeWidth={1.5}
                            />
                            <p className="mt-4 text-sm">Waiting for logs...</p>
                            <p className="text-xs mt-1 opacity-60">
                                Logs from LocalStack will appear here
                            </p>
                        </div>
                    ) : (
                        <table className="w-full border-collapse">
                            <tbody>
                                {logs.map((log, i) => (
                                    <tr
                                        key={i}
                                        className={cn(
                                            "hover:bg-muted/50 transition-colors",
                                            log.level === LogLevel.ERROR && "bg-red-50 dark:bg-red-950/20"
                                        )}
                                    >
                                        <td className="py-0.5 pr-4 text-muted-foreground whitespace-nowrap align-top text-xs">
                                            {formatTime(log)}
                                        </td>
                                        <td className="py-0.5 pr-4 text-muted-foreground whitespace-nowrap align-top text-xs font-bold uppercase">
                                            [{log.service}]
                                        </td>
                                        <td className={cn(
                                            "py-0.5 pr-4 whitespace-nowrap align-top font-bold text-xs",
                                            levelColors[log.level]
                                        )}>
                                            {levelNames[log.level]}
                                        </td>
                                        <td className="py-0.5 text-foreground break-all text-xs leading-relaxed">
                                            {log.message}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </ScrollArea>
        </div>
    );
}
