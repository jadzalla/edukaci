import { Router, type IRouter } from "express";
import crypto from "crypto";
import { db } from "@workspace/db";
import { payments, subscriptions, SUBSCRIPTION_TIERS, type TierId } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { resolveAccess } from "../middleware/subscriptionGate";

const router: IRouter = Router();

// ─── GET /api/payments/tiers ──────────────────────────────────────────────────
router.get("/tiers", (_req, res) => {
  res.json(Object.values(SUBSCRIPTION_TIERS));
});

// ─── GET /api/payments/status/:studentId ─────────────────────────────────────
router.get("/status/:studentId", async (req, res) => {
  const access = await resolveAccess(req.params.studentId);
  res.json({ studentId: req.params.studentId, ...access });
});

// ─── Helper: activate subscription after successful payment ──────────────────
async function activateSubscription(
  studentId: string,
  tierId: TierId,
  paymentId: string
): Promise<void> {
  const tier = SUBSCRIPTION_TIERS[tierId];
  const now = new Date();
  const expiresAt = new Date(now.getTime() + tier.durationDays * 86_400_000);

  await db
    .update(subscriptions)
    .set({ status: "expired" })
    .where(eq(subscriptions.studentId, studentId));

  await db.insert(subscriptions).values({
    studentId,
    tierId,
    paymentId,
    status: "active",
    subjectsAllowed: [...tier.subjectsAllowed],
    startsAt: now,
    expiresAt,
  });
}

// ─── POST /api/payments/cinetpay/initiate ─────────────────────────────────────
router.post("/cinetpay/initiate", async (req, res) => {
  const { studentId, tierId } = req.body ?? {};
  if (!studentId || !tierId) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const tier = SUBSCRIPTION_TIERS[tierId as TierId];
  if (!tier) {
    res.status(400).json({ error: `Unknown tier: ${tierId}` });
    return;
  }

  const [payment] = await db
    .insert(payments)
    .values({
      studentId,
      tierId,
      amountXof: tier.priceXof,
      provider: "cinetpay",
      status: "pending",
    })
    .returning();

  const transactionId = payment.id;
  const returnUrl = `${process.env.APP_URL ?? "http://localhost:8080"}/payment/return?payment_id=${transactionId}`;
  const notifyUrl = `${process.env.APP_URL ?? "http://localhost:8080"}/api/payments/cinetpay/webhook`;

  try {
    const cpResponse = await fetch(
      "https://api-checkout.cinetpay.com/v2/payment",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apikey: process.env.CINETPAY_API_KEY,
          site_id: process.env.CINETPAY_SITE_ID,
          transaction_id: transactionId,
          amount: tier.priceXof,
          currency: "XOF",
          alternative_currency: "",
          description: `Edukaci — ${tier.labelFr}`,
          customer_id: studentId,
          customer_name: "Élève",
          customer_surname: "Edukaci",
          customer_email: "noreply@edukaci.ci",
          customer_phone_number: "",
          customer_address: "Abidjan",
          customer_city: "Abidjan",
          customer_country: "CI",
          customer_state: "CI",
          customer_zip_code: "00225",
          notify_url: notifyUrl,
          return_url: returnUrl,
          channels: "ALL",
          lang: "fr",
        }),
      }
    );

    const cpData = await cpResponse.json() as {
      code: string;
      message: string;
      data?: { payment_token: string; payment_url: string };
    };

    if (cpData.code !== "201" || !cpData.data) {
      req.log.error({ cpData }, "CinetPay initiation failed");
      res.status(502).json({
        error: "Échec de l'initialisation du paiement. Réessaie.",
        detail: cpData.message,
      });
      return;
    }

    await db
      .update(payments)
      .set({ providerTransactionId: cpData.data.payment_token })
      .where(eq(payments.id, transactionId));

    res.json({
      paymentId: transactionId,
      paymentUrl: cpData.data.payment_url,
      providerTransactionId: cpData.data.payment_token,
    });
  } catch (err) {
    req.log.error(err, "CinetPay initiate error");
    res.status(502).json({ error: "Erreur de connexion au service de paiement." });
  }
});

