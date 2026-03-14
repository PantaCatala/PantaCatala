"use client";

import { useState, useCallback, useMemo, createContext, useContext, memo } from "react";
import { useRouter } from "next/navigation";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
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
  forceX,
  forceY,
  type SimulationNodeDatum,
  type SimulationLinkDatum,
} from "d3-force";
import { GraphTooltip } from "./GraphTooltip";
import type { GraphNode } from "@/types";

// ─── Data types from the server ───────────────────────────────

interface EntityData {
  slug: string;
  name: string;
  total_amount: number;
  menjometre_score: number;
  total_grants: number;
}

interface DonorData {
  name: string;
  entity_count: number;
  total_funding: number;
}

interface PersonData {
  name: string;
  entity_count: number;
}

interface ConnectionData {
  source_slug: string;
  target_slug: string;
  strength: number;
}

interface DonorEdgeData {
  entity_slug: string;
  department: string;
}

interface PersonEdgeData {
  entity_slug: string;
  person_name: string;
}

export interface GraphCanvasProps {
  entities: EntityData[];
  donors: DonorData[];
  persons: PersonData[];
  connections: ConnectionData[];
  donor_edges: DonorEdgeData[];
  person_edges: PersonEdgeData[];
}

// ─── Graph context for CSS-based dimming ──────────────────────

const GraphContext = createContext<{
  hoveredId: string | null;
  connectedIds: Set<string> | null;
}>({ hoveredId: null, connectedIds: null });

// ─── Sizing helpers ───────────────────────────────────────────

function scoreOpacity(score: number): number {
  return 0.4 + (score / 100) * 0.6;
}

function truncateLabel(label: string, maxLen: number): string {
  if (label.length <= maxLen) return label;
  return label.substring(0, maxLen - 1) + "…";
}

// ─── Custom node components (memo'd, read dimming from context) ─

type EntityNodeData = {
  label: string;
  slug: string;
  amount: number;
  score: number;
  grants: number;
  radius: number;
};

type DonorNodeData = {
  label: string;
  entityCount: number;
  totalFunding: number;
  radius: number;
};

type PersonNodeData = {
  label: string;
  linkedEntities: number;
};

const EntityNode = memo(function EntityNode({ id, data }: NodeProps<Node<EntityNodeData>>) {
  const { hoveredId, connectedIds } = useContext(GraphContext);
  const dimmed = hoveredId !== null && !connectedIds?.has(id);
  const opacity = scoreOpacity(data.score);
  const showLabel = data.radius >= 20;
  return (
    <div
      className="flex items-center justify-center rounded-full text-white text-[10px] leading-tight text-center cursor-pointer"
      style={{
        backgroundColor: `rgba(26, 26, 31, ${opacity})`,
        opacity: dimmed ? 0.15 : 1,
        transition: "opacity 150ms",
        width: "100%",
        height: "100%",
        border: "1px solid rgba(255,255,255,0.3)",
        boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
      }}
    >
      {showLabel && (
        <span className="truncate max-w-full block px-1">{truncateLabel(data.label, 18)}</span>
      )}
      <Handle type="target" position={Position.Left} className="!w-0 !h-0 !border-0 !bg-transparent !min-w-0 !min-h-0" />
      <Handle type="source" position={Position.Right} className="!w-0 !h-0 !border-0 !bg-transparent !min-w-0 !min-h-0" />
    </div>
  );
});

