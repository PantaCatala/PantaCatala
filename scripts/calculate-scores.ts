/**
 * Recalculate all Menjometre scores
 * Usage: npx tsx scripts/calculate-scores.ts
 */

import { createClient } from "@supabase/supabase-js";
import { calculateAllScores } from "../src/lib/scoring";
import { config } from "dotenv";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function main() {
  try {
    await calculateAllScores(supabase);
    console.log("\nDone!");
  } catch (err) {
    console.error("Score calculation failed:", err);
    process.exit(1);
  }
}

main();
