import { db } from "@workspace/db";
import { schools } from "@workspace/db/schema";

async function migrate() {
  const result = await db
    .update(schools)
    .set({ isPilotSchool: true })
    .returning({ id: schools.id, name: schools.name });

  console.log(`✓ Marked ${result.length} schools as pilot schools:`);
  result.forEach((s) => console.log(`  - ${s.name}`));
  console.log("✅ Stage 6 migration complete.");
  process.exit(0);
}

migrate().catch((err) => { console.error(err); process.exit(1); });