const DonorNode = memo(function DonorNode({ id, data }: NodeProps<Node<DonorNodeData>>) {
  const { hoveredId, connectedIds } = useContext(GraphContext);
  const dimmed = hoveredId !== null && !connectedIds?.has(id);
  const showLabel = data.radius >= 18;
  return (
    <div
      className="flex items-center justify-center text-[10px] leading-tight text-center"
      style={{
        opacity: dimmed ? 0.15 : 1,
        transition: "opacity 150ms",
        width: "100%",
        height: "100%",
      }}
    >
      <div
        className="w-full h-full flex items-center justify-center"
        style={{
          backgroundColor: "rgba(217, 168, 37, 0.85)",
          transform: "rotate(45deg)",
          borderRadius: "3px",
          boxShadow: "0 2px 6px rgba(0,0,0,0.2)",
        }}
      >
        {showLabel && (
          <span
            className="truncate max-w-full block text-[8px] font-medium px-1"
            style={{ transform: "rotate(-45deg)", color: "#1A1A1F" }}
          >
            {truncateLabel(data.label, 14)}
          </span>
        )}
      </div>
      <Handle type="source" position={Position.Right} className="!w-0 !h-0 !border-0 !bg-transparent !min-w-0 !min-h-0" />
    </div>
  );
});

const PersonNode = memo(function PersonNode({ id, data }: NodeProps<Node<PersonNodeData>>) {
  const { hoveredId, connectedIds } = useContext(GraphContext);
  const dimmed = hoveredId !== null && !connectedIds?.has(id);
  return (
    <div
      className="flex items-center justify-center rounded-full text-white text-[9px] leading-tight text-center px-1 cursor-pointer"
      style={{
        backgroundColor: "rgba(37, 99, 235, 0.8)",
        opacity: dimmed ? 0.15 : 1,
        transition: "opacity 150ms",
        width: "100%",
        height: "100%",
        border: "1px solid rgba(37, 99, 235, 0.3)",
        boxShadow: "0 2px 6px rgba(0,0,0,0.2)",
      }}
    >
      <span className="truncate max-w-full block">{truncateLabel(data.label, 16)}</span>
      <Handle type="target" position={Position.Left} className="!w-0 !h-0 !border-0 !bg-transparent !min-w-0 !min-h-0" />
    </div>
  );
});

const nodeTypes: NodeTypes = {
  entityNode: EntityNode,
  donorNode: DonorNode,
  personNode: PersonNode,
};

// ─── Force-directed layout via d3-force ──────────────────────

interface SimNode extends SimulationNodeDatum {
  id: string;
  nodeType: "entity" | "donor" | "person";
  radius: number;
  // Entity fields
  slug?: string;
  name: string;
  amount?: number;
  score?: number;
  grants?: number;
  // Donor fields
  entityCount?: number;
  totalFunding?: number;
  // Person fields
  linkedEntities?: number;
}

