import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { teachers, schools, teacherStudents, lecons } from "@workspace/db/schema";
import { eq, count } from "drizzle-orm";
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

  // Quick pick: return up to 5 leçons from assigned subjects for now
  const quickPickLecons = teacher.subjectAssignments.length > 0
    ? await db
        .select()
        .from(lecons)
        .limit(5)
    : [];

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
      subject: l.competenceId.split("-")[1], // extract MATHS/PC/SVT from ID
      lastUsed: null,
    })),
  });

  res.json(data);
});

export default router;
