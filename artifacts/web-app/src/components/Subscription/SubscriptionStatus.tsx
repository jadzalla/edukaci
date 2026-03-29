interface SubscriptionStatusData {
  studentId?: string;
  isPilotBypass: boolean;
  hasActiveSubscription: boolean;
  tierId?: string | null;
  subjectsAllowed: string[];
  expiresAt?: string | null;
  canAccess?: boolean;
}

const TIER_LABELS: Record<string, string> = {
  eleve: "Élève",
  eleve_plus: "Élève+",
  famille: "Famille",
  bac_prep: "BAC Prep",
};

interface Props {
  status: SubscriptionStatusData;
  onSubscribe?: () => void;
  compact?: boolean;
}

export function SubscriptionStatus({ status, onSubscribe, compact }: Props) {
  if (compact) {
    if (status.isPilotBypass) {
      return (
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            background: "rgba(29,158,117,0.2)",
            color: "#1d9e75",
            padding: "3px 8px",
            borderRadius: 20,
            border: "1px solid rgba(29,158,117,0.3)",
          }}
        >
          Pilote ✓
        </span>
      );
    }
    if (status.hasActiveSubscription) {
      return (
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            background: "rgba(29,158,117,0.2)",
            color: "#1d9e75",
            padding: "3px 8px",
            borderRadius: 20,
            border: "1px solid rgba(29,158,117,0.3)",
          }}
        >
          Actif ✓
        </span>
      );
    }
    return (
      <span
        style={{
          fontSize: 11,
          fontWeight: 600,
          background: "rgba(245,158,11,0.15)",
          color: "#f59e0b",
          padding: "3px 8px",
          borderRadius: 20,
          border: "1px solid rgba(245,158,11,0.3)",
        }}
      >
        S'abonner
      </span>
    );
  }

  if (status.isPilotBypass) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 bg-green-50 border border-green-200 rounded-xl">
        <span className="text-xs font-semibold text-green-700">Accès pilote</span>
        <span className="text-xs text-green-600">— Toutes matières incluses</span>
      </div>
    );
  }

  if (status.hasActiveSubscription && status.tierId) {
    const expiresDate = status.expiresAt
      ? new Date(status.expiresAt).toLocaleDateString("fr-FR", {
          day: "2-digit",
          month: "long",
        })
      : null;
    return (
      <div className="flex items-center gap-2 px-3 py-2 bg-green-50 border border-green-200 rounded-xl">
        <span className="text-xs font-semibold text-green-700">
          {TIER_LABELS[status.tierId] ?? status.tierId}
        </span>
        {expiresDate && (
          <span className="text-xs text-green-600">— jusqu'au {expiresDate}</span>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl">
      <span className="text-xs text-amber-700">Pas d'abonnement actif</span>
      {onSubscribe && (
        <button
          onClick={onSubscribe}
          className="text-xs font-semibold text-amber-800 underline"
        >
          S'abonner
        </button>
      )}
    </div>
  );
}