function computeLayout(props: GraphCanvasProps): { nodes: Node[]; edges: Edge[] } {
  const simNodes: SimNode[] = [];
  const simLinks: SimulationLinkDatum<SimNode>[] = [];
  const nodeIdSet = new Set<string>();

  // --- Adaptive sizing: fewer nodes = bigger bubbles ---
  const entityCount = props.entities.length;
  const sizeFactor = Math.max(1, 3 - Math.log10(Math.max(entityCount, 1)) * 0.8);

  // --- Proportional radius: area ∝ amount (sqrt scaling) ---
  const entityAmounts = props.entities.map((e) => Math.max(e.total_amount, 1));
  const donorAmounts = props.donors.map((d) => Math.max(d.total_funding, 1));
  const allAmounts = [...entityAmounts, ...donorAmounts];
  const maxAmount = Math.max(...allAmounts, 1);

  // sqrt so that circle AREA is proportional to amount
  const MIN_R_ENTITY = 10 * sizeFactor;
  const MAX_R_ENTITY = 40 * sizeFactor;
  const MIN_R_DONOR = 8 * sizeFactor;
  const MAX_R_DONOR = 32 * sizeFactor;
  const MIN_R_PERSON = 5;
  const MAX_R_PERSON = 18;

  function scaleRadius(amount: number, minR: number, maxR: number): number {
    const normalized = Math.sqrt(amount) / Math.sqrt(maxAmount);
    return minR + normalized * (maxR - minR);
  }

  // Person scaling: by entity count
  const maxPersonEntities = Math.max(...props.persons.map((p) => p.entity_count), 1);

  // --- Build simulation nodes ---

  // Entity nodes
  for (const entity of props.entities) {
    const radius = scaleRadius(Math.max(entity.total_amount, 1), MIN_R_ENTITY, MAX_R_ENTITY);
    const id = `e:${entity.slug}`;
    simNodes.push({
      id,
      nodeType: "entity",
      radius,
      slug: entity.slug,
      name: entity.name,
      amount: entity.total_amount,
      score: entity.menjometre_score,
      grants: entity.total_grants,
      x: (Math.random() - 0.5) * 800,
      y: (Math.random() - 0.5) * 800,
    });
    nodeIdSet.add(id);
  }

  // Donor nodes
  for (const donor of props.donors) {
    const radius = scaleRadius(Math.max(donor.total_funding, 1), MIN_R_DONOR, MAX_R_DONOR);
    const id = `d:${donor.name}`;
    simNodes.push({
      id,
      nodeType: "donor",
      radius,
      name: donor.name,
      entityCount: donor.entity_count,
      totalFunding: donor.total_funding,
      x: -300 + (Math.random() - 0.5) * 200,
      y: (Math.random() - 0.5) * 800,
    });
    nodeIdSet.add(id);
  }

  // Person nodes (sized by entity count)
  for (const person of props.persons) {
    const id = `p:${person.name}`;
    const personNorm = Math.sqrt(person.entity_count) / Math.sqrt(maxPersonEntities);
    const radius = MIN_R_PERSON + personNorm * (MAX_R_PERSON - MIN_R_PERSON);
    simNodes.push({
      id,
      nodeType: "person",
      radius,
      name: person.name,
      linkedEntities: person.entity_count,
      x: 300 + (Math.random() - 0.5) * 200,
      y: (Math.random() - 0.5) * 800,
    });
    nodeIdSet.add(id);
  }

  // --- Build simulation links ---

  // Entity-entity connections
  for (const conn of props.connections) {
    const src = `e:${conn.source_slug}`;
    const tgt = `e:${conn.target_slug}`;
    if (nodeIdSet.has(src) && nodeIdSet.has(tgt)) {
      simLinks.push({ source: src, target: tgt });
    }
  }

  // Donor-entity edges
  for (const de of props.donor_edges) {
    const dId = `d:${de.department}`;
    const eId = `e:${de.entity_slug}`;
    if (nodeIdSet.has(dId) && nodeIdSet.has(eId)) {
      simLinks.push({ source: dId, target: eId });
    }
  }

  // Person-entity edges
  for (const pe of props.person_edges) {
    const eId = `e:${pe.entity_slug}`;
    const pId = `p:${pe.person_name}`;
    if (nodeIdSet.has(eId) && nodeIdSet.has(pId)) {
      simLinks.push({ source: eId, target: pId });
    }
  }

  // --- Run force simulation ---

  const nTotal = simNodes.length;
  const avgRadius = simNodes.reduce((s, n) => s + n.radius, 0) / Math.max(nTotal, 1);

  const simulation = forceSimulation(simNodes)
    .force(
      "link",
      forceLink<SimNode, SimulationLinkDatum<SimNode>>(simLinks)
        .id((d) => d.id)
        .distance((link) => {
          const src = typeof link.source === "string" ? link.source : (link.source as SimNode).id;
          const tgt = typeof link.target === "string" ? link.target : (link.target as SimNode).id;
          if (src.startsWith("d:") || tgt.startsWith("p:")) return 250 + avgRadius;
          return 150 + avgRadius;
        })
        .strength((link) => {
          const src = typeof link.source === "string" ? link.source : (link.source as SimNode).id;
          if (src.startsWith("e:")) return 0.4;
          return 0.15;
        })
    )
    .force("charge", forceManyBody().strength(-800 * (nTotal / 50)).distanceMax(1500))
    .force("collide", forceCollide<SimNode>().radius((d) => d.radius + 8).strength(1).iterations(3))
    .force("center", forceCenter(0, 0).strength(0.01))
    .force(
      "x",
      forceX<SimNode>()
        .x((d) => (d.nodeType === "donor" ? -400 : d.nodeType === "person" ? 400 : 0))
        .strength((d) => (d.nodeType === "entity" ? 0.02 : 0.06))
    )
    .force(
      "y",
      forceY<SimNode>().y(0).strength(0.02)
    )
    .stop();

  // Run 300 ticks synchronously
  for (let i = 0; i < 300; i++) {
    simulation.tick();
  }

  // --- Convert to React Flow nodes & edges ---

  const rfNodes: Node[] = simNodes.map((sn) => {
    const diameter = sn.radius * 2;

    if (sn.nodeType === "entity") {
      return {
        id: sn.id,
        type: "entityNode",
        position: { x: sn.x! - sn.radius, y: sn.y! - sn.radius },
        data: {
          label: sn.name,
          slug: sn.slug!,
          amount: sn.amount!,
          score: sn.score!,
          grants: sn.grants!,
          radius: sn.radius,
        },
        style: { width: diameter, height: diameter },
      };
    }

    if (sn.nodeType === "donor") {
      return {
        id: sn.id,
        type: "donorNode",
        position: { x: sn.x! - sn.radius, y: sn.y! - sn.radius },
        data: {
          label: sn.name,
          entityCount: sn.entityCount!,
          totalFunding: sn.totalFunding!,
          radius: sn.radius,
        },
        style: { width: diameter, height: diameter },
      };
    }

    // Person
    return {
      id: sn.id,
      type: "personNode",
      position: { x: sn.x! - sn.radius, y: sn.y! - sn.radius },
      data: {
        label: sn.name,
        linkedEntities: sn.linkedEntities!,
      },
      style: { width: diameter, height: diameter },
    };
  });

  const rfEdges: Edge[] = simLinks.map((link, i) => {
    const src = typeof link.source === "string" ? link.source : (link.source as SimNode).id;
    const tgt = typeof link.target === "string" ? link.target : (link.target as SimNode).id;

    // Edge style based on type
    const isDonorEdge = src.startsWith("d:");
    const isPersonEdge = tgt.startsWith("p:");
    const stroke = isDonorEdge ? "#D9A825" : isPersonEdge ? "#2563EB" : "#94949E";
    const strokeWidth = isDonorEdge || isPersonEdge ? 0.8 : 1;

    return {
      id: `edge-${i}`,
      source: src,
      target: tgt,
      style: { stroke, strokeWidth, opacity: 0.12 },
    };
  });

  return { nodes: rfNodes, edges: rfEdges };
}

