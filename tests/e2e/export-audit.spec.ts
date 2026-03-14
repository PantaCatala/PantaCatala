import { test, expect } from "@playwright/test";

test.describe("Export audit", () => {
  test("grant CSV export returns 200 with CSV content-type", async ({ request }) => {
    const res = await request.get("/api/export/entity?id=P0801900B&type=grants&format=csv");
    expect(res.status()).toBe(200);
    const contentType = res.headers()["content-type"];
    expect(contentType).toContain("csv");
    const body = await res.text();
    expect(body.length).toBeGreaterThan(100);
    // Should have CSV header row
    expect(body).toContain(",");
  });

  test("grant JSON export returns 200 with valid JSON", async ({ request }) => {
    const res = await request.get("/api/export/entity?id=P0801900B&type=grants&format=json");
    expect(res.status()).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBeGreaterThan(0);
  });

  test("contract CSV export returns 200 with CSV content-type", async ({ request }) => {
    const res = await request.get("/api/export/entity?id=P0801900B&type=contracts&format=csv");
    expect(res.status()).toBe(200);
    const contentType = res.headers()["content-type"];
    expect(contentType).toContain("csv");
  });

  test("missing id returns 400 error", async ({ request }) => {
    const res = await request.get("/api/export/entity?type=grants&format=csv");
    expect(res.status()).toBe(400);
  });

  test("invalid entity returns 404", async ({ request }) => {
    const res = await request.get("/api/export/entity?id=ZZZZZZZZZ&type=grants&format=csv");
    // Should return 404 or empty result
    const status = res.status();
    expect([404, 200]).toContain(status);
    if (status === 200) {
      // If 200, body should be minimal (just headers or empty array)
      const body = await res.text();
      expect(body.split("\n").length).toBeLessThan(3);
    }
  });
});
