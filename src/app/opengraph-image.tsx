import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Menjòmetre — El cercador de menjadores";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const frauncesBold = await fetch(
    new URL("https://fonts.gstatic.com/s/fraunces/v31/6NUh8FyLNQOQZAnv9ZwNjOcC.ttf")
  ).then((res) => res.arrayBuffer());

  const outfitRegular = await fetch(
    new URL("https://fonts.gstatic.com/s/outfit/v11/QGYyz_MVcBeNP4NjuGObqx1XmQ.ttf")
  ).then((res) => res.arrayBuffer());

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "60px",
          background: "#1A1714",
          fontFamily: "Outfit",
          color: "#E8E0D8",
        }}
      >
        {/* Inner card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            flex: 1,
            border: "1px solid rgba(255,255,255,0.1)",
            borderRadius: "24px",
            padding: "60px",
            position: "relative",
            overflow: "hidden",
          }}
        >
          {/* Subtle gradient overlay */}
          <div style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "linear-gradient(135deg, rgba(232,52,46,0.05) 0%, transparent 50%)",
            display: "flex",
          }} />

          {/* Logo + brand */}
          <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "40px" }}>
            <svg width="36" height="36" viewBox="0 0 40 40">
              <rect width="40" height="40" rx="8" fill="#E8342E"/>
              <text x="20" y="31" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="bold" fontSize="30" fill="white">M</text>
            </svg>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "22px", color: "#E8342E", letterSpacing: "0.15em", fontFamily: "Fraunces", fontWeight: 700, textTransform: "uppercase" }}>
                Menjòmetre
              </span>
              <span style={{ fontSize: "12px", color: "#8A8580", letterSpacing: "0.2em", textTransform: "uppercase", marginTop: "2px" }}>
                El cercador de menjadores
              </span>
            </div>
          </div>

          {/* Main heading */}
          <h1 style={{ fontSize: "56px", fontFamily: "Fraunces", fontWeight: 700, lineHeight: 1.1, margin: 0, marginBottom: "20px" }}>
            On van els teus impostos?
          </h1>

          {/* Description */}
          <p style={{ fontSize: "20px", color: "#8A8580", lineHeight: 1.5, margin: 0, maxWidth: "600px" }}>
            Subvencions i contractes públics a Catalunya, analitzats.
            477.000 entitats i 19,5M de registres.
          </p>
        </div>

        {/* Bottom bar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "20px" }}>
          <span style={{ fontSize: "14px", color: "#8A8580", letterSpacing: "0.15em", textTransform: "uppercase" }}>
            El cercador de menjadores
          </span>
          <span style={{ fontSize: "14px", color: "#8A8580", letterSpacing: "0.1em", textTransform: "uppercase" }}>
            menjometre.cat
          </span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Fraunces", data: frauncesBold, weight: 700, style: "normal" },
        { name: "Outfit", data: outfitRegular, weight: 400, style: "normal" },
      ],
    }
  );
}
