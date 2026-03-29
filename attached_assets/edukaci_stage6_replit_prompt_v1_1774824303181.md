# Edukaci — Stage 6 Replit Agent Prompt
## Version: v1.0 | March 2026
## Stage: Payment + Subscription

---

## CONTEXT FOR THE AGENT

Stages 1–5 are complete and committed. The full feature set is built.
Stage 6 adds the monetization layer: payment processing, subscription
management, and access enforcement with a pilot bypass.

This is the final build stage before pilot launch.

---

## ARCHITECTURE DECISION: TWO PAYMENT INTEGRATIONS

**CinetPay** — aggregates Orange Money CI + MTN MoMo CI + Visa/Mastercard
in a single REST API. One webhook endpoint handles all three rails.
API keys: `CINETPAY_API_KEY` and `CINETPAY_SITE_ID` (already in .env.example).

**Wave CI** — separate integration. Not aggregated by CinetPay.
Wave has ~1% transaction fees vs CinetPay's ~2.5–3%. Critical for the
Yopougon/Abobo tier where price sensitivity is highest.
New env var required: `WAVE_API_KEY`.

Both integrations use the same internal subscription state machine.
The webhook handler is the only difference between them.

---

## SUBSCRIPTION ENFORCEMENT: OPTION C

Hard gate with pilot bypass via school enrollment.

Rule evaluated on every protected API call:
```
if student.school.isPilotSchool → ALLOW (bypass)
else if student has active subscription covering today → ALLOW
else → 402 Payment Required
```

Protected routes: `POST /api/tutor/start`, `POST /api/tp/start`,
`POST /api/assessments/:id/respond` (student-side only).

NOT protected: all curriculum endpoints, teacher workspace,
pilot report, assessment generation.

The bypass is transparent — the DB records whether each allowed
request came via pilot bypass or active subscription.

---

## EXECUTION ORDER

1. Schema migration (Part 1)
2. Add env vars to .env.example (Part 2)
3. OpenAPI additions + codegen (Part 3)
4. Subscription enforcement middleware (Part 4)
5. Apply middleware to protected routes (Part 5)
6. CinetPay payment routes (Part 6)
7. Wave CI payment routes (Part 7)
8. SubscriptionStatus React component (Part 8)
9. PaymentFlow React component (Part 9)
10. Verification checklist (Part 10)

---

## PART 1 — SCHEMA MIGRATION

### 1A. Add `isPilotSchool` to schools table

In `lib/db/src/schema/schools.ts`, add to `schools`:
```typescript
isPilotSchool: boolean("is_pilot_school").notNull().default(false),
```

### 1B. Create `lib/db/src/schema/payments.ts`

```typescript
import {
  pgTable, uuid, text, integer, timestamp, boolean,
} from "drizzle-orm/pg-core";
import { students } from "./users";

// Subscription tiers — sourced from the blueprint pricing architecture
// Prices in XOF (West African CFA franc)
export const SUBSCRIPTION_TIERS = {
  eleve: {
    id: "eleve",
    labelFr: "Élève",
    priceXof: 3500,
    durationDays: 30,
    subjectsAllowed: ["MATHS"],
    maxStudents: 1,
  },
  eleve_plus: {
    id: "eleve_plus",
    labelFr: "Élève+",
    priceXof: 6000,
    durationDays: 30,
    subjectsAllowed: ["MATHS", "PC", "SVT"],
    maxStudents: 1,
  },
  famille: {
    id: "famille",
    labelFr: "Famille",
    priceXof: 10000,
    durationDays: 30,
    subjectsAllowed: ["MATHS", "PC", "SVT"],
    maxStudents: 3,
  },
  bac_prep: {
    id: "bac_prep",
    labelFr: "BAC Prep",
    priceXof: 8000,
    durationDays: 270, // Oct–Jun academic season
    subjectsAllowed: ["MATHS", "PC", "SVT"],
    maxStudents: 1,
  },
} as const;

export type TierId = keyof typeof SUBSCRIPTION_TIERS;

// A payment attempt — created when a student initiates checkout
export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  studentId: uuid("student_id").references(() => students.id).notNull(),
  tierId: text("tier_id").notNull(), // eleve | eleve_plus | famille | bac_prep
  amountXof: integer("amount_xof").notNull(),
  provider: text("provider").notNull(), // "cinetpay" | "wave"
  // Provider's reference for this payment attempt
  providerTransactionId: text("provider_transaction_id").unique(),
  status: text("status").notNull().default("pending"),
  // "pending" | "completed" | "failed" | "cancelled"
  // Raw webhook payload for audit
  webhookPayload: text("webhook_payload"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});

// Active subscriptions — one per student (or family group)
export const subscriptions = pgTable("subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  studentId: uuid("student_id").references(() => students.id).notNull(),
  tierId: text("tier_id").notNull(),
  paymentId: uuid("payment_id").references(() => payments.id),
  // null paymentId = admin-provisioned (NGO programs, school licenses)
  status: text("status").notNull().default("active"),
  // "active" | "expired" | "cancelled"
  subjectsAllowed: text("subjects_allowed").array().notNull(),
  startsAt: timestamp("starts_at").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
```

