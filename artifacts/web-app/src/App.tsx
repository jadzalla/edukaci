import { Switch, Route, Router as WouterRouter } from "wouter";
import { useParams } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { TeacherWorkspace } from "@/components/TeacherWorkspace";

const queryClient = new QueryClient();

const BASE = import.meta.env.BASE_URL ?? "/";
const API_BASE = `${BASE.replace(/\/$/, "")}/api`;

function Home() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gray-50">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-gray-900">Edukaci</h1>
        <p className="mt-2 text-sm text-gray-600">
          Tuteur Socratique — Côte d'Ivoire 3ème BEPC
        </p>
      </div>
    </div>
  );
}

function TeacherPage() {
  const { teacherId } = useParams<{ teacherId: string }>();
  return <TeacherWorkspace teacherId={teacherId} apiBase={API_BASE} />;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/teacher/:teacherId" component={TeacherPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
