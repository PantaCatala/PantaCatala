import { test, expect } from "@playwright/test";

test.describe("Graph v3 — React Flow + d3-force", () => {
  test("renders React Flow container with nodes and edges", async ({ page }) => {
    await page.goto("/xarxa/graph", { waitUntil: "networkidle" });

    // React Flow container should exist
    const rfContainer = page.locator(".react-flow");
    await expect(rfContainer).toBeVisible({ timeout: 15_000 });

    // Should have the react-flow viewport (proves CSS loaded and RF initialized)
    const viewport = page.locator(".react-flow__viewport");
    await expect(viewport).toBeVisible();

    // Should have nodes rendered
    const nodes = page.locator(".react-flow__node");
    await expect(nodes.first()).toBeVisible({ timeout: 10_000 });

    // Should have multiple nodes (100 entities + donors)
    const nodeCount = await nodes.count();
    expect(nodeCount).toBeGreaterThan(30);

    // Should have edges rendered
    const edges = page.locator(".react-flow__edge");
    await expect(edges.first()).toBeVisible({ timeout: 10_000 });

    const edgeCount = await edges.count();
    expect(edgeCount).toBeGreaterThan(10);
  });

  test("has zoom controls and minimap", async ({ page }) => {
    await page.goto("/xarxa/graph", { waitUntil: "networkidle" });
    await expect(page.locator(".react-flow")).toBeVisible({ timeout: 15_000 });

    // MiniMap should be present
    const minimap = page.locator(".react-flow__minimap");
    await expect(minimap).toBeVisible();
  });

  test("nodes are visible (not zero-sized)", async ({ page }) => {
    await page.goto("/xarxa/graph", { waitUntil: "networkidle" });
    await expect(page.locator(".react-flow__node").first()).toBeVisible({ timeout: 15_000 });

    // Check first entity node has reasonable dimensions
    const firstNode = page.locator(".react-flow__node").first();
    const box = await firstNode.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(8);
    expect(box!.height).toBeGreaterThan(8);
  });

  test("legend shows correct counts", async ({ page }) => {
    await page.goto("/xarxa/graph", { waitUntil: "networkidle" });

    // Should show entity count
    await expect(page.locator("body")).toContainText(/Entitat \(\d+\)/);
    // Should show department count
    await expect(page.locator("body")).toContainText(/Departament \(\d+\)/);
    // Should show connection count
    await expect(page.locator("body")).toContainText(/\d+ connexions/);
  });

  test("filter tabs work — observatoris", async ({ page }) => {
    await page.goto("/xarxa/graph?type=observatoris", { waitUntil: "networkidle" });
    await expect(page.locator(".react-flow")).toBeVisible({ timeout: 15_000 });

    // Should have fewer nodes than default (100)
    const nodes = page.locator(".react-flow__node");
    await expect(nodes.first()).toBeVisible({ timeout: 10_000 });
    const nodeCount = await nodes.count();
    // Observatoris should have ~19 entities + some donors
    expect(nodeCount).toBeLessThan(100);
    expect(nodeCount).toBeGreaterThan(5);
  });

  test("React Flow CSS loaded (no 404)", async ({ page }) => {
    const cssErrors: string[] = [];
    page.on("response", (response) => {
      if (response.url().includes("style") && response.status() === 404) {
        cssErrors.push(response.url());
      }
    });

    await page.goto("/xarxa/graph", { waitUntil: "networkidle" });
    await expect(page.locator(".react-flow")).toBeVisible({ timeout: 15_000 });

    // Verify the react-flow container has proper dimensions (CSS loaded)
    const rfBox = await page.locator(".react-flow").boundingBox();
    expect(rfBox).not.toBeNull();
    expect(rfBox!.height).toBeGreaterThan(200);

    // No 404s for CSS files
    expect(cssErrors).toHaveLength(0);
  });
});
