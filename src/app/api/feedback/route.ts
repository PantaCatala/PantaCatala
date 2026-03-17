import { NextRequest } from "next/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

const GITHUB_API = "https://api.github.com";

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

  const { GITHUB_PAT, GITHUB_REPO } = process.env;

  if (!GITHUB_PAT || !GITHUB_REPO) {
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
  const titlePreview = cleanDescription.slice(0, 80);
  const title = `[Feedback: ${category}] ${titlePreview}${cleanDescription.length > 80 ? "..." : ""}`;

  const categoryLabels: Record<string, string> = {
    bug: "Error/Bug",
    feature: "Funcionalitat nova",
    improvement: "Millora",
    other: "Altres",
  };

  const bodyParts = [
    `**Categoria:** ${categoryLabels[category]}`,
    "",
    "**Descripció:**",
    cleanDescription,
  ];

  // Create GitHub Issue
  const issueRes = await fetch(
    `${GITHUB_API}/repos/${GITHUB_REPO}/issues`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GITHUB_PAT}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({
        title,
        body: bodyParts.join("\n"),
        labels: [`feedback:${category}`],
      }),
    }
  );

  if (!issueRes.ok) {
    const err = await issueRes.text();
    console.error("GitHub API error:", issueRes.status, err);
    return Response.json(
      { error: "No s'ha pogut crear la incidència" },
      { status: 502 }
    );
  }

  const issue = await issueRes.json();

  return Response.json({
    success: true,
    issueNumber: issue.number,
  });
}
