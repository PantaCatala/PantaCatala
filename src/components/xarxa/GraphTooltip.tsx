"use client";

import type { GraphNode } from "@/types";
import { formatEuros, formatNumber } from "@/lib/utils";

interface GraphTooltipProps {
  node: GraphNode | null;
  x: number;
  y: number;
}

export function GraphTooltip({ node, x, y }: GraphTooltipProps) {
  if (!node) return null;

  return (
    <div
      className="glass absolute z-50 px-3 py-2 text-xs pointer-events-none max-w-[200px]"
      style={{ left: x + 12, top: y - 8 }}
    >
      <p className="font-heading text-sm leading-tight mb-1 break-words">{node.label}</p>
      {node.type === "entity" && (
        <>
          <p className="text-foreground-muted">
            {formatEuros(node.amount ?? 0)} · {formatNumber(node.grants ?? 0)} ajuts
          </p>
          {(node.score ?? 0) > 0 && (
            <p className="text-foreground-subtle">
              Puntuació: {(node.score ?? 0).toFixed(1)}
            </p>
          )}
        </>
      )}
      {node.type === "donor" && (
        <p className="text-foreground-muted">
          Finança {node.entityCount} entitats · {formatEuros(node.totalFunding ?? 0)}
        </p>
      )}
      {node.type === "person" && (
        <p className="text-foreground-muted">
          Vinculada a {node.linkedEntities} entitats
        </p>
      )}
    </div>
  );
}
