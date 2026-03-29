import { Router } from "express";
import healthRouter from "./health";
import curriculumRouter from "./curriculum";
import teachersRouter from "./teachers";
import tutorRouter from "./tutor";
import tpRouter from "./tp";

const router = Router();

router.use(healthRouter);
router.use("/curriculum", curriculumRouter);
router.use("/teachers", teachersRouter);
router.use("/tutor", tutorRouter);
router.use("/tp", tpRouter);

export default router;
