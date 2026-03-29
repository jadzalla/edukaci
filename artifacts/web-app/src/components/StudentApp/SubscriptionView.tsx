import { useState, useEffect } from "react";
import { PaymentFlow } from "../Subscription/PaymentFlow";
import { SubscriptionStatus } from "../Subscription/SubscriptionStatus";

interface Tier {
  id: string;
  labelFr: string;
  priceXof: number;
  durationDays: number;
  subjectsAllowed: string[];
  maxStudents: number;
}

interface SubStatus {
  canAccess: boolean;
  isPilotBypass: boolean;
  hasActiveSubscription: boolean;
  tierId?: string | null;
  subjectsAllowed: string[];
  expiresAt?: string | null;
}

interface Props {
  studentId: string;
  subStatus: SubStatus | null;
  apiBase: string;
  onStatusChange: (status: SubStatus) => void;
}

export function SubscriptionView({ studentId, subStatus, apiBase, onStatusChange }: Props) {
  const [tiers, setTiers] = useState<Tier[]>([]);

  useEffect(() => {
    fetch(`${apiBase}/payments/tiers`)
      .then((r) => r.json())
      .then(setTiers)
      .catch(() => {});
  }, [apiBase]);

  const refreshStatus = () => {
    fetch(`${apiBase}/payments/status/${studentId}`)
      .then((r) => r.json())
      .then(onStatusChange)
      .catch(() => {});
  };

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: "24px 20px 40px" }}>
      <h2
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: "#f5f0e8",
          marginBottom: 20,
          letterSpacing: "-0.3px",
        }}
      >
        Abonnement
      </h2>

      {subStatus && (
        <div style={{ marginBottom: 28 }}>
          <SubscriptionStatus
            status={subStatus}
            onSubscribe={() => {}}
          />
        </div>
      )}

      {subStatus?.isPilotBypass && (
        <div
          style={{
            background: "rgba(29,158,117,0.1)",
            border: "1px solid rgba(29,158,117,0.2)",
            borderRadius: 14,
            padding: "16px 18px",
            marginBottom: 24,
          }}
        >
          <p style={{ fontSize: 14, color: "#1d9e75", fontWeight: 600, marginBottom: 4 }}>
            Accès pilote actif
          </p>
          <p style={{ fontSize: 13, color: "rgba(245,240,232,0.5)", lineHeight: 1.5 }}>
            Ton école participe au programme pilote Edukaci. Tu as accès gratuit
            à toutes les matières pendant toute la durée du pilote.
          </p>
        </div>
      )}

      {!subStatus?.isPilotBypass && (
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 600, color: "#f5f0e8", marginBottom: 16 }}>
            Nos offres
          </h3>
          <PaymentFlow
            studentId={studentId}
            tiers={tiers}
            apiBase={apiBase}
            onSuccess={refreshStatus}
          />
        </div>
      )}
    </div>
  );
}