### 1C. Update barrel and seed pilot flag

Update `lib/db/src/schema/index.ts`:
```typescript
export * from "./payments";
```

Create `scripts/src/migrate-stage6.ts`:
```typescript
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { schools } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema: { schools } });

async function migrate() {
  // Mark all seeded schools as pilot schools
  // In production, only schools that sign the pilot agreement are marked
  const result = await db
    .update(schools)
    .set({ isPilotSchool: true })
    .returning({ id: schools.id, name: schools.name });

  console.log(`✓ Marked ${result.length} schools as pilot schools:`);
  result.forEach((s) => console.log(`  - ${s.name}`));
  await pool.end();
  console.log("✅ Stage 6 migration complete.");
}

migrate().catch((err) => { console.error(err); process.exit(1); });
```

Add to `scripts/package.json`:
```json
"migrate-stage6": "tsx ./src/migrate-stage6.ts"
```

Run in sequence:
```
pnpm --filter @workspace/db run push
pnpm --filter @workspace/scripts run migrate-stage6
```

---

## PART 2 — ENVIRONMENT VARIABLES

Add to `.env.example`:
```
WAVE_API_KEY=
WAVE_WEBHOOK_SECRET=
CINETPAY_WEBHOOK_SECRET=
```

`CINETPAY_API_KEY` and `CINETPAY_SITE_ID` are already documented from Stage 1.
`APP_URL` is already documented — used to construct webhook return URLs.

---

## PART 3 — OPENAPI ADDITIONS

APPEND to `lib/api-spec/openapi.yaml`. Do not replace the file.

### New tag:
```yaml
  - name: payments
```

### New paths:

```yaml
  /payments/tiers:
    get:
      operationId: listSubscriptionTiers
      tags: [payments]
      description: Returns all available subscription tiers with pricing.
      responses:
        "200":
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/SubscriptionTier"

  /payments/cinetpay/initiate:
    post:
      operationId: initiateCinetpayPayment
      tags: [payments]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/InitiatePaymentRequest"
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/PaymentInitiateResponse"
        "400":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /payments/cinetpay/webhook:
    post:
      operationId: cinetpayWebhook
      tags: [payments]
      description: >
        Webhook receiver for CinetPay payment notifications.
        Verifies HMAC signature, updates payment status, activates subscription.
        Returns 200 immediately — processing is synchronous.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
      responses:
        "200":
          content:
            application/json:
              schema:
                type: object
                properties:
                  received:
                    type: boolean

  /payments/wave/initiate:
    post:
      operationId: initiateWavePayment
      tags: [payments]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/InitiatePaymentRequest"
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/PaymentInitiateResponse"

  /payments/wave/webhook:
    post:
      operationId: waveWebhook
      tags: [payments]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
      responses:
        "200":
          content:
            application/json:
              schema:
                type: object
                properties:
                  received:
                    type: boolean

  /payments/status/{studentId}:
    get:
      operationId: getSubscriptionStatus
      tags: [payments]
      parameters:
        - name: studentId
          in: path
          required: true
          schema:
            type: string
            format: uuid
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/SubscriptionStatus"
```

### New schemas:

