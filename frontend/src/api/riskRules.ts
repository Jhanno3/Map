import { request, USE_MOCK_API } from '@/api/client';
import type { RiskRulesDTO } from '@/api/types';

export async function getRiskRules(): Promise<RiskRulesDTO> {
  if (USE_MOCK_API) return (await import('@/api/mock/riskRules')).RISK_RULES;
  return request<RiskRulesDTO>('/risk-rules');
}
