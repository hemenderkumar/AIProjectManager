// Builds the deck input from a project detail, so every deck download (Idea Evaluation and
// Financial Forecast) uses the same data and the same polished template.
import type { getProjectDetail } from "./portfolio";
import { computeIdeaCost, type IdeaResearchData, type IdeaRecommendation } from "./ideaEvaluation";
import type { IdeaDeckInput } from "./ideaDeck";

type Detail = NonNullable<Awaited<ReturnType<typeof getProjectDetail>>>;
type Project = Detail["project"];

export function buildIdeaDeckInput(detail: Detail, projectOverride?: Project): IdeaDeckInput {
  const p = projectOverride ?? detail.project;
  return {
    name: p.name,
    problem: p.problemStatement, solution: p.proposedSolution, benefits: p.expectedBenefits,
    executiveSummary: p.businessCaseExecutiveSummary,
    feasibilityScore: p.feasibilityScore, recommendedTechnology: p.recommendedTechnology, feasibilityNotes: p.feasibilityNotes,
    infrastructure: p.buildInfrastructureNeeds ?? p.buildMaterialsList,
    marketAnalysis: p.marketAnalysis, competitiveDifferentiation: p.competitiveDifferentiation,
    swot: { strengths: p.swotStrengths, weaknesses: p.swotWeaknesses, opportunities: p.swotOpportunities, threats: p.swotThreats },
    roadmap: p.businessRoadmap,
    research: (p.ideaResearch ?? null) as IdeaResearchData | null,
    cost: computeIdeaCost({ items: detail.costItems, ...p }),
    ask: { decision: p.askDecisionNeeded, team: p.askTeam, timeline: p.askTimeline, ifApproved: p.askIfApproved, ifDeclined: p.askIfDeclined, funding: p.totalFundingRequired },
    recommendation: (p.ideaRecommendation ?? null) as IdeaRecommendation | null,
    market: { tam: p.marketSizeTam, sam: p.marketSizeSam, som: p.marketSizeSom, analysis: p.marketAnalysis, prediction: p.marketPrediction },
    unit: { price: p.quotedUnitPrice, materialCost: p.materialCostEstimate, monthlyVolume: p.targetMonthlyVolume, marginPercent: p.targetMarginPercent },
    plan: p.ideaPlan ?? null,
    costLines: detail.costItems.map((c) => ({ category: c.category, name: c.name, amount: c.amount, notes: c.notes })),
    generatedAt: new Date(),
  };
}