```yaml
    SubscriptionTier:
      type: object
      properties:
        id:
          type: string
        labelFr:
          type: string
        priceXof:
          type: integer
        durationDays:
          type: integer
        subjectsAllowed:
          type: array
          items:
            type: string
        maxStudents:
          type: integer
      required: [id, labelFr, priceXof, durationDays, subjectsAllowed, maxStudents]

    InitiatePaymentRequest:
      type: object
      properties:
        studentId:
          type: string
          format: uuid
        tierId:
          type: string
      required: [studentId, tierId]

    PaymentInitiateResponse:
      type: object
      properties:
        paymentId:
          type: string
          format: uuid
        paymentUrl:
          type: string
          description: >
            URL to redirect the student to complete payment.
            For CinetPay: hosted payment page.
            For Wave: Wave deep link / redirect URL.
        providerTransactionId:
          type: string
      required: [paymentId, paymentUrl, providerTransactionId]

    SubscriptionStatus:
      type: object
      properties:
        studentId:
          type: string
          format: uuid
        isPilotBypass:
          type: boolean
          description: True if access is granted via pilot school enrollment
        hasActiveSubscription:
          type: boolean
        tierId:
          type: string
          nullable: true
        subjectsAllowed:
          type: array
          items:
            type: string
        expiresAt:
          type: string
          format: date-time
          nullable: true
        canAccess:
          type: boolean
          description: isPilotBypass OR hasActiveSubscription
      required: [studentId, isPilotBypass, hasActiveSubscription,
                 subjectsAllowed, canAccess]
```

Run codegen:
```
pnpm --filter @workspace/api-spec run codegen
```

---

## PART 4 — SUBSCRIPTION ENFORCEMENT MIDDLEWARE

Create `artifacts/api-server/src/middleware/subscriptionGate.ts`:

```typescript
import type { Request, Response, NextFunction } from "express";
import { db } from "@workspace/db";
import {
  students, schools, subscriptions,
} from "@workspace/db/schema";
import { eq, and, sql } from "drizzle-orm";

// Resolves whether a studentId has access right now.
// Returns the access decision with the reason — used for both
// the middleware gate and the GET /payments/status/:studentId endpoint.
export async function resolveAccess(studentId: string): Promise<{
  canAccess: boolean;
  isPilotBypass: boolean;
  hasActiveSubscription: boolean;
  tierId: string | null;
  subjectsAllowed: string[];
  expiresAt: Date | null;
}> {
  // Load student + school in one query
  const [row] = await db
    .select({
      studentId: students.id,
      isPilotSchool: schools.isPilotSchool,
    })
    .from(students)
    .innerJoin(schools, eq(students.schoolId, schools.id))
    .where(eq(students.id, studentId));

  if (!row) {
    return {
      canAccess: false,
      isPilotBypass: false,
      hasActiveSubscription: false,
      tierId: null,
      subjectsAllowed: [],
      expiresAt: null,
    };
  }

  // Pilot bypass: school is marked as pilot school
  if (row.isPilotSchool) {
    return {
      canAccess: true,
      isPilotBypass: true,
      hasActiveSubscription: false,
      tierId: null,
      subjectsAllowed: ["MATHS", "PC", "SVT"],
      expiresAt: null,
    };
  }

  // Check for active subscription
  const [sub] = await db
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.studentId, studentId),
        eq(subscriptions.status, "active"),
        sql`${subscriptions.expiresAt} > NOW()`
      )
    )
    .orderBy(sql`${subscriptions.expiresAt} DESC`)
    .limit(1);

  if (sub) {
    return {
      canAccess: true,
      isPilotBypass: false,
      hasActiveSubscription: true,
      tierId: sub.tierId,
      subjectsAllowed: sub.subjectsAllowed,
      expiresAt: sub.expiresAt,
    };
  }

  return {
    canAccess: false,
    isPilotBypass: false,
    hasActiveSubscription: false,
    tierId: null,
    subjectsAllowed: [],
    expiresAt: null,
  };
}

// Express middleware — reads studentId from request body.
// Returns 402 if access is denied.
export function requireSubscription(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const studentId = req.body?.studentId as string | undefined;

  if (!studentId) {
    res.status(400).json({ error: "studentId required" });
    return;
  }

  resolveAccess(studentId)
    .then((access) => {
      if (access.canAccess) {
        // Attach access context to request for downstream handlers
        (req as Request & { accessContext: typeof access }).accessContext = access;
        next();
      } else {
        res.status(402).json({
          error: "Abonnement requis",
          message:
            "Ton accès a expiré ou n'est pas encore activé. " +
            "Souscris un abonnement pour continuer.",
          paymentRequired: true,
        });
      }
    })
    .catch((err) => {
      req.log.error(err, "Subscription gate error");
      // Fail open on DB error — never block a student due to infrastructure issue
      next();
    });
}
```

