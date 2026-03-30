import { useState, useEffect } from "react";
import { useViewStack } from "../../hooks/useViewStack";
import { HomeScreen } from "./HomeScreen";
import { SubjectView } from "./SubjectView";
import { TutorChat } from "./TutorChat";
import { VirtualLab } from "../VirtualLab/VirtualLab";
import { AssessmentView } from "../Assessment/AssessmentView";
import { SubscriptionView } from "./SubscriptionView";
import { SubscriptionStatus as SubStatusBar } from "../Subscription/SubscriptionStatus";

interface SubscriptionStatus {
  canAccess: boolean;
  isPilotBypass: boolean;
  hasActiveSubscription: boolean;
  tierId?: string | null;
  subjectsAllowed: string[];
  expiresAt?: string | null;
}

interface Props {
  studentId: string;
  apiBase?: string;
}

export function StudentApp({ studentId, apiBase = "/api" }: Props) {
  const { current, canGoBack, push, pop } = useViewStack({ type: "home" });
  const [subStatus, setSubStatus] = useState<SubscriptionStatus | null>(null);
  const [studentName, setStudentName] = useState<string>("");

  useEffect(() => {
    fetch(`${apiBase}/payments/status/${studentId}`)
      .then((r) => r.json())
      .then(setSubStatus)
      .catch(() => {});
  }, [studentId, apiBase]);

  const onNameResolved = (name: string) => setStudentName(name);

  return (
    <div
      style={{
        background: "#0f0d0b",
        minHeight: "100dvh",
        maxWidth: 480,
        margin: "0 auto",
        fontFamily: "'Sora', system-ui, sans-serif",
        color: "#f5f0e8",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Top bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "16px 20px 12px",
          borderBottom: "1px solid rgba(255,255,255,0.06)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {canGoBack && (
            <button
              onClick={pop}
              style={{
                background: "none",
                border: "none",
                color: "#f5f0e8",
                cursor: "pointer",
                fontSize: 20,
                padding: "0 8px 0 0",
                lineHeight: 1,
              }}
              aria-label="Retour"
            >
              ←
            </button>
          )}
          <span
            style={{
              fontWeight: 700,
              fontSize: 18,
              letterSpacing: "-0.5px",
              color: "#1d9e75",
            }}
          >
            Edukaci
          </span>
          {studentName && (
            <span style={{ fontSize: 13, color: "rgba(245,240,232,0.5)" }}>
              · {studentName.split(" ")[0]}
            </span>
          )}
        </div>

        <button
          onClick={() => push({ type: "subscription" })}
          style={{ background: "none", border: "none", cursor: "pointer", padding: 0 }}
          aria-label="Abonnement"
        >
          {subStatus && <SubStatusBar status={subStatus} compact />}
        </button>
      </div>

      {/* View content */}
      <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
        {current.type === "home" && (
          <HomeScreen
            studentId={studentId}
            apiBase={apiBase}
            onSubjectSelect={(subject) => push({ type: "subject", subject })}
          />
        )}

        {current.type === "subject" && (
          <SubjectView
            studentId={studentId}
            subject={current.subject}
            apiBase={apiBase}
            onStartTutor={(leconId, leconTitre, competenceLibelle) =>
              push({ type: "tutor", leconId, leconTitre, competenceLibelle })
            }
            onStartLab={(tpFicheId) => push({ type: "lab", tpFicheId })}
            onStartAssessment={(assessmentId, competenceLibelle, questions) =>
              push({ type: "assessment", assessmentId, competenceLibelle, questions })
            }
          />
        )}

        {current.type === "tutor" && (
          <TutorChat
            studentId={studentId}
            leconId={current.leconId}
            leconTitre={current.leconTitre}
            competenceLibelle={current.competenceLibelle}
            apiBase={apiBase}
            onNameResolved={onNameResolved}
            onBack={pop}
          />
        )}

        {current.type === "lab" && (
          <VirtualLab
            studentId={studentId}
            tpFicheId={current.tpFicheId}
            apiBase={apiBase}
          />
        )}

        {current.type === "assessment" && (
          <AssessmentView
            assessmentId={current.assessmentId}
            studentId={studentId}
            questions={current.questions as never[]}
            competenceLibelle={current.competenceLibelle}
            apiBase={apiBase}
          />
        )}

        {current.type === "subscription" && (
          <SubscriptionView
            studentId={studentId}
            subStatus={subStatus}
            apiBase={apiBase}
            onStatusChange={setSubStatus}
          />
        )}
      </div>
    </div>
  );
}
