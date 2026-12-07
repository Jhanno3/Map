import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { PlannerPage } from '@/pages/PlannerPage';

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PlannerPage />
    </QueryClientProvider>
  );
}
