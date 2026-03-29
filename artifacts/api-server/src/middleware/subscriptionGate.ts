import type { Request, Response, NextFunction } from "express";
import { db } from "@workspace/db";
import { students, schools, subscriptions } from "@workspace/db/schema";
import { eq, and, sql } from "drizzle-orm";

export async function resolveAccess(studentId: string): Promise<{
  canAccess: boolean;
  isPilotBypass: boolean;
  hasActiveSubscription: boolean;
  tierId: string | null;
  subjectsAllowed: string[];
  expiresAt: Date | null;
}> {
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
      next();
    });
}
