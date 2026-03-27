import { Suspense } from "react";
import { GrantsSectionClient } from "@/components/entity/GrantsSectionClient";
import type { Grant } from "@/types";

interface GrantsSectionProps {
  grants: Grant[];
  grantCount: number;
  totalGrantPages: number;
  entityIdentifier: string;
  firstYear: number;
  lastYear: number;
  departments: string[];
}

export function GrantsSection({
  grants,
  grantCount,
  totalGrantPages,
  entityIdentifier,
  firstYear,
  lastYear,
  departments,
}: GrantsSectionProps) {
  if (grantCount === 0 && grants.length === 0) return null;

  return (
    <Suspense fallback={null}>
      <GrantsSectionClient
        entityIdentifier={entityIdentifier}
        initialGrants={grants}
        initialCount={grantCount}
        initialTotalPages={totalGrantPages}
        firstYear={firstYear}
        lastYear={lastYear}
        departments={departments}
      />
    </Suspense>
  );
}
