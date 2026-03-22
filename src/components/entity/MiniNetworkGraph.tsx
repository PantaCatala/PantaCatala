"use client";

import { useState, useCallback, useMemo, memo } from "react";
import { useRouter } from "next/navigation";
import {
  ReactFlow,
  type Node,
  type Edge,
  type NodeTypes,
  type NodeProps,
  Handle,
  Position,
  ReactFlowProvider,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCollide,
  forceCenter,
  type SimulationNodeDatum,
  type SimulationLinkDatum,
} from "d3-force";
import { formatEuros } from "@/lib/utils";
import type { NetworkConnection } from "@/types";

// ─── Props ────────────────────────────────────────────────────

export interface MiniNetworkGraphProps {
  centralEntity: {
    slug: string;
    name: string;
    total_public_funds: number;
  };
  connections: NetworkConnection[];
}

// ─── Node sizing (log scale) ──────────────────────────────────

const MIN_R = 14;
const MAX_R = 38;

function nodeRadius(funds: number, maxFunds: number): number {
  const safeFunds = Math.max(funds, 1);
  const safeMax = Math.max(maxFunds, 1);
  const normalized = Math.log10(safeFunds) / Math.log10(safeMax);
  return Math.max(MIN_R, MIN_R + normalized * (MAX_R - MIN_R));
}

// ─── Custom node components ──────────────────────────────────

type EntityNodeData = {
  label: string;
  slug: string;
  funds: number;
  isCentral: boolean;
  radius: number;
};

const EntityNode = memo(function EntityNode({ data }: NodeProps<Node<EntityNodeData>>) {
  const showLabel = data.radius >= 18;
  return (
    <div
      className="flex items-center justify-center rounded-full text-white text-[9px] leading-tight text-center cursor-pointer"
      style={{
        backgroundColor: data.isCentral ? "rgba(232, 52, 46, 0.85)" : "rgba(26, 26, 31, 0.75)",
        width: "100%",
        height: "100%",
        border: data.isCentral ? "2px solid rgba(232, 52, 46, 1)" : "1px solid rgba(255,255,255,0.3)",
        boxShadow: data.isCentral ? "0 0 12px rgba(232, 52, 46, 0.3)" : "0 2px 6px rgba(0,0,0,0.25)",
      }}
    >
      {showLabel && (
        <span className="truncate max-w-full block px-1">
          {data.label.length > 16 ? data.label.substring(0, 15) + "\u2026" : data.label}
        </span>
      )}
      <Handle type="target" position={Position.Left} className="!w-0 !h-0 !border-0 !bg-transparent !min-w-0 !min-h-0" />
      <Handle type="source" position={Position.Right} className="!w-0 !h-0 !border-0 !bg-transparent !min-w-0 !min-h-0" />
    </div>
  );
});

const nodeTypes: NodeTypes = {
  entityNode: EntityNode,
};

// ─── Force layout ─────────────────────────────────────────────

interface SimNode extends SimulationNodeDatum {
  id: string;
  radius: number;
  slug: string;
  name: string;
  funds: number;
  isCentral: boolean;
}

