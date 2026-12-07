import sampleHeatmap from '@/api/mock/sampleHeatmap.json';
import sampleTrip from '@/api/mock/sampleTrip.json';
import { RISK_RULES } from '@/api/mock/riskRules';
import type { HeatmapDTO, TripDTO } from '@/api/types';
import { mapTrip } from '@/mappers/tripMapper';

export const tripDto = sampleTrip as unknown as TripDTO;
export const heatmapDto = sampleHeatmap as unknown as HeatmapDTO;
export const rules = RISK_RULES;
export const trip = mapTrip(tripDto);
