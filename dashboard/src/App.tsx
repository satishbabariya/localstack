import { BrowserRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Layout } from "@/components/layout/Layout";
import { Home } from "@/pages/Home";
import DatabasesExplorer from "@/pages/DatabasesExplorer";
import KVExplorer from "@/pages/KVExplorer";
import StorageExplorer from "@/pages/StorageExplorer";
import LogsPage from "./pages/Logs";
import QueuesPage from "./pages/Queues";
import { PubSubExplorer as PubSubPage } from "./pages/PubSub";

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            refetchOnWindowFocus: true,
            retry: 1,
            staleTime: 5000,
        },
    },
});

function App() {
    return (
        <QueryClientProvider client={queryClient}>
            <BrowserRouter>
                <Routes>
                    <Route path="/" element={<Layout />}>
                        <Route index element={<Home />} />
                        <Route path="databases" element={<DatabasesExplorer />} />
                        <Route path="databases/*" element={<DatabasesExplorer />} />
                        <Route path="kv" element={<KVExplorer />} />
                        <Route path="storage" element={<StorageExplorer />} />
                        <Route path="storage" element={<StorageExplorer />} />
                        <Route path="logs" element={<LogsPage />} />
                        <Route path="queues" element={<QueuesPage />} />
                        <Route path="pubsub" element={<PubSubPage />} />
                        {/* Fallback for now */}
                        <Route path="*" element={<Home />} />
                    </Route>
                </Routes>
            </BrowserRouter>
        </QueryClientProvider>
    );
}

export default App;