function computeLayout(
  centralEntity: MiniNetworkGraphProps["centralEntity"],
  connections: NetworkConnection[],
): { nodes: Node[]; edges: Edge[] } {
  const allFunds = [
    centralEntity.total_public_funds,
    ...connections.map((c) => c.related_entity.total_public_funds),
  ];
  const maxFunds = Math.max(...allFunds, 1);

  const simNodes: SimNode[] = [];

  const centralRadius = nodeRadius(centralEntity.total_public_funds, maxFunds);
  simNodes.push({
    id: `e:${centralEntity.slug}`,
    radius: centralRadius,
    slug: centralEntity.slug,
    name: centralEntity.name,
    funds: centralEntity.total_public_funds,
    isCentral: true,
    x: 0,
    y: 0,
  });

  const seen = new Set<string>([centralEntity.slug]);
  for (const conn of connections) {
    const slug = conn.related_entity.slug;
    if (seen.has(slug)) continue;
    seen.add(slug);

    const r = nodeRadius(conn.related_entity.total_public_funds, maxFunds);
    const angle = (simNodes.length - 1) * (2 * Math.PI / Math.max(connections.length, 1));
    simNodes.push({
      id: `e:${slug}`,
      radius: r,
      slug,
      name: conn.related_entity.name,
      funds: conn.related_entity.total_public_funds,
      isCentral: false,
      x: Math.cos(angle) * 200,
      y: Math.sin(angle) * 200,
    });
  }

  const simLinks: SimulationLinkDatum<SimNode>[] = [];
  const edgeLabels: string[] = [];
  for (const conn of connections) {
    const src = `e:${centralEntity.slug}`;
    const tgt = `e:${conn.related_entity.slug}`;
    simLinks.push({ source: src, target: tgt });
    edgeLabels.push(conn.detail);
  }

  const nTotal = simNodes.length;
  const simulation = forceSimulation(simNodes)
    .force(
      "link",
      forceLink<SimNode, SimulationLinkDatum<SimNode>>(simLinks)
        .id((d) => d.id)
        .distance(120)
        .strength(0.5)
    )
    .force("charge", forceManyBody().strength(-400 * Math.max(nTotal / 5, 1)).distanceMax(600))
    .force("collide", forceCollide<SimNode>().radius((d) => d.radius + 10).strength(1).iterations(3))
    .force("center", forceCenter(0, 0).strength(0.05))
    .stop();

  for (let i = 0; i < 150; i++) {
    simulation.tick();
  }

  const rfNodes: Node[] = simNodes.map((sn) => {
    const diameter = sn.radius * 2;
    return {
      id: sn.id,
      type: "entityNode",
      position: { x: sn.x! - sn.radius, y: sn.y! - sn.radius },
      data: {
        label: sn.name,
        slug: sn.slug,
        funds: sn.funds,
        isCentral: sn.isCentral,
        radius: sn.radius,
      },
      style: { width: diameter, height: diameter },
    };
  });

  const rfEdges: Edge[] = simLinks.map((link, i) => {
    const src = typeof link.source === "string" ? link.source : (link.source as SimNode).id;
    const tgt = typeof link.target === "string" ? link.target : (link.target as SimNode).id;
    return {
      id: `edge-${i}`,
      source: src,
      target: tgt,
      label: edgeLabels[i],
      labelStyle: { fontSize: 9, fill: "#94949E" },
      labelBgStyle: { fill: "rgba(255,255,255,0.8)", fillOpacity: 0.8 },
      labelBgPadding: [4, 2] as [number, number],
      labelBgBorderRadius: 3,
      style: { stroke: "#94949E", strokeWidth: 1, opacity: 0.4 },
    };
  });

  return { nodes: rfNodes, edges: rfEdges };
}

// ─── Tooltip ──────────────────────────────────────────────────

function MiniTooltip({ node, x, y }: { node: { name: string; funds: number } | null; x: number; y: number }) {
  if (!node) return null;
  return (
    <div
      className="glass absolute z-50 px-3 py-2 text-xs pointer-events-none max-w-[200px]"
      style={{ left: x + 12, top: y - 8 }}
    >
      <p className="font-heading text-sm leading-tight mb-0.5 break-words">{node.name}</p>
      <p className="text-foreground-muted">{formatEuros(node.funds)}</p>
    </div>
  );
}

// ─── Inner component ──────────────────────────────────────────

function MiniGraphInner({ centralEntity, connections }: MiniNetworkGraphProps) {
  const router = useRouter();
  const [tooltipData, setTooltipData] = useState<{ name: string; funds: number } | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  const { nodes, edges } = useMemo(
    () => computeLayout(centralEntity, connections),
    [centralEntity, connections]
  );

  const onNodeMouseEnter = useCallback((_: React.MouseEvent, node: Node) => {
    const d = node.data as EntityNodeData;
    setTooltipData({ name: d.label, funds: d.funds });
  }, []);

  const onNodeMouseMove = useCallback((event: React.MouseEvent) => {
    const container = (event.target as HTMLElement).closest(".react-flow");
    if (container) {
      const rect = container.getBoundingClientRect();
      setTooltipPos({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    }
  }, []);

  const onNodeMouseLeave = useCallback(() => setTooltipData(null), []);

  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    const d = node.data as EntityNodeData;
    if (d.slug) router.push(`/entitat/${d.slug.toLowerCase()}`);
  }, [router]);

  return (
    <div className="relative w-full h-72 lg:h-80" style={{ touchAction: "none" }} aria-hidden="true">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeMouseEnter={onNodeMouseEnter}
        onNodeMouseMove={onNodeMouseMove}
        onNodeMouseLeave={onNodeMouseLeave}
        onNodeClick={onNodeClick}
        fitView
        fitViewOptions={{ padding: 0.15, maxZoom: 1.5 }}
        minZoom={0.2}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        edgesFocusable={false}
        panOnDrag
        zoomOnScroll={false}
        zoomOnPinch
      >
      </ReactFlow>
      <MiniTooltip node={tooltipData} x={tooltipPos.x} y={tooltipPos.y} />
    </div>
  );
}

// ─── Exported component ────────────────────────────────────────

export function MiniNetworkGraph(props: MiniNetworkGraphProps) {
  return (
    <ReactFlowProvider>
      <MiniGraphInner {...props} />
    </ReactFlowProvider>
  );
}
