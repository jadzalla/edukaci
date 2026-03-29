import { useState } from "react";

interface Tier {
  id: string;
  labelFr: string;
  priceXof: number;
  durationDays: number;
  subjectsAllowed: string[];
}

interface Props {
  studentId: string;
  tiers: Tier[];
  apiBase?: string;
  onSuccess?: () => void;
}

type Provider = "cinetpay" | "wave";

const PROVIDER_LABELS: Record<Provider, string> = {
  cinetpay: "Orange Money / MTN MoMo / Carte",
  wave: "Wave CI",
};

function formatXof(amount: number): string {
  return new Intl.NumberFormat("fr-CI").format(amount) + " F CFA";
}

function durationLabel(days: number): string {
  if (days >= 270) return "Saison scolaire (Oct–Juin)";
  if (days >= 30) return `${Math.round(days / 30)} mois`;
  return `${days} jours`;
}

export function PaymentFlow({ studentId, tiers, apiBase = "/api", onSuccess }: Props) {
  const [selectedTier, setSelectedTier] = useState<string | null>(null);
  const [provider, setProvider] = useState<Provider>("cinetpay");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tier = tiers.find((t) => t.id === selectedTier);

  const initiate = async () => {
    if (!selectedTier || loading) return;
    setLoading(true);
    setError(null);

    try {
      const endpoint =
        provider === "cinetpay"
          ? `${apiBase}/payments/cinetpay/initiate`
          : `${apiBase}/payments/wave/initiate`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId, tierId: selectedTier }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? "Erreur lors de l'initialisation du paiement.");
        return;
      }

      window.location.href = data.paymentUrl;
    } catch {
      setError("Impossible de se connecter au service de paiement. Vérifie ta connexion.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      <p className="text-sm font-semibold text-gray-800">Choisir un abonnement</p>

      <div className="space-y-2">
        {tiers.map((t) => (
          <button
            key={t.id}
            onClick={() => setSelectedTier(t.id)}
            className={`w-full text-left px-4 py-3 rounded-xl border transition-colors ${
              selectedTier === t.id
                ? "border-green-500 bg-green-50"
                : "border-gray-200"
            }`}
          >
            <div className="flex justify-between items-center">
              <span className="text-sm font-semibold text-gray-800">{t.labelFr}</span>
              <span className="text-sm font-bold text-green-700">{formatXof(t.priceXof)}</span>
            </div>
            <div className="flex gap-2 mt-0.5">
              <span className="text-xs text-gray-500">{durationLabel(t.durationDays)}</span>
              <span className="text-gray-300">·</span>
              <span className="text-xs text-gray-500">
                {t.subjectsAllowed.join(", ")}
              </span>
            </div>
          </button>
        ))}
      </div>

      {selectedTier && (
        <div>
          <p className="text-xs font-medium text-gray-600 mb-2">Mode de paiement</p>
          <div className="space-y-1.5">
            {(["cinetpay", "wave"] as Provider[]).map((p) => (
              <button
                key={p}
                onClick={() => setProvider(p)}
                className={`w-full text-left px-4 py-2.5 rounded-xl border text-sm ${
                  provider === p
                    ? "border-green-500 bg-green-50 font-medium text-green-800"
                    : "border-gray-200 text-gray-700"
                }`}
              >
                {PROVIDER_LABELS[p]}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <button
        onClick={initiate}
        disabled={!selectedTier || loading}
        className="w-full py-3 rounded-xl bg-green-700 text-white text-sm font-semibold disabled:opacity-40 active:bg-green-800"
      >
        {loading
          ? "Redirection vers le paiement…"
          : tier
          ? `Payer ${formatXof(tier.priceXof)}`
          : "Sélectionne un abonnement"}
      </button>

      <p className="text-xs text-gray-400 text-center">
        Paiement sécurisé · Aucune donnée de carte stockée
      </p>
    </div>
  );
}
