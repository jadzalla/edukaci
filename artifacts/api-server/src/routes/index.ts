import { Router } from "express";
import healthRouter from "./health";
import curriculumRouter from "./curriculum";
import teachersRouter from "./teachers";

const router = Router();

router.use(healthRouter);
router.use("/curriculum", curriculumRouter);
router.use("/teachers", teachersRouter);

export default router;
