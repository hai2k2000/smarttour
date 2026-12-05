export const OPPORTUNITY_STAGES = ['NEW', 'CONTACTED', 'QUOTED', 'NEGOTIATING', 'WON', 'LOST'] as const;

export type OpportunityStage = (typeof OPPORTUNITY_STAGES)[number];
