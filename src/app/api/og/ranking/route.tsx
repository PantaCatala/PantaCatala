import { ImageResponse } from "next/og";
import { createServerClient } from "@/lib/supabase/server";

export const runtime = "edge";

const TYPE_LABELS: Record<string, string> = {
  fundacions: "Fundacions",
  "tercer-sector": "Tercer Sector",
  observatoris: "Observatoris",
  premsa: "Premsa",
  "partits-sindicats": "Partits & Sindicats",
  administracions: "Administracions",
  persones: "Persones Físiques",
};

const TYPE_CATEGORY_KEY: Record<string, string> = {
  fundacions: "fundacions",
  "tercer-sector": "tercer_sector",
  observatoris: "observatoris",
  premsa: "premsa",
  "partits-sindicats": "partits_sindicats",
  administracions: "administracions",
  persones: "persones",
};

function formatAmount(amount: number): string {
  if (amount >= 1_000_000) {
    const m = amount / 1_000_000;
    return `${m >= 100 ? Math.round(m).toLocaleString("ca-ES") : m.toFixed(1).replace(".", ",")} M €`;
  }
  if (amount >= 1_000) {
    return `${(amount / 1_000).toFixed(0)}K €`;
  }
  return `${Math.round(amount)} €`;
}

function fetchWithTimeout(url: string, timeoutMs = 3000): Promise<ArrayBuffer> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal })
    .then((res) => res.arrayBuffer())
    .finally(() => clearTimeout(id));
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") || "";

    const label = TYPE_LABELS[type] || "Subvencions";
    const categoryKey = TYPE_CATEGORY_KEY[type];

    // Fetch yearly data from RPC
    const supabase = createServerClient();
    const { data: rpcData } = await supabase.rpc("get_yearly_by_category");

    let yearlyData: { year: number; amount: number }[] = [];
    if (rpcData && categoryKey) {
      yearlyData = (rpcData as Record<string, unknown>[])
        .map((row) => ({
          year: Number(row.year),
          amount: Number(row[categoryKey] ?? 0),
        }))
        .filter((d) => d.year >= 2016 && d.year <= new Date().getFullYear())
        .sort((a, b) => a.year - b.year);
    }

    const totalAmount = yearlyData.reduce((sum, d) => sum + d.amount, 0);
    const maxAmount = Math.max(...yearlyData.map((d) => d.amount), 1);

    // Load fonts
    const [frauncesFontData, outfitFontData] = await Promise.all([
      fetchWithTimeout("https://fonts.gstatic.com/s/fraunces/v38/6NUh8FyLNQOQZAnv9bYEvDiIdE9Ea92uemAk_WBq8U_9v0c2Wa0K7iN7hzFUPJH58nib1603gg7S2nfgRYIcUByjDg.ttf"),
      fetchWithTimeout("https://fonts.gstatic.com/s/outfit/v15/QGYyz_MVcBeNP4NjuGObqx1XmO1I4TC1C4E.ttf"),
    ]);

    const BAR_AREA_HEIGHT = 280;
    const BAR_WIDTH = 58;
    const BAR_GAP = 16;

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
            padding: "48px 60px",
            position: "relative",
          }}
        >
          {/* Ambient glow */}
          <div style={{
            position: "absolute",
            top: "0",
            right: "0",
            width: "500px",
            height: "500px",
            background: "radial-gradient(circle, rgba(232,52,46,0.08), transparent 70%)",
            display: "flex",
          }} />

          {/* Glass panel border */}
          <div style={{
            position: "absolute",
            top: "32px",
            left: "32px",
            right: "32px",
            bottom: "32px",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: "24px",
            display: "flex",
          }} />

          {/* Top bar */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#E8342E", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "24px", fontWeight: 700, color: "white", fontFamily: "Fraunces" }}>M</div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "22px", color: "#E8342E", letterSpacing: "0.15em", fontFamily: "Fraunces", fontWeight: 700 }}>
                  MENJÒMETRE
                </span>
                <span style={{ fontSize: "11px", color: "#8A8580", letterSpacing: "0.2em" }}>
                  EL CERCADOR DE MENJADORES
                </span>
              </div>
            </div>

            {/* Total badge */}
            <div style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              border: "2px solid #E8342E",
              borderRadius: "16px",
              padding: "12px 24px",
            }}>
              <span style={{ fontSize: "36px", color: "#E8342E", fontWeight: "bold", fontFamily: "Fraunces" }}>
                {formatAmount(totalAmount)}
              </span>
              <span style={{ fontSize: "10px", color: "#8A8580", letterSpacing: "0.2em" }}>
                TOTAL ACUMULAT
              </span>
            </div>
          </div>

          {/* Title */}
          <div style={{ display: "flex", flexDirection: "column", marginBottom: "24px" }}>
            <div style={{ display: "flex", fontSize: "38px", lineHeight: "1.1", marginBottom: "8px", fontFamily: "Fraunces" }}>
              {label}: evolució anual
            </div>
            <div style={{ display: "flex", fontSize: "14px", color: "#8A8580" }}>
              {`Import total rebut per any · Dades acumulades 2016–${new Date().getFullYear()}`}
            </div>
          </div>

          {/* Chart area */}
          <div style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "flex-end",
            gap: `${BAR_GAP}px`,
            height: `${BAR_AREA_HEIGHT}px`,
            marginTop: "auto",
            marginBottom: "16px",
            paddingLeft: "10px",
          }}>
            {yearlyData.map((d) => {
              const barHeight = Math.max(4, Math.round((d.amount / maxAmount) * (BAR_AREA_HEIGHT - 30)));
              return (
                <div key={d.year} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", width: `${BAR_WIDTH}px` }}>
                  <div style={{ display: "flex", fontSize: "11px", color: "#E8E4DE", whiteSpace: "nowrap" as const }}>
                    {formatAmount(d.amount)}
                  </div>
                  <div style={{
                    display: "flex",
                    width: `${BAR_WIDTH}px`,
                    height: `${barHeight}px`,
                    background: "linear-gradient(180deg, #E8342E 0%, #C42B26 100%)",
                    borderRadius: "6px 6px 2px 2px",
                  }} />
                  <div style={{ display: "flex", fontSize: "13px", color: "#8A8580" }}>
                    {d.year}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom tagline */}
          <div style={{
            borderTop: "1px solid rgba(255,255,255,0.08)",
            paddingTop: "12px",
            display: "flex",
            flexDirection: "row",
            justifyContent: "space-between",
            fontSize: "13px",
            color: "#8A8580",
            letterSpacing: "0.15em",
          }}>
            <div style={{ display: "flex" }}>ON VAN ELS TEUS IMPOSTOS?</div>
            <div style={{ display: "flex" }}>MENJOMETRE.CAT</div>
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
          "Cache-Control": "public, max-age=3600, s-maxage=3600",
        },
      },
    );
  } catch (e) {
    console.error("OG ranking image error:", e);
    return new Response("Error generating image", { status: 500 });
  }
}
