import { BrowserRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Layout } from "@/components/layout/Layout";
import { Home } from "@/pages/Home";
import { DatabasesPage } from "@/pages/Databases";
import DatabaseDetailsPage from "@/pages/DatabaseDetails";
import TableDataPage from "@/pages/TableData";
import KVExplorer from "@/pages/KVExplorer";
import StorageExplorer from "@/pages/StorageExplorer";
import LogsPage from "@/pages/Logs";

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
                        <Route path="databases" element={<DatabasesPage />} />
                        <Route path="databases/:id" element={<DatabaseDetailsPage />} />
                        <Route path="databases/:id/tables/:table" element={<TableDataPage />} />
                        <Route path="kv" element={<KVExplorer />} />
                        <Route path="storage" element={<StorageExplorer />} />
                        <Route path="logs" element={<LogsPage />} />
                        {/* Fallback for now */}
                        <Route path="*" element={<Home />} />
                    </Route>
                </Routes>
            </BrowserRouter>
        </QueryClientProvider>
    );
}

export default App;
