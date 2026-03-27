import { Suspense } from "react";
import { ContractsSectionClient } from "@/components/entity/ContractsSectionClient";
import type { Contract } from "@/types";

interface ContractsSectionProps {
  contracts: Contract[];
  contractCount: number;
  totalContractPages: number;
  entityIdentifier: string;
  firstYear: number;
  lastYear: number;
  organs: string[];
}

export function ContractsSection({
  contracts,
  contractCount,
  totalContractPages,
  entityIdentifier,
  firstYear,
  lastYear,
  organs,
}: ContractsSectionProps) {
  if (contractCount === 0 && contracts.length === 0) return null;

  return (
    <Suspense fallback={null}>
      <ContractsSectionClient
        entityIdentifier={entityIdentifier}
        initialContracts={contracts}
        initialCount={contractCount}
        initialTotalPages={totalContractPages}
        firstYear={firstYear}
        lastYear={lastYear}
        organs={organs}
      />
    </Suspense>
  );
}
