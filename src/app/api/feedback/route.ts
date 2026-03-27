import { NextRequest } from "next/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

const GITLAB_API = "https://gitlab.com/api/v4";

function sanitize(input: string): string {
  return input
    .replace(/<[^>]*>/g, "")
    .trim()
    .slice(0, 5000);
}

function isValidCategory(
  cat: string
): cat is "bug" | "feature" | "improvement" | "other" {
  return ["bug", "feature", "improvement", "other"].includes(cat);
}

export async function POST(request: NextRequest) {
  const limited = rateLimit(request, "feedback", RATE_LIMITS.sensitive);
  if (limited) return limited;

  const { GITLAB_PAT, GITLAB_PROJECT_ID } = process.env;

  if (!GITLAB_PAT || !GITLAB_PROJECT_ID) {
    return Response.json(
      { error: "Server configuration incomplete" },
      { status: 500 }
    );
  }

  let body: {
    category?: string;
    description?: string;
  };

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { category, description } = body;

  if (!category || !description) {
    return Response.json(
      { error: "Falten camps obligatoris (categoria, descripció)" },
      { status: 400 }
    );
  }

  if (!isValidCategory(category)) {
    return Response.json({ error: "Categoria no vàlida" }, { status: 400 });
  }

  if (description.trim().length < 20) {
    return Response.json(
      { error: "La descripció ha de tenir almenys 20 caràcters" },
      { status: 400 }
    );
  }

  // Sanitize inputs
  const cleanDescription = sanitize(description);
  const titlePreview = cleanDescription.replace(/[[\]`*_#]/g, "").slice(0, 80);
  const title = `[Feedback: ${category}] ${titlePreview}${cleanDescription.length > 80 ? "..." : ""}`;

  const categoryLabels: Record<string, string> = {
    bug: "Error/Bug",
    feature: "Funcionalitat nova",
    improvement: "Millora",
    other: "Altres",
  };

  const descriptionParts = [
    `**Categoria:** ${categoryLabels[category]}`,
    "",
    "**Descripció:**",
    "```",
    cleanDescription.replace(/`/g, "'"),
    "```",
  ];

  // Create GitLab Issue
  const issueRes = await fetch(
    `${GITLAB_API}/projects/${GITLAB_PROJECT_ID}/issues`,
    {
      method: "POST",
      headers: {
        "PRIVATE-TOKEN": GITLAB_PAT,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title,
        description: descriptionParts.join("\n"),
        labels: `feedback::${category}`,
      }),
    }
  );

  if (!issueRes.ok) {
    const err = await issueRes.text();
    console.error("GitLab API error:", issueRes.status, err);
    return Response.json(
      { error: "No s'ha pogut crear la incidència" },
      { status: 502 }
    );
  }

  const issue = await issueRes.json();

  return Response.json({
    success: true,
    issueNumber: issue.iid,
  });
}
