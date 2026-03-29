import { Switch, Route, Router as WouterRouter } from "wouter";
import { useParams } from "wouter";
import { useState, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { TeacherWorkspace } from "@/components/TeacherWorkspace";
import { AssessmentView } from "@/components/Assessment";
import { StudentApp } from "@/components/StudentApp";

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

interface AssessmentData {
  assessmentId: string;
  competenceLibelle: string;
  questions: Array<{
    id: string;
    type: "open" | "mcq";
    question: string;
    choices?: string[];
    correctAnswer: string;
    explanation: string;
    maxScore: number;
  }>;
}

function AssessmentPage() {
  const { assessmentId } = useParams<{ assessmentId: string }>();
  const [data, setData] = useState<AssessmentData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!assessmentId) return;
    fetch(`${API_BASE}/assessments/${assessmentId}`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => setError("Impossible de charger l'évaluation."))
      .finally(() => setLoading(false));
  }, [assessmentId]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-sm text-gray-500">Chargement…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-sm text-red-500">{error ?? "Évaluation introuvable."}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col max-w-lg mx-auto">
      <AssessmentView
        assessmentId={data.assessmentId}
        studentId=""
        questions={data.questions}
        competenceLibelle={data.competenceLibelle}
        apiBase={API_BASE}
      />
    </div>
  );
}

function StudentPage() {
  const { studentId } = useParams<{ studentId: string }>();
  if (!studentId) return <div style={{ padding: 24, color: "#ef4444" }}>Student ID manquant</div>;
  return <StudentApp studentId={studentId} apiBase={API_BASE} />;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/student/:studentId" component={StudentPage} />
      <Route path="/teacher/:teacherId" component={TeacherPage} />
      <Route path="/assessment/:assessmentId" component={AssessmentPage} />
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
