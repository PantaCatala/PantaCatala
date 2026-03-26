import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { scoreHexColor, scoreLabel as scoreLabelFn } from "@/lib/political/score-display";

export const runtime = "edge";

function fetchWithTimeout(url: string, timeoutMs = 3000): Promise<ArrayBuffer> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal })
    .then((res) => res.arrayBuffer())
    .finally(() => clearTimeout(id));
}

function fallback(request: Request) {
  return NextResponse.redirect(new URL("/og-default.png", request.url), 302);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return fallback(request);
    }

    const [frauncesFontData, outfitFontData] = await Promise.all([
      fetchWithTimeout("https://fonts.gstatic.com/s/fraunces/v38/6NUh8FyLNQOQZAnv9bYEvDiIdE9Ea92uemAk_WBq8U_9v0c2Wa0K7iN7hzFUPJH58nib1603gg7S2nfgRYIcUByjDg.ttf"),
      fetchWithTimeout("https://fonts.gstatic.com/s/outfit/v15/QGYyz_MVcBeNP4NjuGObqx1XmO1I4TC1C4E.ttf"),
    ]);

    const supabase = createServerClient();
    const { data: politician } = await supabase
      .from("politicians")
      .select("id, name, party, effective_party, position, peer_group, source, years_in_office, salary_eur, score_total, score_acumulacio, score_efecte_carrec, score_xarxa_control, score_opacitat, score_retribucio, score_components")
      .eq("id", id)
      .single();

    if (!politician) {
      return fallback(request);
    }

    const score = politician.score_total ?? 0;
    const hasScore = score > 0;
    const scoreColor = scoreHexColor(score);

    const displayName = politician.name.length > 50
      ? politician.name.slice(0, 47) + "..."
      : politician.name;

    const positionText = politician.source === "parlament"
      ? "Diputat/da al Parlament de Catalunya"
      : politician.position || politician.peer_group;

    const partyLabel = (politician.effective_party ?? politician.party) && (politician.effective_party ?? politician.party) !== "NA"
      ? (politician.effective_party ?? politician.party)
      : "";

    // Score component bars (2 scored components)
    const isDiputat = politician.source === 'parlament' || politician.source === '3cat' || politician.peer_group === 'Diputat';
    const components: { label: string; value: number | null }[] = [
      { label: "Trajectòria", value: politician.score_acumulacio },
    ];
    if (isDiputat) {
      components.push({ label: "Var.Patrim.", value: politician.score_efecte_carrec });
    }

    return new ImageResponse(
      (
        <div
          style={{
            width: "1200px",
            height: "630px",
            display: "flex",
            flexDirection: "column",
            backgroundColor: "#0C0F14",
            color: "#E8E4DE",
            fontFamily: "Outfit",
            padding: "60px",
            position: "relative",
          }}
        >
          {/* Ambient glow */}
          <div style={{
            position: "absolute",
            top: "0",
            right: "0",
            width: "400px",
            height: "400px",
            background: `radial-gradient(circle, ${scoreColor}15, transparent 70%)`,
            display: "flex",
          }} />

          {/* Glass panel border simulation */}
          <div style={{
            position: "absolute",
            top: "40px",
            left: "40px",
            right: "40px",
            bottom: "40px",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: "24px",
            display: "flex",
          }} />
          <div style={{
            position: "absolute",
            top: "40px",
            left: "40px",
            right: "40px",
            height: "1px",
            borderRadius: "24px 24px 0 0",
            background: "linear-gradient(90deg, transparent 10%, rgba(255,255,255,0.15) 50%, transparent 90%)",
            display: "flex",
          }} />

          {/* Top bar: Menjometre brand + score badge */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "40px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#E8342E", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "24px", fontWeight: 700, color: "white", fontFamily: "Fraunces" }}>M</div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "22px", color: "#E8342E", letterSpacing: "0.15em", fontFamily: "Fraunces", fontWeight: 700, textTransform: "uppercase" as const }}>
                  Menjometre
                </span>
                <span style={{ fontSize: "12px", color: "#8A8580", letterSpacing: "0.2em", textTransform: "uppercase" as const, marginTop: "2px" }}>
                  Carrecs Publics
                </span>
              </div>
            </div>

            {/* Score badge */}
            {hasScore && (
              <div style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                border: `2px solid ${scoreColor}`,
                borderRadius: "16px",
                padding: "16px 28px",
              }}>
                <span style={{ fontSize: "56px", color: scoreColor, fontWeight: "bold", fontFamily: "Fraunces" }}>
                  {score.toFixed(1)}
                </span>
                <span style={{ fontSize: "11px", color: scoreColor, letterSpacing: "0.2em", textTransform: "uppercase" as const }}>
                  {scoreLabelFn(score).toUpperCase()}
                </span>
              </div>
            )}
          </div>

          {/* Politician name */}
          <div style={{ fontSize: "48px", lineHeight: "1.1", marginBottom: "12px", maxWidth: "800px", fontFamily: "Fraunces" }}>
            {displayName}
          </div>

          {/* Party + position subtitle */}
          <div style={{ display: "flex", gap: "16px", fontSize: "18px", color: "#8A8580", marginBottom: "auto" }}>
            {partyLabel && <span>{partyLabel}</span>}
            {partyLabel && <span style={{ color: "#555" }}>|</span>}
            <span>{positionText}</span>
          </div>

          {/* Stats + component bars */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "20px" }}>
            {/* Key stats */}
            <div style={{ display: "flex", gap: "48px" }}>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "32px", fontFamily: "Fraunces", color: "#E8E4DE" }}>
                  {politician.years_in_office != null ? `${politician.years_in_office.toFixed(1)} anys` : "—"}
                </span>
                <span style={{ fontSize: "11px", color: "#8A8580", letterSpacing: "0.2em", textTransform: "uppercase" as const, marginTop: "4px" }}>
                  Temps en carrec
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "32px", fontFamily: "Fraunces", color: "#E8E4DE" }}>
                  {politician.salary_eur ? `${(politician.salary_eur / 1000).toFixed(0)}K EUR` : "—"}
                </span>
                <span style={{ fontSize: "11px", color: "#8A8580", letterSpacing: "0.2em", textTransform: "uppercase" as const, marginTop: "4px" }}>
                  Retribucio
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "32px", fontFamily: "Fraunces", color: "#E8E4DE" }}>
                  {Math.min(politician.score_components ?? 0, 2)}/2
                </span>
                <span style={{ fontSize: "11px", color: "#8A8580", letterSpacing: "0.2em", textTransform: "uppercase" as const, marginTop: "4px" }}>
                  Components
                </span>
              </div>
            </div>

            {/* Mini component bars */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", width: "220px" }}>
              {components.map((c) => (
                <div key={c.label} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontSize: "10px", color: "#8A8580", width: "52px", textAlign: "right" as const }}>
                    {c.label}
                  </span>
                  <div style={{ flex: 1, height: "6px", borderRadius: "3px", background: "rgba(255,255,255,0.06)", display: "flex" }}>
                    {c.value != null && (
                      <div style={{
                        width: `${Math.min(c.value, 100)}%`,
                        height: "100%",
                        borderRadius: "3px",
                        backgroundColor: scoreHexColor(c.value),
                      }} />
                    )}
                  </div>
                  <span style={{ fontSize: "10px", color: "#8A8580", width: "24px" }}>
                    {c.value != null ? c.value.toFixed(0) : "—"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom tagline */}
          <div style={{
            borderTop: "1px solid rgba(255,255,255,0.08)",
            paddingTop: "16px",
            display: "flex",
            justifyContent: "space-between",
            fontSize: "13px",
            color: "#8A8580",
            letterSpacing: "0.15em",
            textTransform: "uppercase" as const,
          }}>
            <span>Dades publiques oficials · Parlament · BORME · Portal Transparencia</span>
            <span>menjometre.cat</span>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        fonts: [
          { name: "Fraunces", data: frauncesFontData, style: "normal" as const, weight: 700 as const },
          { name: "Outfit", data: outfitFontData, style: "normal" as const, weight: 400 as const },
        ],
        headers: {
          "Cache-Control": "public, max-age=86400, s-maxage=86400",
        },
      }
    );
  } catch {
    return fallback(request);
  }
}
