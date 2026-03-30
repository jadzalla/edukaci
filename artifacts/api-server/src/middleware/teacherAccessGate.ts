import type { Request, Response, NextFunction } from "express";
import { db } from "@workspace/db";
import { teachers, schools, schoolLicences } from "@workspace/db/schema";
import { eq, and, or, isNull, sql } from "drizzle-orm";

export async function resolveTeacherAccess(teacherId: string): Promise<{
  canAccess: boolean;
  isPilotBypass: boolean;
  hasActiveLicence: boolean;
  planType: string | null;
  schoolName: string | null;
}> {
  const [row] = await db
    .select({
      teacherId: teachers.id,
      schoolId: schools.id,
      schoolName: schools.name,
      isPilotSchool: schools.isPilotSchool,
    })
    .from(teachers)
    .innerJoin(schools, eq(teachers.schoolId, schools.id))
    .where(eq(teachers.id, teacherId));

  if (!row) {
    return { canAccess: false, isPilotBypass: false, hasActiveLicence: false, planType: null, schoolName: null };
  }

  // Pilot schools always bypass the licence gate
  if (row.isPilotSchool) {
    return { canAccess: true, isPilotBypass: true, hasActiveLicence: false, planType: null, schoolName: row.schoolName };
  }

  // Check for an active school licence
  const [licence] = await db
    .select()
    .from(schoolLicences)
    .where(
      and(
        eq(schoolLicences.schoolId, row.schoolId),
        eq(schoolLicences.status, "active"),
        or(
          isNull(schoolLicences.expiresAt),
          sql`${schoolLicences.expiresAt} > NOW()`
        )
      )
    )
    .limit(1);

  if (licence) {
    return { canAccess: true, isPilotBypass: false, hasActiveLicence: true, planType: licence.planType, schoolName: row.schoolName };
  }

  return { canAccess: false, isPilotBypass: false, hasActiveLicence: false, planType: null, schoolName: row.schoolName };
}

// Middleware — reads :id from route params (teacher ID).
// Applied to any teacher-scoped route that incurs API cost.
export function requireTeacherAccess(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const teacherId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

  if (!teacherId) {
    res.status(400).json({ error: "teacherId manquant" });
    return;
  }

  resolveTeacherAccess(teacherId)
    .then((access) => {
      if (access.canAccess) {
        (req as Request & { teacherAccessContext: typeof access }).teacherAccessContext = access;
        next();
      } else {
        res.status(402).json({
          error: "Licence école requise",
          message:
            "Votre établissement n'a pas de licence Edukaci active. " +
            "Contactez votre direction ou écrivez-nous à contact@edukaci.ci pour souscrire.",
          paymentRequired: true,
          schoolName: access.schoolName,
        });
      }
    })
    .catch((err) => {
      // Fail-open: DB errors must not block teachers
      req.log.error(err, "Teacher access gate error — failing open");
      next();
    });
}