---

## PART 5 — APPLY MIDDLEWARE TO PROTECTED ROUTES

In `artifacts/api-server/src/routes/tutor.ts`, import and apply:

```typescript
import { requireSubscription } from "../middleware/subscriptionGate";

// Replace:
router.post("/start", async (req, res) => {
// With:
router.post("/start", requireSubscription, async (req, res) => {
```

In `artifacts/api-server/src/routes/tp.ts`:
```typescript
import { requireSubscription } from "../middleware/subscriptionGate";

router.post("/start", requireSubscription, async (req, res) => {
```

In `artifacts/api-server/src/routes/assessments.ts`:
```typescript
import { requireSubscription } from "../middleware/subscriptionGate";

// Apply only to the student respond endpoint, not the teacher-facing generate/create
router.post("/:id/respond", requireSubscription, async (req, res) => {
```

Note on fail-open: the middleware catches DB errors and calls `next()` rather
than returning 402. A student must never be blocked due to an infrastructure
failure. The consequence is a rare free session during a DB outage — acceptable.

---

## PART 6 — CINETPAY PAYMENT ROUTES

Create `artifacts/api-server/src/routes/payments.ts`:

```typescript
import { Router, type IRouter } from "express";
import crypto from "crypto";
import { db } from "@workspace/db";
import { payments, subscriptions } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import {
  SUBSCRIPTION_TIERS,
  type TierId,
} from "@workspace/db/schema";
import { resolveAccess } from "../middleware/subscriptionGate";
import {
  InitiatePaymentRequest,
} from "@workspace/api-zod";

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

  // Expire any existing active subscription for this student first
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
// Creates a pending payment record and calls CinetPay to get a payment URL.
// CinetPay documentation: https://docs.cinetpay.com

router.post("/cinetpay/initiate", async (req, res) => {
  const body = InitiatePaymentRequest.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid request body" }); return; }

  const { studentId, tierId } = body.data;
  const tier = SUBSCRIPTION_TIERS[tierId as TierId];
  if (!tier) { res.status(400).json({ error: `Unknown tier: ${tierId}` }); return; }

  // Create pending payment record first — used as transaction reference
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
  const returnUrl = `${process.env.APP_URL}/payment/return?payment_id=${transactionId}`;
  const notifyUrl = `${process.env.APP_URL}/api/payments/cinetpay/webhook`;

  try {
    // CinetPay REST API — initiate a payment
    // Docs: https://docs.cinetpay.com/api/1.0-fr/paiement/initialisation-du-paiement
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
      data?: {
        payment_token: string;
        payment_url: string;
      };
    };

    if (cpData.code !== "201" || !cpData.data) {
      req.log.error({ cpData }, "CinetPay initiation failed");
      res.status(502).json({
        error: "Échec de l'initialisation du paiement. Réessaie.",
        detail: cpData.message,
      });
      return;
    }

    // Persist the CinetPay transaction token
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
// CinetPay sends this when a payment is completed or failed.
// CinetPay uses HMAC-SHA256 signature on the payload.
// Docs: https://docs.cinetpay.com/api/1.0-fr/paiement/notification-ipn

router.post("/cinetpay/webhook", async (req, res) => {
  // Always acknowledge immediately — CinetPay retries on non-200
  res.json({ received: true });

  const rawBody = JSON.stringify(req.body);
  const payload = req.body as {
    cpm_trans_id?: string;
    cpm_site_id?: string;
    cpm_amount?: string;
    cpm_currency?: string;
    payment_method?: string;
    cel_phone_num?: string;
    cpm_result?: string; // "00" = success
    cpm_error_message?: string;
    signature?: string;
  };

  // Verify signature if webhook secret is configured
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

  // Persist raw webhook for audit regardless of outcome
  await db
    .update(payments)
    .set({ webhookPayload: rawBody })
    .where(eq(payments.id, transactionId));

  if (payload.cpm_result === "00") {
    // Payment successful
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
// Wave CI checkout API
// Docs: https://docs.wave.com/business/checkout

router.post("/wave/initiate", async (req, res) => {
  const body = InitiatePaymentRequest.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid request body" }); return; }

  const { studentId, tierId } = body.data;
  const tier = SUBSCRIPTION_TIERS[tierId as TierId];
  if (!tier) { res.status(400).json({ error: `Unknown tier: ${tierId}` }); return; }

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
  const successUrl = `${process.env.APP_URL}/payment/return?payment_id=${transactionId}&status=success`;
  const errorUrl = `${process.env.APP_URL}/payment/return?payment_id=${transactionId}&status=error`;

  try {
    // Wave Business Checkout API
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
// Wave sends a webhook on checkout completion.
// Wave uses HMAC-SHA256 with the secret from the Wave dashboard.
// Docs: https://docs.wave.com/business/webhooks

router.post("/wave/webhook", async (req, res) => {
  res.json({ received: true });

  // Verify Wave webhook signature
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
    type?: string; // "checkout.session.completed"
    data?: {
      client_reference?: string; // our transactionId
      checkout_status?: string; // "complete"
      amount?: string;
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
```

