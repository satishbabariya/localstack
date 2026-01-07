import { HugeiconsIcon } from "@hugeicons/react";
import {
    Database02Icon,
    HardDriveIcon,
    Folder01Icon,
    Layers01Icon,
    LinkSquare01Icon,
    RefreshIcon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

function ChromeIcon({ className }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
            <path d="M4.7434,22.505A12.9769,12.9769,0,0,0,14.88,28.949l5.8848-10.1927L16,16.0058,11.2385,18.755l-1.5875-2.75L8.4885,13.9919,5.3553,8.5649A12.9894,12.9894,0,0,0,4.7434,22.505Z" fill="#00ac47" />
            <path d="M16,3.0072A12.9769,12.9769,0,0,0,5.3507,8.5636l5.8848,10.1927L16,16.0057V10.5072H27.766A12.99,12.99,0,0,0,16,3.0072Z" fill="#ea4435" />
            <path d="M27.2557,22.505a12.9772,12.9772,0,0,0,.5124-12H15.9986v5.5011l4.7619,2.7492-1.5875,2.75-1.1625,2.0135-3.1333,5.4269A12.99,12.99,0,0,0,27.2557,22.505Z" fill="#ffba00" />
            <circle cx="15.9995" cy="16.0072" fill="#fff" r="5.5" />
            <circle cx="15.9995" cy="16.0072" fill="#4285f4" r="4.25" />
        </svg>
    );
}

interface LandingPageProps {
    onRetry?: () => void;
}

export function LandingPage({ onRetry }: LandingPageProps) {
    const port = "8080";

    return (
        <div className="h-screen overflow-hidden bg-gradient-to-b from-background to-muted/30 flex flex-col">
            {/* Header */}
            <header className="px-6 py-4 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                    <div className="size-8 rounded-lg bg-primary flex items-center justify-center">
                        <span className="text-white font-bold text-sm">L</span>
                    </div>
                    <span className="font-semibold text-lg">LocalStack</span>
                </div>
                <div className="flex items-center gap-4">
                    <a
                        href="https://github.com/satishbabariya/localstack"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                    >
                        <svg className="size-4" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
                        </svg>
                        GitHub
                    </a>
                </div>
            </header>

            {/* Main Content */}
            <main className="flex-1 flex flex-col items-center justify-center px-6 py-4">
                {/* Animated Icons */}
                <div className="flex items-center gap-2.5 mb-5">
                    {[
                        { icon: Database02Icon, color: "text-d1", delay: "0s" },
                        { icon: HardDriveIcon, color: "text-kv", delay: "0.1s" },
                        { icon: Folder01Icon, color: "text-r2", delay: "0.2s" },
                        { icon: Layers01Icon, color: "text-do", delay: "0.3s" },
                    ].map((item, i) => (
                        <div
                            key={i}
                            className="p-2.5 rounded-xl bg-card border border-border shadow-sm animate-bounce"
                            style={{ animationDelay: item.delay, animationDuration: "2s" }}
                        >
                            <HugeiconsIcon
                                icon={item.icon}
                                className={cn("size-5", item.color)}
                                strokeWidth={2}
                            />
                        </div>
                    ))}
                </div>

                {/* Title */}
                <h1 className="text-2xl font-bold text-center mb-2">
                    Waiting for LocalStack
                </h1>
                <p className="text-sm text-muted-foreground text-center max-w-md mb-5">
                    Ensure your LocalStack control plane is running to manage your local backend primitives.
                </p>

                {/* Check Connection Button */}
                <div className="flex items-center gap-3 mb-5">
                    <button
                        onClick={onRetry}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors font-medium text-sm"
                    >
                        <HugeiconsIcon icon={RefreshIcon} className="size-4" strokeWidth={2} />
                        Check Connection
                    </button>
                    <span className="text-xs text-muted-foreground">
                        <code className="px-1.5 py-0.5 bg-muted rounded">localhost:{port}</code>
                    </span>
                </div>

                {/* Warning Banner */}
                <div className="w-full max-w-2xl mb-4 bg-card border border-border rounded-xl p-3.5 flex items-start gap-4">
                    <ChromeIcon className="size-7 shrink-0" />
                    <div className="flex-1">
                        <p className="text-sm text-muted-foreground">
                            If your backend is running but you can't connect, check if your browser is blocking local network access.
                            Open "Site information" in the URL bar and make sure "Local network access" is enabled.
                        </p>
                    </div>
                </div>

                {/* Features */}
                <div className="mt-5 flex items-center gap-5">
                    {[
                        { label: "PostgreSQL", icon: Database02Icon, color: "text-d1" },
                        { label: "Redis KV", icon: HardDriveIcon, color: "text-kv" },
                        { label: "MinIO S3", icon: Folder01Icon, color: "text-r2" },
                        { label: "Temporal Actors", icon: Layers01Icon, color: "text-do" },
                    ].map((feature) => (
                        <div key={feature.label} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <HugeiconsIcon icon={feature.icon} className={cn("size-4", feature.color)} strokeWidth={2} />
                            {feature.label}
                        </div>
                    ))}
                </div>
            </main>

            {/* Footer */}
            <footer className="px-6 py-3 flex items-center justify-center shrink-0">
                <p className="text-xs text-muted-foreground">
                    Built with love for the local-first community
                </p>
            </footer>
        </div>
    );
}
