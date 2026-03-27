import { writeFileSync, mkdirSync } from "fs";

const API_KEY = process.env.ELEVENLABS_API_KEY;
if (!API_KEY) throw new Error("ELEVENLABS_API_KEY not set");

const SEED = parseInt(process.argv[2] || "42");
const OUTPUT_DIR = "internal/marketing/promo-assets";

async function main() {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  mkdirSync("promo-video/public/music", { recursive: true });

  console.log(`Generating music with seed ${SEED}...`);

  const compositionPlan = {
    positive_global_styles: [
      "cinematic orchestral", "emotional piano", "sweeping strings",
      "documentary score", "contemplative", "warm", "intimate",
    ],
    negative_global_styles: [
      "electronic", "drums", "percussion", "vocals",
      "aggressive", "upbeat pop", "lo-fi", "distorted",
    ],
    sections: [
      {
        section_name: "Opening - Sparse Piano",
        positive_local_styles: ["solo piano", "sparse", "reflective", "gentle arpeggios", "building anticipation"],
        negative_local_styles: ["full orchestra", "loud dynamics", "fast tempo"],
        duration_ms: 12000,
        lines: [],
      },
      {
        section_name: "Development - Strings Enter",
        positive_local_styles: ["legato strings", "cello melody", "piano accompaniment", "crescendo", "emotional warmth"],
        negative_local_styles: ["staccato", "brass", "woodwinds", "percussion"],
        duration_ms: 18000,
        lines: [],
      },
      {
        section_name: "Climax - Full Ensemble",
        positive_local_styles: ["full string section", "piano fortissimo", "soaring melody", "dramatic crescendo", "triumphant"],
        negative_local_styles: ["sparse", "quiet", "fadeout", "minimalist"],
        duration_ms: 10000,
        lines: [],
      },
      {
        section_name: "Resolution",
        positive_local_styles: ["gentle decrescendo", "solo piano return", "soft strings sustain", "peaceful ending"],
        negative_local_styles: ["abrupt ending", "loud", "new themes"],
        duration_ms: 5000,
        lines: [],
      },
    ],
  };

  const response = await fetch("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192", {
    method: "POST",
    headers: {
      "xi-api-key": API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      composition_plan: compositionPlan,
      model_id: "music_v1",
      seed: SEED,
      respect_sections_durations: true,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`ElevenLabs API error (${response.status}): ${error}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  const filename = `background_v${SEED}.mp3`;

  writeFileSync(`${OUTPUT_DIR}/${filename}`, buffer);
  writeFileSync(`promo-video/public/music/background.mp3`, buffer);

  console.log(`Generated: ${OUTPUT_DIR}/${filename} (${(buffer.length / 1024).toFixed(0)} KB)`);
  console.log(`Copied to: promo-video/public/music/background.mp3`);
}

main().catch(console.error);