### Mount in `artifacts/api-server/src/routes/index.ts`:

```typescript
import paymentsRouter from "./payments";
router.use("/payments", paymentsRouter);
```

---

## PART 7 — REACT COMPONENTS

### Create `[frontend]/src/components/Subscription/SubscriptionStatus.tsx`

```tsx
interface SubscriptionStatus {
  studentId: string;
  isPilotBypass: boolean;
  hasActiveSubscription: boolean;
  tierId?: string | null;
  subjectsAllowed: string[];
  expiresAt?: string | null;
  canAccess: boolean;
}

const TIER_LABELS: Record<string, string> = {
  eleve: "Élève",
  eleve_plus: "Élève+",
  famille: "Famille",
  bac_prep: "BAC Prep",
};

interface Props {
  status: SubscriptionStatus;
  onSubscribe?: () => void;
}

export function SubscriptionStatus({ status, onSubscribe }: Props) {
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
          day: "2-digit", month: "long",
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
```

### Create `[frontend]/src/components/Subscription/PaymentFlow.tsx`

```tsx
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

      // Redirect to payment page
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

      {/* Tier selection */}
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

      {/* Provider selection */}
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
```

### Create `[frontend]/src/components/Subscription/index.ts`

```typescript
export { SubscriptionStatus } from "./SubscriptionStatus";
export { PaymentFlow } from "./PaymentFlow";
```

---

## PART 8 — VERIFICATION CHECKLIST

**Schema:**
- [ ] `schools` table has `is_pilot_school` boolean column
- [ ] `payments` table exists with `provider`, `status`, `webhook_payload`
- [ ] `subscriptions` table exists with `subjects_allowed` array, `expires_at`
- [ ] `pnpm --filter @workspace/db run push` completes without error
- [ ] All 3 seeded schools have `is_pilot_school = true` after migration

**Pilot bypass — the most important test:**
```bash
# With a seeded studentId from a pilot school
curl -X POST http://localhost:5000/api/tutor/start \
  -H "Content-Type: application/json" \
  -d '{"studentId":"<seeded-uuid>","leconId":"CI-MATHS-3E-C01-L05"}'
# Expected: 200 (NOT 402) — pilot bypass active
```

**Subscription gate — enforce for non-pilot student:**
```bash
# Insert a test student with a non-pilot school (update any school's isPilotSchool to false temporarily)
# Then attempt a tutor session:
curl -X POST http://localhost:5000/api/tutor/start \
  -H "Content-Type: application/json" \
  -d '{"studentId":"<non-pilot-uuid>","leconId":"CI-MATHS-3E-C01-L05"}'
# Expected: 402 with paymentRequired: true
```

**Subscription activation (simulate webhook):**
```bash
# Get a real studentId and flip their school to non-pilot first, then:
# 1. Initiate CinetPay payment
curl -X POST http://localhost:5000/api/payments/cinetpay/initiate \
  -H "Content-Type: application/json" \
  -d '{"studentId":"<uuid>","tierId":"eleve_plus"}'
# Expected: { paymentId, paymentUrl, providerTransactionId }
# Note the paymentId

# 2. Simulate successful webhook (without real signature validation in dev)
curl -X POST http://localhost:5000/api/payments/cinetpay/webhook \
  -H "Content-Type: application/json" \
  -d '{"cpm_trans_id":"<paymentId>","cpm_result":"00","cpm_amount":"6000","cpm_currency":"XOF","cpm_site_id":"test"}'
# Expected: {"received":true}

# 3. Verify subscription activated
curl http://localhost:5000/api/payments/status/<studentId>
# Expected: canAccess: true, hasActiveSubscription: true, tierId: "eleve_plus"

# 4. Verify tutor access now works
curl -X POST http://localhost:5000/api/tutor/start \
  -H "Content-Type: application/json" \
  -d '{"studentId":"<uuid>","leconId":"CI-MATHS-3E-C01-L05"}'
# Expected: 200
```

