import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { teachers, schools, teacherStudents, lecons, competences } from "@workspace/db/schema";
import { eq, count, inArray } from "drizzle-orm";
import { GetTeacherDashboardResponse } from "@workspace/api-zod";

const router: IRouter = Router();

// GET /api/teachers/:id/dashboard-data
router.get("/:id/dashboard-data", async (req, res) => {
  const { id } = req.params;

  const [teacher] = await db
    .select({
      id: teachers.id,
      fullName: teachers.fullName,
      schoolId: teachers.schoolId,
      subjectAssignments: teachers.subjectAssignments,
      classAssignments: teachers.classAssignments,
      lastPreparedLeconId: teachers.lastPreparedLeconId,
      schoolName: schools.name,
    })
    .from(teachers)
    .leftJoin(schools, eq(teachers.schoolId, schools.id))
    .where(eq(teachers.id, id));

  if (!teacher) {
    res.status(404).json({ error: `Teacher not found: ${id}` });
    return;
  }

  const [studentCountRow] = await db
    .select({ count: count() })
    .from(teacherStudents)
    .where(eq(teacherStudents.teacherId, id));

  // Return ALL leçons for the teacher's assigned subjects, joined with competences
  // to include competenceLibelle. No limit — the 3-tap flow needs the full list.
  let quickPickLecons: Array<{
    id: string;
    leconTitre: string;
    competenceId: string;
    competenceLibelle: string;
    subject: string;
  }> = [];

  if (teacher.subjectAssignments.length > 0) {
    quickPickLecons = await db
      .select({
        id: lecons.id,
        leconTitre: lecons.leconTitre,
        competenceId: lecons.competenceId,
        competenceLibelle: competences.libelle,
        subject: competences.subject,
      })
      .from(lecons)
      .innerJoin(competences, eq(lecons.competenceId, competences.id))
      .where(
        inArray(
          competences.subject,
          teacher.subjectAssignments as string[]
        )
      );
  }

  const data = GetTeacherDashboardResponse.parse({
    teacherId: teacher.id,
    fullName: teacher.fullName,
    schoolName: teacher.schoolName ?? "",
    subjectAssignments: teacher.subjectAssignments,
    classAssignments: teacher.classAssignments,
    studentCount: Number(studentCountRow?.count ?? 0),
    quickPickOptions: quickPickLecons.map((l) => ({
      leconId: l.id,
      leconTitre: l.leconTitre,
      competenceId: l.competenceId,
      competenceLibelle: l.competenceLibelle,
      subject: l.subject,
      lastUsed: null,
    })),
  });

  res.json(data);
});

export default router;