// ─── POST /api/payments/cinetpay/webhook ──────────────────────────────────────
router.post("/cinetpay/webhook", async (req, res) => {
  res.json({ received: true });

  const rawBody = JSON.stringify(req.body);
  const payload = req.body as {
    cpm_trans_id?: string;
    cpm_site_id?: string;
    cpm_amount?: string;
    cpm_currency?: string;
    cpm_result?: string;
    signature?: string;
  };

  const secret = process.env.CINETPAY_WEBHOOK_SECRET;
  if (secret && payload.signature) {
    const expected = crypto
      .createHmac("sha256", secret)
      .update(
        `${payload.cpm_site_id}${payload.cpm_trans_id}${payload.cpm_amount}${payload.cpm_currency}`
      )
      .digest("hex");
    if (expected !== payload.signature) {
      req.log.warn({ payload }, "CinetPay webhook signature mismatch");
      return;
    }
  }

  const transactionId = payload.cpm_trans_id;
  if (!transactionId) { req.log.warn("CinetPay webhook: missing cpm_trans_id"); return; }

  const [payment] = await db
    .select()
    .from(payments)
    .where(eq(payments.id, transactionId));

  if (!payment) { req.log.warn({ transactionId }, "CinetPay webhook: payment not found"); return; }

  await db
    .update(payments)
    .set({ webhookPayload: rawBody })
    .where(eq(payments.id, transactionId));

  if (payload.cpm_result === "00") {
    await db
      .update(payments)
      .set({ status: "completed", completedAt: new Date() })
      .where(eq(payments.id, transactionId));

    await activateSubscription(
      payment.studentId,
      payment.tierId as TierId,
      transactionId
    );

    req.log.info({ transactionId, studentId: payment.studentId }, "CinetPay payment activated");
  } else {
    await db
      .update(payments)
      .set({ status: "failed" })
      .where(eq(payments.id, transactionId));

    req.log.warn({ transactionId, result: payload.cpm_result }, "CinetPay payment failed");
  }
});

// ─── POST /api/payments/wave/initiate ────────────────────────────────────────
router.post("/wave/initiate", async (req, res) => {
  const { studentId, tierId } = req.body ?? {};
  if (!studentId || !tierId) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const tier = SUBSCRIPTION_TIERS[tierId as TierId];
  if (!tier) {
    res.status(400).json({ error: `Unknown tier: ${tierId}` });
    return;
  }

  const [payment] = await db
    .insert(payments)
    .values({
      studentId,
      tierId,
      amountXof: tier.priceXof,
      provider: "wave",
      status: "pending",
    })
    .returning();

  const transactionId = payment.id;
  const successUrl = `${process.env.APP_URL ?? "http://localhost:8080"}/payment/return?payment_id=${transactionId}&status=success`;
  const errorUrl = `${process.env.APP_URL ?? "http://localhost:8080"}/payment/return?payment_id=${transactionId}&status=error`;

  try {
    const waveResponse = await fetch(
      "https://api.wave.com/v1/checkout/sessions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.WAVE_API_KEY}`,
        },
        body: JSON.stringify({
          amount: String(tier.priceXof),
          currency: "XOF",
          error_url: errorUrl,
          success_url: successUrl,
          client_reference: transactionId,
        }),
      }
    );

    const waveData = await waveResponse.json() as {
      id?: string;
      checkout_status?: string;
      wave_launch_url?: string;
      when_expires?: string;
      error?: string;
    };

    if (!waveData.wave_launch_url) {
      req.log.error({ waveData }, "Wave initiation failed");
      res.status(502).json({ error: "Échec de l'initialisation du paiement Wave." });
      return;
    }

    await db
      .update(payments)
      .set({ providerTransactionId: waveData.id ?? null })
      .where(eq(payments.id, transactionId));

    res.json({
      paymentId: transactionId,
      paymentUrl: waveData.wave_launch_url,
      providerTransactionId: waveData.id ?? transactionId,
    });
  } catch (err) {
    req.log.error(err, "Wave initiate error");
    res.status(502).json({ error: "Erreur de connexion à Wave." });
  }
});

// ─── POST /api/payments/wave/webhook ─────────────────────────────────────────
router.post("/wave/webhook", async (req, res) => {
  res.json({ received: true });

  const secret = process.env.WAVE_WEBHOOK_SECRET;
  if (secret) {
    const sig = req.headers["wave-signature"] as string | undefined;
    if (!sig) { req.log.warn("Wave webhook: missing signature header"); return; }

    const hmac = crypto
      .createHmac("sha256", secret)
      .update(JSON.stringify(req.body))
      .digest("hex");

    if (hmac !== sig) {
      req.log.warn("Wave webhook: signature mismatch");
      return;
    }
  }

  const payload = req.body as {
    type?: string;
    data?: {
      client_reference?: string;
      checkout_status?: string;
    };
  };

  if (payload.type !== "checkout.session.completed") return;

  const transactionId = payload.data?.client_reference;
  if (!transactionId) { req.log.warn("Wave webhook: missing client_reference"); return; }

  const [payment] = await db
    .select()
    .from(payments)
    .where(eq(payments.id, transactionId));

  if (!payment) { req.log.warn({ transactionId }, "Wave webhook: payment not found"); return; }

  await db
    .update(payments)
    .set({ webhookPayload: JSON.stringify(req.body) })
    .where(eq(payments.id, transactionId));

  if (payload.data?.checkout_status === "complete") {
    await db
      .update(payments)
      .set({ status: "completed", completedAt: new Date() })
      .where(eq(payments.id, transactionId));

    await activateSubscription(
      payment.studentId,
      payment.tierId as TierId,
      transactionId
    );

    req.log.info({ transactionId, studentId: payment.studentId }, "Wave payment activated");
  } else {
    await db
      .update(payments)
      .set({ status: "failed" })
      .where(eq(payments.id, transactionId));
  }
});

export default router;