**Tiers endpoint:**
```bash
curl http://localhost:5000/api/payments/tiers
# Expected: 4 tiers with correct XOF prices (3500, 6000, 10000, 8000)
```

**Wave initiation (requires WAVE_API_KEY — skip if not configured):**
```bash
curl -X POST http://localhost:5000/api/payments/wave/initiate \
  -H "Content-Type: application/json" \
  -d '{"studentId":"<uuid>","tierId":"eleve"}'
# Expected: 200 with wave_launch_url, OR 502 if WAVE_API_KEY not set
```

**Frontend:**
- [ ] `SubscriptionStatus` renders pilot bypass badge (green, "Accès pilote")
- [ ] `SubscriptionStatus` renders active subscription with expiry date
- [ ] `SubscriptionStatus` renders expired state with "S'abonner" link
- [ ] `PaymentFlow` lists 4 tiers with correct XOF prices
- [ ] `PaymentFlow` shows both CinetPay and Wave provider options
- [ ] Selecting a tier enables the payment button
- [ ] Clicking pay with CinetPay calls `/api/payments/cinetpay/initiate`
- [ ] Clicking pay with Wave calls `/api/payments/wave/initiate`

**Fail-open verification (critical):**
- Temporarily cause a DB error (e.g. set DATABASE_URL to an invalid value)
- Attempt `POST /api/tutor/start` with a valid studentId
- Expected: 200 (fail-open, not 402 or 500)
- Restore DATABASE_URL and restart

**Final typecheck:**
```
pnpm --filter @workspace/api-server tsc --noEmit
pnpm --filter @workspace/web-app tsc --noEmit
```

**Commit when all checks pass:**
```
feat: Stage 6 — CinetPay + Wave CI payments, subscription enforcement with pilot bypass, SubscriptionStatus + PaymentFlow components
```

---

## DESIGN DECISIONS ENCODED IN THIS PROMPT

**Fail-open on DB error is mandatory.** A student mid-session who gets a 402
because the subscription check throws a database timeout is a product failure.
The error is caught and logged but `next()` is called. The consequence — a
student occasionally gets a free session during an infrastructure incident —
is acceptable. The alternative is not.

**Webhook payload stored verbatim for audit.** Both CinetPay and Wave webhooks
store the raw payload in `payments.webhookPayload`. This is the audit trail
for any payment dispute, refund request, or regulatory inquiry. Never discard
webhook data.

**Subscriptions expire existing active sub on renewal.** When a new payment
activates, the current active subscription is set to `expired` and a new one
is created. This prevents stacking. It also means if a student has Élève and
upgrades to Élève+, the old sub is correctly retired.

**Wave CI is a separate integration, not aggregated through CinetPay.**
CinetPay does not aggregate Wave. The two integrations share the same internal
`payments`/`subscriptions` state machine but use different API endpoints and
webhook handlers. The `provider` field on the payment record distinguishes them.

**Pilot bypass is checked first, subscription second.** The DB query for
pilot bypass is a single join (students → schools) that is fast and cacheable.
It short-circuits the subscription check entirely for pilot students. This
keeps the gate lightweight — no subscription table scan on every protected
API call for the first 6 months when all users are on pilot bypass anyway.

**No auth layer in Stage 6.** Consistent with all previous stages — auth
is deferred past the pilot. The payment endpoints accept `studentId` directly.
In Phase 2 consumer launch, a proper auth layer (Clerk or similar) wraps
all endpoints and `studentId` is derived from the authenticated session.
The subscription enforcement middleware is auth-layer-ready — it reads
`studentId` from the request body, which the auth layer will populate.

---

*Edukaci Stage 6 Replit Agent Prompt v1.0*
*March 2026 — final build stage, extends Stage 1/2/3/4/5 pnpm monorepo*
*Railway EU (Belgium / GCP eu-west) — ARTCI Loi n°2013-450 compliant*
