import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { formatEuros } from "@/lib/utils";
import { getBestEquivalence } from "@/lib/equivalences";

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
    const id = searchParams.get("id") || searchParams.get("slug");

    if (!id) {
      return fallback(request);
    }

    const [frauncesFontData, outfitFontData] = await Promise.all([
      fetchWithTimeout("https://fonts.gstatic.com/s/fraunces/v38/6NUh8FyLNQOQZAnv9bYEvDiIdE9Ea92uemAk_WBq8U_9v0c2Wa0K7iN7hzFUPJH58nib1603gg7S2nfgRYIcUByjDg.ttf"),
      fetchWithTimeout("https://fonts.gstatic.com/s/outfit/v15/QGYyz_MVcBeNP4NjuGObqx1XmO1I4TC1C4E.ttf"),
    ]);

    const supabase = createServerClient();
    const cols = "name, total_amount, total_grants, menjometre_score, municipality, first_grant_year, last_grant_year, total_contracts, total_contract_amount, total_public_funds";

    // Try CIF first, then slug
    let { data: entity } = await supabase
      .from("entities")
      .select(cols)
      .eq("cif", id.toUpperCase())
      .single();

    if (!entity) {
      ({ data: entity } = await supabase
        .from("entities")
        .select(cols)
        .eq("slug", id)
        .single());
    }

    if (!entity) {
      return fallback(request);
    }

    const score = entity.menjometre_score;
    const hasScore = score > 0;
  const scoreColor =
    score > 75 ? "#E8342E" :
    score > 50 ? "#E05A00" :
    score > 25 ? "#D9A825" :
    "#2D9B52";

  const scoreLabel =
    score > 75 ? "MOLT ALT" :
    score > 50 ? "ALT" :
    score > 25 ? "MODERAT" :
    "BAIX";

  const displayName = entity.name.length > 60
    ? entity.name.slice(0, 57) + "..."
    : entity.name;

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

        {/* Top bar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "40px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            {/* Logo mark - red rounded square with white M */}
            <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#E8342E", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "24px", fontWeight: 700, color: "white", fontFamily: "Fraunces" }}>M</div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "22px", color: "#E8342E", letterSpacing: "0.15em", fontFamily: "Fraunces", fontWeight: 700, textTransform: "uppercase" as const }}>
                Menjòmetre
              </span>
              <span style={{ fontSize: "12px", color: "#8A8580", letterSpacing: "0.2em", textTransform: "uppercase" as const, marginTop: "2px" }}>
                El cercador de menjadores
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
                {scoreLabel}
              </span>
            </div>
          )}
        </div>

        {/* Entity name */}
        <div style={{ fontSize: "44px", lineHeight: "1.1", marginBottom: "24px", maxWidth: "800px", fontFamily: "Fraunces" }}>
          {displayName}
        </div>

        {/* Stats */}
        {(() => {
          const hasContracts = (entity.total_contracts ?? 0) > 0;
          const totalFunds = hasContracts ? (entity.total_public_funds || entity.total_amount) : entity.total_amount;
          const numYears = Math.max(1, (entity.last_grant_year ?? 2026) - (entity.first_grant_year ?? 2016) + 1);
          const annualFunds = Math.round(totalFunds / numYears);
          const bestEq = getBestEquivalence(annualFunds);
          return (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px", marginTop: "auto", marginBottom: "20px" }}>
              <div style={{ display: "flex", gap: "60px" }}>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span style={{ fontSize: "36px", color: scoreColor, fontFamily: "Fraunces" }}>
                    {formatEuros(totalFunds)}
                  </span>
                  <span style={{ fontSize: "11px", color: "#8A8580", letterSpacing: "0.2em", textTransform: "uppercase" as const, marginTop: "4px" }}>
                    {hasContracts ? "Fons públics" : "Total rebut"}
                  </span>
                </div>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span style={{ fontSize: "36px", fontFamily: "Fraunces" }}>
                    {entity.total_grants}{hasContracts ? ` + ${entity.total_contracts}` : ""}
                  </span>
                  <span style={{ fontSize: "11px", color: "#8A8580", letterSpacing: "0.2em", textTransform: "uppercase" as const, marginTop: "4px" }}>
                    {hasContracts ? "Subv. + Contr." : "Subvencions"}
                  </span>
                </div>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span style={{ fontSize: "36px", fontFamily: "Fraunces" }}>
                    {entity.first_grant_year}–{entity.last_grant_year}
                  </span>
                  <span style={{ fontSize: "11px", color: "#8A8580", letterSpacing: "0.2em", textTransform: "uppercase" as const, marginTop: "4px" }}>
                    Periode
                  </span>
                </div>
              </div>
              {bestEq && (
                <span style={{ fontSize: "16px", color: "#8A8580", fontStyle: "italic" }}>
                  Equivalent a {bestEq.count.toLocaleString("ca-ES")} {bestEq.equivalence.label.toLowerCase()}
                </span>
              )}
            </div>
          );
        })()}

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
          <span>On van els teus impostos?</span>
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