// ─── Tooltip bridge: convert RF node to GraphNode for tooltip ─

function toGraphNode(rfNode: Node): GraphNode {
  const d = rfNode.data as Record<string, unknown>;
  const nodeType = rfNode.type === "entityNode" ? "entity" : rfNode.type === "donorNode" ? "donor" : "person";
  return {
    id: rfNode.id,
    type: nodeType,
    label: d.label as string,
    x: rfNode.position.x,
    y: rfNode.position.y,
    slug: d.slug as string | undefined,
    amount: d.amount as number | undefined,
    score: d.score as number | undefined,
    grants: d.grants as number | undefined,
    entityCount: d.entityCount as number | undefined,
    totalFunding: d.totalFunding as number | undefined,
    linkedEntities: d.linkedEntities as number | undefined,
  };
}

// ─── Inner component (needs ReactFlowProvider context) ────────

function GraphCanvasInner(props: GraphCanvasProps) {
  const router = useRouter();
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const [tooltipNode, setTooltipNode] = useState<GraphNode | null>(null);

  const { nodes: initialNodes, edges: initialEdges } = useMemo(() => computeLayout(props), [props]);

  const connectedEdgeIds = useMemo(() => {
    if (!hoveredNodeId) return null;
    return new Set(
      initialEdges
        .filter((e) => e.source === hoveredNodeId || e.target === hoveredNodeId)
        .map((e) => e.id)
    );
  }, [hoveredNodeId, initialEdges]);

  const connectedNodeIds = useMemo(() => {
    if (!hoveredNodeId) return null;
    const ids = new Set<string>();
    ids.add(hoveredNodeId);
    for (const e of initialEdges) {
      if (e.source === hoveredNodeId) ids.add(e.target);
      if (e.target === hoveredNodeId) ids.add(e.source);
    }
    return ids;
  }, [hoveredNodeId, initialEdges]);

  // Context value for CSS-based dimming (no node data mutation)
  const graphContextValue = useMemo(
    () => ({ hoveredId: hoveredNodeId, connectedIds: connectedNodeIds }),
    [hoveredNodeId, connectedNodeIds]
  );

  const displayEdges = useMemo(() => {
    if (!hoveredNodeId) return initialEdges;
    return initialEdges.map((e) => {
      const isHighlighted = connectedEdgeIds?.has(e.id);
      return {
        ...e,
        style: {
          stroke: isHighlighted ? "#E8342E" : "#94949E",
          strokeWidth: isHighlighted ? 2 : 0.5,
          opacity: isHighlighted ? 0.9 : 0.02,
        },
      };
    });
  }, [initialEdges, hoveredNodeId, connectedEdgeIds]);

  const onNodeMouseEnter = useCallback(
    (_: React.MouseEvent, node: Node) => {
      setHoveredNodeId(node.id);
      setTooltipNode(toGraphNode(node));
    },
    []
  );

  const onNodeMouseMove = useCallback(
    (event: React.MouseEvent) => {
      const container = (event.target as HTMLElement).closest(".react-flow");
      if (container) {
        const rect = container.getBoundingClientRect();
        setTooltipPos({ x: event.clientX - rect.left, y: event.clientY - rect.top });
      }
    },
    []
  );

  const onNodeMouseLeave = useCallback(() => {
    setHoveredNodeId(null);
    setTooltipNode(null);
  }, []);

  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      const d = node.data as Record<string, unknown>;
      if (node.type === "entityNode" && d.slug) {
        router.push(`/entitat/${d.slug}`);
      }
      if (node.type === "personNode") {
        router.push(`/xarxa/persona/${encodeURIComponent(d.label as string)}`);
      }
    },
    [router]
  );

  return (
    <div className="relative w-full" style={{ height: "75vh" }}>
      <GraphContext.Provider value={graphContextValue}>
        <ReactFlow
          nodes={initialNodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          onNodeMouseEnter={onNodeMouseEnter}
          onNodeMouseMove={onNodeMouseMove}
          onNodeMouseLeave={onNodeMouseLeave}
          onNodeClick={onNodeClick}
          fitView
          fitViewOptions={{ padding: 0.12, maxZoom: 1.5 }}
          minZoom={0.05}
          maxZoom={3}
          proOptions={{ hideAttribution: true }}
          nodesDraggable={false}
          nodesConnectable={false}
          edgesFocusable={false}
        >
          <Background color="#D1D5DB" gap={40} size={0.5} />
          <Controls showInteractive={false} />
          <MiniMap
            nodeColor={(n) => {
              if (n.type === "donorNode") return "#D9A825";
              if (n.type === "personNode") return "#2563EB";
              return "#1A1A1F";
            }}
            maskColor="rgba(0,0,0,0.6)"
            style={{ backgroundColor: "#F4F5F7", border: "1px solid #D1D5DB" }}
            className="hidden sm:block"
          />
        </ReactFlow>
      </GraphContext.Provider>
      <GraphTooltip node={tooltipNode} x={tooltipPos.x} y={tooltipPos.y} />
    </div>
  );
}

// ─── Exported component (wraps with provider) ─────────────────

export function GraphCanvas(props: GraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
