import { Router } from "express";
import healthRouter from "./health";
import curriculumRouter from "./curriculum";
import teachersRouter from "./teachers";
import teachersWorkspaceRouter from "./teachersWorkspace";
import tutorRouter from "./tutor";
import tpRouter from "./tp";
import simRouter from "./sim";
import assessmentsRouter from "./assessments";
import pilotReportRouter from "./pilotReport";
import paymentsRouter from "./payments";

const router = Router();

router.use(healthRouter);
router.use("/curriculum", curriculumRouter);
router.use("/teachers", teachersRouter);
router.use("/teachers", teachersWorkspaceRouter);
router.use("/tutor", tutorRouter);
router.use("/tp", tpRouter);
router.use("/tp", simRouter);
router.use("/assessments", assessmentsRouter);
router.use("/pilot", pilotReportRouter);
router.use("/payments", paymentsRouter);

export default router;
