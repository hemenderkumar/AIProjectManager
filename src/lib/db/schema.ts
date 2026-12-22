import {
  pgTable,
  text,
  timestamp,
  integer,
  real,
  boolean,
  pgEnum,
  uniqueIndex,
  jsonb,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { IdeaResearchData, IdeaRecommendation, IdeaPlan } from "../ideaEvaluation";
import { relations } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

export const projectStageEnum = pgEnum("project_stage", [
  "INCEPTION",
  "IDEATION",
  "CHARTER",
  "EXECUTION",
  "CLOSING",
  "CLOSED",
]);

export const ragStatusEnum = pgEnum("rag_status", ["GREEN", "YELLOW", "RED"]);

// Ideation redesign: where an idea originates from changes how it should be brainstormed —
// a proactive opportunity needs value-case validation, a problem needs root-cause +
// solution-option comparison before anyone commits to a direction.
export const ideaTypeEnum = pgEnum("idea_type", ["OPPORTUNITY", "PROBLEM"]);

// Lightweight internal progress within the IDEATION stage itself (not a full workflow
// stage change) so an idea's status is visible without adding process overhead.
export const ideationStatusEnum = pgEnum("ideation_status", [
  "EXPLORING",
  "COMPARING_OPTIONS",
  "READY_FOR_CHARTER",
]);

// Gated Plan sequence: the Ideation + Charter tabs are merged into one "Plan" tab with 6
// sub-tabs, each locked until the previous one's gate is satisfied. Replaces the old
// free-form `stage` dropdown as the thing that actually drives progress — `stage` itself
// becomes computed from this instead of being directly editable (see project reads/writes
// in portfolio.ts). Existing projects already past IDEATION when this shipped are
// grandfathered straight to READY_FOR_EXECUTION rather than retroactively gated — see the
// backfill in add-ideation-gates.sql.
export const ideationSubStageEnum = pgEnum("ideation_sub_stage", [
  "IDEA_ALIGNMENT",
  "TECHNICAL_FEASIBILITY",
  "ARCHITECTURE_REVIEW",
  // Idea-evaluation deliverable inserted between Architecture and the PM-authorization
  // Charter: problem framing, business case narrative, SWOT, market analysis/prediction,
  // revenue projections, roadmap. Answers "should we do this and why" before Charter answers
  // "here's the scope/cost/plan to execute it." See BusinessCaseWorkspace.tsx.
  "BUSINESS_CASE",
  "CHARTER",
  "RESOURCING_DECISION",
  "READY_FOR_EXECUTION",
]);

// Unanimous approval gate for Idea & Alignment: everyone invited to weigh in on an idea
// must explicitly approve it (not just a majority, not just the PM) before it can advance
// to Technical Feasibility. Mirrors the SOW/deliverable approval pattern already in the
// app rather than a free-text "what the team decided" box.
export const ideaReviewDecisionEnum = pgEnum("idea_review_decision", [
  "PENDING",
  "APPROVED",
  "CHANGES_REQUESTED",
]);

// Set once, right after Charter approval, in the Resourcing Decision sub-tab: INTERNAL
// routes the PM to the existing Resources/skills-matching workflow, VENDOR auto-creates a
// draft RFP pre-filled from the charter. Delivery & Pricing (the ongoing tab, used
// throughout execution for adjusting role mix/pricing) is unaffected either way.
export const deliveryModeEnum = pgEnum("delivery_mode", ["INTERNAL", "VENDOR"]);

export const priorityEnum = pgEnum("priority", [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
]);

export const taskStatusEnum = pgEnum("task_status", [
  "TODO",
  "IN_PROGRESS",
  "BLOCKED",
  "DONE",
]);

// Who/what actually executes a task, suggested by AI at creation time (bulk project
// planning or the single-task "Draft with AI") and always editable by a human: "AI" for
// work Executa's AI can do directly (drafting, generating, analyzing), "INTERNAL" for work
// the delivery team must do themselves, "VENDOR" for work that needs an external
// vendor/contractor. Nullable -- existing tasks and anything created without a
// suggestion simply have no classification yet, not a wrong default.
export const taskExecutionSourceEnum = pgEnum("task_execution_source", ["AI", "INTERNAL", "VENDOR"]);

export const commTypeEnum = pgEnum("comm_type", [
  "MEETING",
  "EMAIL",
  "SLACK",
  "CALL",
  "WORKSHOP",
  "OTHER",
]);

export const riskStatusEnum = pgEnum("risk_status", [
  "OPEN",
  "MITIGATING",
  "CLOSED",
  "ACCEPTED",
]);

// Role hierarchy, by visibility scope (not just permission level):
// - ADMIN: platform-wide — sees and manages every organization and every project.
// - SUPER_USER: company-wide — tied to one organization, sees/manages all of that
//   organization's projects (a client-side program lead, or an internal account owner).
// - PM / CONTRIBUTOR / VIEWER: project-specific — see only the individual project(s)
//   they're added to as a member (via project_members), regardless of which organization
//   they belong to. This is what keeps one client's project invisible to another client's
//   users, and (just as importantly) keeps internal staff scoped to what they're staffed on.
export const userRoleEnum = pgEnum("user_role", [
  "ADMIN",
  "SUPER_USER",
  "PM",
  "CONTRIBUTOR",
  "VIEWER",
]);

export const issueStatusEnum = pgEnum("issue_status", ["OPEN", "IN_PROGRESS", "RESOLVED", "WONT_FIX"]);

export const statusRequestStatusEnum = pgEnum("status_request_status", [
  "PENDING",
  "COMPLETED",
  "EXPIRED",
]);

// Self-service sign-up: anyone can submit one of these without a login, but nothing in
// `users` is created until an ADMIN approves it. "INDIVIDUAL" gets a personal organization
// auto-created on approval (see approve route) so they read as a normal client-side user —
// never as internal staff — without needing a real company. "COMPANY_OWNER" gets a brand
// new organization + SUPER_USER on approval, mirroring the existing admin "New Company" flow.
export const registrationTypeEnum = pgEnum("registration_type", [
  "INDIVIDUAL",
  "COMPANY_OWNER",
]);

export const registrationStatusEnum = pgEnum("registration_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
]);

export const reportTypeEnum = pgEnum("report_type", [
  "WEEKLY_STATUS",
  "STEERING_COMMITTEE",
  // PRINCE2-style reports (see lib/prince2.ts) -- only generatable when settings.terminologyMode
  // is "PRINCE2". Reuse the exact same generation infra (AI-drafted from the portfolio
  // summary, saved to `reports`, emailed to leadership) as the two report types above; only
  // the system prompt and section headings differ.
  "PRINCE2_HIGHLIGHT",
  "PRINCE2_END_STAGE",
]);

// Whether the app's existing artifacts (Charter, Business Case, gate approvals, steering
// committee reports) are labeled with their plain-English names or their PRINCE2 equivalents
// (Project Initiation Documentation, Business Case, Stage Boundary, Project Board Highlight
// Report). This does NOT add PRINCE2 process (no new gates, no new approval logic) -- it's a
// display-layer relabeling plus two additional PRINCE2-named report types, reusing everything
// that already exists. See lib/prince2.ts for the label map. Single org-wide dial, same
// pattern as pmoGovernanceModel below.
export const terminologyModeEnum = pgEnum("terminology_mode", [
  "STANDARD",
  "PRINCE2",
]);

// The 4 standard PMO governance models (Gartner/PMI framing, also the categories in the "How
// to Setup a PMO" reference this feature was modeled from): each one trades PM autonomy for
// central control. This is a single org-wide dial, not per-project or per-client -- it
// describes how *our own delivery organization* runs its own Ideation gates (see
// lib/pmoGovernance.ts for what each level actually requires), not something client
// organizations configure for themselves.
export const pmoGovernanceModelEnum = pgEnum("pmo_governance_model", [
  "SUPPORTIVE", // lightest touch: the assigned PM/team can self-approve every gate
  "CONTROLLING", // PMO sets and checks standards: gate approvals need PM tier or above
  "DIRECTIVE", // PMO directly manages projects: gate approvals need SUPER_USER (company owner) or above
  "ENTERPRISE", // fully centralized, portfolio-wide governance: gate approvals need ADMIN
]);

export const reportCadenceEnum = pgEnum("report_cadence", [
  "WEEKLY",
  "BIWEEKLY",
  "MONTHLY",
  "MANUAL",
]);

export const costItemCategoryEnum = pgEnum("cost_item_category", [
  "MATERIAL",
  "IMPLEMENTATION",
  "ONGOING_SUPPORT",
  "LABOR",
]);

// What kind of thing an idea actually is -- drives whether Feasibility/Architecture ask
// software-shaped questions (tech stack, system architecture) or build-shaped ones
// (materials, infrastructure, sourcing, a process-flow diagram). hasSoftwareComponent is a
// separate flag rather than a 5th category, because plenty of real ideas are hybrid (a
// physical product with a companion app) and forcing a single bucket would misfit those --
// see the 3D-printed-shoe example. Nullable: existing projects predate this field and are
// left unset rather than guessed at.
export const ideaCategoryEnum = pgEnum("idea_category", [
  "SOFTWARE",
  "HARDWARE_PHYSICAL",
  "SERVICE",
  "OTHER",
]);

export const invoiceStatusEnum = pgEnum("invoice_status", [
  "PENDING",
  "PAID",
  "OVERDUE",
  "DISPUTED",
]);

// Delivery model: how work is sourced (who does it, from where) and how it's priced.
// Rates are org-wide reference data (rate_cards), editable from the Resources page —
// never hardcoded — so they can change as the business's cost structure changes.
export const sourcingTypeEnum = pgEnum("sourcing_type", [
  "ONSITE",
  "OFFSHORE",
  "CONTRACTOR",
]);

export const pricingModelEnum = pgEnum("pricing_model", [
  "FIXED_BID",
  "TIME_AND_MATERIALS",
  "HYBRID",
]);

// How the project is executed day-to-day: a single sequential stage-gate pass (Waterfall),
// iterative sprints (Scrum), or a mix (e.g. stage-gated phases with sprint execution inside
// each phase).
export const executionMethodologyEnum = pgEnum("execution_methodology", [
  "WATERFALL",
  "SCRUM",
  "HYBRID",
]);

// Enterprise-architect sign-off on the AI's recommended technology/architecture direction,
// before an idea is allowed to move into charter drafting.
export const technicalReviewStatusEnum = pgEnum("technical_review_status", [
  "PENDING",
  "APPROVED",
  "CHANGES_REQUESTED",
]);

export const sprintStatusEnum = pgEnum("sprint_status", [
  "PLANNED",
  "ACTIVE",
  "COMPLETED",
]);

export const rfpStatusEnum = pgEnum("rfp_status", [
  "DRAFT",
  "PUBLISHED",
  "EVALUATING",
  "AWARDED",
  "CLOSED",
]);

export const vendorResponseStatusEnum = pgEnum("vendor_response_status", [
  "INVITED",
  "VIEWED",
  "SUBMITTED",
  "DECLINED",
]);

const cuid = () => text("id").primaryKey().$defaultFn(() => createId());

export const projects = pgTable("projects", {
  id: cuid(),
  name: text("name").notNull(),
  // Which client company this project is for. Null means "internal-only" — visible to
  // ADMIN and to whichever staff are added as project members, but no organization's
  // SUPER_USER will see it since it isn't tied to their company.
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "set null" }),
  description: text("description"),
  sponsor: text("sponsor"),
  // Structured sponsor mapping: when set, this is the source of truth and `sponsor` above
  // is kept as a denormalized copy of the stakeholder's name so every existing consumer
  // (AI prompts, charter/report exports) that already reads the plain `sponsor` text field
  // keeps working unchanged. Null for internal-only projects (stakeholders are org-scoped)
  // or organizations that haven't set up a stakeholder directory yet.
  sponsorStakeholderId: text("sponsor_stakeholder_id").references((): AnyPgColumn => stakeholders.id, { onDelete: "set null" }),
  projectManager: text("project_manager"),
  stage: projectStageEnum("stage").notNull().default("INCEPTION"),
  priority: priorityEnum("priority").notNull().default("MEDIUM"),
  ragStatus: ragStatusEnum("rag_status").notNull().default("GREEN"),
  country: text("country"),
  stateProvince: text("state_province"),
  program: text("program"),
  startDate: timestamp("start_date"),
  targetEndDate: timestamp("target_end_date"),
  actualEndDate: timestamp("actual_end_date"),
  budgetPlanned: real("budget_planned").default(0),
  // Charter-level, editable/AI-draftable rough estimate of one-time material/license/hardware
  // cost — distinct from the itemized `costItems` rows the Tasks-tab plan wizard produces
  // (those stay the detailed breakdown; this is the single top-line figure the Charter's own
  // Cost Summary shows and lets someone override directly, same idea as budgetPlanned already
  // being both auto-computed and manually editable).
  materialCostEstimate: real("material_cost_estimate"),
  budgetActual: real("budget_actual").default(0),
  percentComplete: integer("percent_complete").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),

  // Ideation
  problemStatement: text("problem_statement"),
  proposedSolution: text("proposed_solution"),
  expectedBenefits: text("expected_benefits"),
  ideationNotes: text("ideation_notes"),
  ideationAlignment: text("ideation_alignment"),
  ideaType: ideaTypeEnum("idea_type"),
  ideationStatus: ideationStatusEnum("ideation_status").notNull().default("EXPLORING"),
  // What kind of thing this idea is (see ideaCategoryEnum above) -- set at Idea & Alignment,
  // drives category-aware Feasibility/Architecture below.
  ideaCategory: ideaCategoryEnum("idea_category"),
  hasSoftwareComponent: boolean("has_software_component").notNull().default(false),

  // Drives which Plan sub-tab is unlocked — see ideationSubStageEnum above. `stage` is
  // derived from this (see stageForSubStage() in lib/portfolio.ts) rather than PM-editable.
  ideationSubStage: ideationSubStageEnum("ideation_sub_stage").notNull().default("IDEA_ALIGNMENT"),
  // Stamped the moment every invited idea_reviewers row reaches APPROVED (see
  // api/projects/[id]/idea-reviewers) — the record of when the group actually aligned,
  // distinct from ideationAlignment's free-text summary of what was decided.
  ideaConfirmedAt: timestamp("idea_confirmed_at"),

  // Technical evaluation & feasibility (Plan sub-tab 2)
  feasibilityScore: integer("feasibility_score"),
  feasibilityNotes: text("feasibility_notes"),
  // What the team is actually running today — filled in by hand, or by AI (defaulting to
  // "assume a typical current stack for this kind of problem") when left blank at the time
  // feasibility is confirmed. Distinct from recommendedTechnology below, which is the
  // proposed *future* state.
  currentTechLandscape: text("current_tech_landscape"),
  // Populated instead of/alongside the tech-stack fields below when ideaCategory is
  // HARDWARE_PHYSICAL (or OTHER, sourcing-relevant): a materials/components list,
  // infrastructure needs, and typical sourcing categories -- never fabricated specific
  // vendor names or prices, same discipline as the rest of this feasibility pass.
  buildMaterialsList: text("build_materials_list"),
  buildInfrastructureNeeds: text("build_infrastructure_needs"),
  buildSourcingNotes: text("build_sourcing_notes"),

  // Architecture approval (Plan sub-tab 3) — separate from the Technical Feasibility
  // review above: feasibility confirms the direction is sound, this confirms the specific
  // diagram/design is sound. An "architect" role isn't modeled separately from PM/ADMIN
  // today, so this reuses the same PM+ gate as every other approval stamp in the app.
  architectureProsCons: text("architecture_pros_cons"),
  architectureApprovedBy: text("architecture_approved_by"),
  architectureApprovedAt: timestamp("architecture_approved_at"),
  architectureReviewNotes: text("architecture_review_notes"),

  // Resourcing decision (Plan sub-tab 5, right after Charter is approved) — INTERNAL routes
  // into the existing Resources/skills-matching workflow, VENDOR auto-creates a draft RFP.
  deliveryMode: deliveryModeEnum("delivery_mode"),
  deliveryModeDecidedBy: text("delivery_mode_decided_by"),
  deliveryModeDecidedAt: timestamp("delivery_mode_decided_at"),

  // Ideation -> Execution approval gate (Ideation step 5)
  stageApprovedBy: text("stage_approved_by"),
  stageApprovedAt: timestamp("stage_approved_at"),

  // Charter
  // A short, sponsor/executive-facing readout distinct from the detailed sections below it —
  // AI-drafted alongside the rest in generate-charter, but written to stand alone (someone
  // should be able to read just this and understand the ask, without the full document).
  executiveSummary: text("executive_summary"),
  businessCase: text("business_case"),
  objectives: text("objectives"),
  scopeInScope: text("scope_in_scope"),
  scopeOutOfScope: text("scope_out_of_scope"),
  deliverables: text("deliverables"),
  successCriteria: text("success_criteria"),
  stakeholders: text("stakeholders"),
  assumptionsRisks: text("assumptions_risks"),
  risks: text("risks"),
  totalFundingRequired: real("total_funding_required"),
  integratedSystems: text("integrated_systems"),
  highLevelArchitecture: text("high_level_architecture"),
  roiExpected: text("roi_expected"),
  charterApprovedBy: text("charter_approved_by"),
  charterApprovedAt: timestamp("charter_approved_at"),

  // Cost estimation
  contingencyPercent: real("contingency_percent").default(10),
  ongoingSupportMonthlyCost: real("ongoing_support_monthly_cost"),
  ongoingSupportPlan: text("ongoing_support_plan"),
  // Labor cost mirrors materialCostEstimate/budgetPlanned/ongoingSupportMonthlyCost: a
  // live-synced top-line total of that category's cost_items rows (category LABOR),
  // never a separately-typed number. See CharterTab's syncCostTotals.
  laborCostEstimate: real("labor_cost_estimate"),
  // Unit economics (Charter Cost Summary): what this is quoted/sold at, the margin target
  // it's being priced against, and the volume assumption the Staffing & Margin recommendation
  // uses to convert a headcount plan into a cost-per-unit. All optional/PM-set -- there's no
  // AI guess for what a business decides to charge or expects to sell.
  quotedUnitPrice: real("quoted_unit_price"),
  targetMarginPercent: real("target_margin_percent"),
  targetMonthlyVolume: real("target_monthly_volume"),
  // AI-generated, review-then-save (same pattern as technicalRecommendationRationale):
  // insource vs. outsource per material/component, and a staffing plan priced via Rate
  // Cards and checked against targetMarginPercent at targetMonthlyVolume.
  sourcingRecommendation: text("sourcing_recommendation"),
  staffingMarginRecommendation: text("staffing_margin_recommendation"),

  // Delivery model & pricing (Delivery & Pricing tab)
  pricingModel: pricingModelEnum("pricing_model"),
  fixedBidPrice: real("fixed_bid_price"),
  deliveryRationale: text("delivery_rationale"),
  deliveryRecommendedAt: timestamp("delivery_recommended_at"),
  executionMethodology: executionMethodologyEnum("execution_methodology").notNull().default("WATERFALL"),

  // Kanban WIP limits per sprint-board status column (e.g. {"IN_PROGRESS": 5, "BLOCKED": 2}).
  // Keyed by the same taskStatusEnum values as the board columns; a status absent from the
  // object (or the whole object being null) means "no limit set" for that column. Optional --
  // most projects won't set these, so the board works identically to before until someone does.
  wipLimits: jsonb("wip_limits").$type<Record<string, number> | null>(),

  // Technical recommendation & Enterprise Architect review (Ideation, before Charter)
  recommendedTechnology: text("recommended_technology"),
  technicalRecommendationRationale: text("technical_recommendation_rationale"),
  technicalReviewStatus: technicalReviewStatusEnum("technical_review_status"),
  technicalReviewedBy: text("technical_reviewed_by"),
  technicalReviewedAt: timestamp("technical_reviewed_at"),
  technicalReviewNotes: text("technical_review_notes"),

  // Charter additions
  highLevelRequirements: text("high_level_requirements"),
  architectureDiagram: text("architecture_diagram"), // Mermaid diagram syntax
  internalSupportNeeds: text("internal_support_needs"),

  // Business Case (Plan sub-tab, between Architecture and Charter, displayed to users as
  // "Financial Forecast & Projections") — the investor/funding-committee-facing deliverable:
  // is this worth doing, and why. `businessCase` (the narrative, above under Charter) and
  // `problemStatement` (under Ideation) are reused here as this document's own opening
  // sections rather than duplicated, since they're the same concept; SWOT, market
  // analysis/prediction, revenue projections, and roadmap are new. Never fabricated specific
  // real competitor names or invented market-size figures unless the user supplied research —
  // same discipline as sourcingRecommendation/staffingMarginRecommendation.
  swotStrengths: text("swot_strengths"),
  swotWeaknesses: text("swot_weaknesses"),
  swotOpportunities: text("swot_opportunities"),
  swotThreats: text("swot_threats"),
  marketAnalysis: text("market_analysis"),
  marketPrediction: text("market_prediction"),
  revenueProjections: text("revenue_projections"),
  businessRoadmap: text("business_roadmap"),
  businessCaseApprovedBy: text("business_case_approved_by"),
  businessCaseApprovedAt: timestamp("business_case_approved_at"),
  // Investor-pitch additions: a synthesized top-of-deck summary, quantified market sizing
  // (PM-entered — AI never invents these, same discipline as above), and explicit
  // competitive differentiation, so the deck actually argues the case rather than just
  // describing the idea. marketSizeTam/Sam/Som are annual dollar figures — real, not integer,
  // to match every other dollar field on this table (quotedUnitPrice, totalFundingRequired,
  // materialCostEstimate) and because TAM routinely exceeds the ~2.1B ceiling of a Postgres
  // integer column.
  // businessCaseExecutiveSummary is deliberately its own column, distinct from
  // projects.executiveSummary above (that one is the Charter's own executive summary, a
  // different document with a different audience/purpose — reusing it would let editing one
  // silently overwrite the other).
  businessCaseExecutiveSummary: text("business_case_executive_summary"),
  marketSizeTam: real("market_size_tam"),
  marketSizeSam: real("market_size_sam"),
  marketSizeSom: real("market_size_som"),
  // Directional split of the TAM above across Global/USA/other regions — unlike TAM/SAM/SOM
  // themselves, this one IS AI-draftable (see businessCaseDraft.ts): it's a reasoned estimate
  // of how a given total breaks down geographically, not a claim of researched fact, so it
  // carries an explicit "estimate — review before sharing" framing everywhere it's shown
  // (edit form, preview, deck) rather than being presented as PM-verified like TAM/SAM/SOM.
  // Free text, one "Region: $Amount — rationale" line per region, same tolerant shape as
  // sourcingRecommendation below so it works for any idea's own relevant regions.
  marketSizeByRegion: text("market_size_by_region"),
  competitiveDifferentiation: text("competitive_differentiation"),

  // Idea Evaluation hub: the single outcome of the idea phase. "The ask" is what the sponsor is
  // being asked to decide/approve (the money itself is totalFundingRequired above, so the ask
  // isn't duplicated); research is AI web research with cited sources (see lib/ideaResearch.ts);
  // the decision is the sponsor's go / park / stop on the finished evaluation.
  askDecisionNeeded: text("ask_decision_needed"),
  askTeam: text("ask_team"),
  askTimeline: text("ask_timeline"),
  askIfApproved: text("ask_if_approved"),
  askIfDeclined: text("ask_if_declined"),
  ideaResearch: jsonb("idea_research").$type<IdeaResearchData | null>(),
  ideaResearchedAt: timestamp("idea_researched_at"),
  ideaRecommendation: jsonb("idea_recommendation").$type<IdeaRecommendation | null>(),
  ideaPlan: jsonb("idea_plan").$type<IdeaPlan | null>(),
  ideaDecision: text("idea_decision"), // GO | PARK | STOP
  ideaDecisionNote: text("idea_decision_note"),
  ideaDecidedBy: text("idea_decided_by"),
  ideaDecidedAt: timestamp("idea_decided_at"),

  // Integrations (#263). Both opt-in and off by default; either can be cleared independently
  // of the other. slackWebhookUrl is a plain incoming-webhook URL (no OAuth flow -- the
  // fastest thing that actually posts messages); icsToken is the opaque lookup key for the
  // public read-only calendar feed (see /calendar/[token]/feed.ics), regenerable/revocable
  // without touching the Slack setting.
  slackWebhookUrl: text("slack_webhook_url"),
  icsToken: text("ics_token").unique(),
});

export const resources = pgTable("resources", {
  id: cuid(),
  name: text("name").notNull(),
  role: text("role"),
  email: text("email"),
  capacityHoursPerWk: real("capacity_hours_per_wk").default(40),
  costPerHour: real("cost_per_hour").default(0),
  skills: text("skills").array(),
  experienceYears: real("experience_years"),
  sourcingType: sourcingTypeEnum("sourcing_type"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Reference rates by role + sourcing type (Onsite / Offshore / Contractor). Scoped by
// organizationId: null = Executa's own internal default list (used for internal/Executa-run
// projects, and as a fallback wherever a client company hasn't set its own rates yet);
// non-null = that specific client company's own rates, visible/editable only to their
// SUPER_USER and to ADMIN — never to another company, and never to a project-scoped user
// (PM/CONTRIBUTOR/VIEWER), including a self-registered "individual" account. This is what
// makes support and project-execution rates changeable in one place instead of being
// hardcoded — the Delivery & Pricing tab and Support Cost Estimator both read from here.
export const rateCards = pgTable(
  "rate_cards",
  {
    id: cuid(),
    organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    sourcingType: sourcingTypeEnum("sourcing_type").notNull().default("ONSITE"),
    hourlyRate: real("hourly_rate").notNull().default(0),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("rate_card_org_role_sourcing_uq").on(t.organizationId, t.role, t.sourcingType),
  })
);

// Skill -> role mapping used by the skill capacity forecast (lib/forecast.ts's
// computeSkillCapacityForecast) to price an uncovered skill gap against a real rate-card role
// rather than treating the skill name itself as a role. Global/company-wide (not org-scoped
// like rateCards) since "React maps to Frontend Engineer" is a taxonomy fact, not something
// that differs per client. One role per skill; when a skill has no row here, the forecast
// falls back to inferring a role from matched resources' own `role` field, and only falls
// through to the raw skill name (today's approximate behavior) when neither is available.
export const skillRoleMap = pgTable(
  "skill_role_map",
  {
    id: cuid(),
    skill: text("skill").notNull(),
    role: text("role").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("skill_role_map_skill_uq").on(t.skill),
  })
);

export const hiringRequisitionStatusEnum = pgEnum("hiring_requisition_status", [
  "OPEN",
  "INTERVIEWING",
  "OFFER_EXTENDED",
  "FILLED",
  "CANCELLED",
]);

// A forward-looking staffing action, not just a report of a gap -- distinct from the Skill
// Capacity Forecast (lib/forecast.ts), which only tells you a gap exists today. Opening a
// requisition is "doing something about it": someone is actively being sourced for a skill,
// so the headcount forecast can (in a future pass) net planned reqs out against the raw gap
// instead of double-counting work already in motion. Deliberately not tied to a single
// project -- capacity is a shared roster resource, same reasoning as the proportional
// attribution comment on computeSkillForecastByProject in lib/forecast.ts. Internal-only
// (same requireInternal gate as the Resources roster itself), since it names a hiring plan
// for Executa's own team, not a client-visible record.
export const hiringRequisitions = pgTable("hiring_requisitions", {
  id: cuid(),
  skill: text("skill").notNull(),
  role: text("role"), // resolved role at creation time (e.g. from skillRoleMap) -- editable after
  targetHeadcount: integer("target_headcount").notNull().default(1),
  sourcingType: sourcingTypeEnum("sourcing_type"),
  status: hiringRequisitionStatusEnum("status").notNull().default("OPEN"),
  targetStartDate: timestamp("target_start_date"),
  notes: text("notes"),
  createdBy: text("created_by").notNull(), // snapshot of the creating user's name
  createdAt: timestamp("created_at").notNull().defaultNow(),
  // Set once a requisition moves to FILLED -- links the plan to the actual person who closed
  // the gap, so "did this hire actually happen" stays answerable later.
  filledByResourceId: text("filled_by_resource_id").references(() => resources.id, { onDelete: "set null" }),
  filledAt: timestamp("filled_at"),
});

// Daily snapshot of the Feature 3 EAC forecast for one project, captured opportunistically
// (see /api/forecast/eac's route -- it upserts one row per project per day whenever anyone
// loads the Execution page) rather than on a cron, so this table self-populates from normal
// usage with no scheduler dependency. This is what makes the forecast accuracy tracker
// possible: once a project closes, its stored snapshots' `eac` values can be compared against
// the project's actual final cost to see how far off the forecast was, and how that error
// shrank (or didn't) as more progress got logged.
export const eacSnapshots = pgTable(
  "eac_snapshots",
  {
    id: cuid(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    snapshotDate: text("snapshot_date").notNull(), // YYYY-MM-DD, one row per project per day
    eac: real("eac"), // null on days the forecast had insufficient data to compute one
    actualCostToDate: real("actual_cost_to_date").notNull(),
    physicalPercentComplete: real("physical_percent_complete"),
    budgetPlanned: real("budget_planned").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("eac_snapshot_project_date_uq").on(t.projectId, t.snapshotDate),
  })
);

export const projectResources = pgTable(
  "project_resources",
  {
    id: cuid(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "cascade" }),
    allocationPercent: integer("allocation_percent").notNull().default(100),
  },
  (t) => ({
    uq: uniqueIndex("project_resource_uq").on(t.projectId, t.resourceId),
  })
);

export const tasks = pgTable("tasks", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  status: taskStatusEnum("status").notNull().default("TODO"),
  priority: priorityEnum("priority").notNull().default("MEDIUM"),
  assigneeId: text("assignee_id").references(() => resources.id),
  startDate: timestamp("start_date"),
  dueDate: timestamp("due_date"),
  completedAt: timestamp("completed_at"),
  // Set once, the first time status transitions to IN_PROGRESS (mirrors the completedAt
  // auto-set-on-DONE pattern in the task PATCH route). Used as the cycle-time start point --
  // there's no full status-history table, so this is the one extra timestamp that makes
  // "time spent actively working the task" measurable without one. Never cleared once set,
  // even if the task later moves back to TODO/BLOCKED, so cycle time reflects first pickup.
  startedAt: timestamp("started_at"),
  estimateHours: real("estimate_hours").default(0),
  actualHours: real("actual_hours").default(0),
  requiredSkills: text("required_skills").array(),
  requiredExperienceYears: real("required_experience_years"),
  isAgentTask: boolean("is_agent_task").notNull().default(false),
  createdByAi: boolean("created_by_ai").notNull().default(false),
  executionSource: taskExecutionSourceEnum("execution_source"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),

  // SDLC phase (free text so it can flex across project types: Scoping, Requirements,
  // Design, Development, Testing, UAT, Deployment, Closure, or a research/physical-work
  // equivalent) and, for Scrum/Hybrid execution, sprint assignment + story points.
  phase: text("phase"),
  sprintId: text("sprint_id").references((): AnyPgColumn => sprints.id, { onDelete: "set null" }),
  storyPoints: real("story_points"),

  // Set once a VENDOR-classified task has been posted as a real ProjectRequesta marketplace
  // project via the cross-app bridge (see /api/projects/[id]/tasks/[taskId]/post-to-projectrequesta).
  // ProjectRequesta is now a fully separate app with its own database, so this can no longer be
  // a foreign key into pr_projects (that table doesn't exist in this database anymore) -- these
  // are just plain, unvalidated values: postedToMarketplaceProjectId is the id the bridge
  // endpoint's response returned (used only to build an external link to view it there), and
  // postedToMarketplaceAt shows "Posted to ProjectRequesta" instead of the action and prevents
  // posting the same task twice.
  postedToMarketplaceProjectId: text("posted_to_marketplace_project_id"),
  postedToMarketplaceAt: timestamp("posted_to_marketplace_at"),
});

// Task dependencies (#264): a directed "taskId depends on dependsOnTaskId" edge -- the Gantt/
// timeline view and the per-task Dependencies panel both read this the same way ("blocked by").
// Cycle prevention and project-scoping both happen at the API layer (see
// /api/projects/[id]/tasks/[taskId]/dependencies), not here -- a DB constraint can't express
// "no cycles across this graph."
export const taskDependencies = pgTable(
  "task_dependencies",
  {
    id: cuid(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    dependsOnTaskId: text("depends_on_task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("task_dependency_uq").on(t.taskId, t.dependsOnTaskId),
  })
);

// In-context task comments (#262). Deliberately plain (no threading/replies) -- a flat,
// chronological discussion per task, the same shape as most PM tools' task comment feeds.
// @mentions are parsed out of `body` at write time (see the comments POST route) against
// that project's projectMembers, and drive both a notifications row and a best-effort email.
export const taskComments = pgTable("task_comments", {
  id: cuid(),
  taskId: text("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  authorUserId: text("author_user_id").references(() => users.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A single, cross-feature in-app notification feed (#262) -- MENTION and COMMENT today,
// deliberately typed as an open-ended enum so a later feature (e.g. a due-date reminder)
// can add its own type without a new table. `link` is a relative app path the bell's
// dropdown navigates to on click; `readAt` null means unread. The daily digest cron reads
// this same table rather than keeping its own separate queue.
export const notificationTypeEnum = pgEnum("notification_type", ["MENTION", "COMMENT", "DIGEST", "AUTOMATION"]);

export const notifications = pgTable("notifications", {
  id: cuid(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  type: notificationTypeEnum("type").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  link: text("link"),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Iteration containers for Scrum/Hybrid execution. Kept separate from milestones (which
// are date-based delivery markers) — a sprint is a fixed-length work container tasks get
// assigned into, with its own goal and status.
export const sprints = pgTable("sprints", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  goal: text("goal"),
  startDate: timestamp("start_date"),
  endDate: timestamp("end_date"),
  status: sprintStatusEnum("status").notNull().default("PLANNED"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Daily Scrum log -- one entry per resource per day per sprint. Lightweight by design: three
// free-text fields (the classic three Daily Scrum questions), no workflow/approval, just a
// running log visible on the Sprint board for whichever sprint is selected.
export const standupEntries = pgTable("standup_entries", {
  id: cuid(),
  sprintId: text("sprint_id")
    .notNull()
    .references(() => sprints.id, { onDelete: "cascade" }),
  resourceId: text("resource_id").references(() => resources.id, { onDelete: "set null" }),
  date: timestamp("date").notNull().defaultNow(),
  yesterday: text("yesterday"),
  today: text("today"),
  blockers: text("blockers"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// One retrospective per sprint (enforced by the unique index below) -- three free-text fields
// (went well / to improve / action items) plus who last edited it, same "single evolving
// record, not a workflow" shape as the standup log above.
export const sprintRetrospectives = pgTable(
  "sprint_retrospectives",
  {
    id: cuid(),
    sprintId: text("sprint_id")
      .notNull()
      .references(() => sprints.id, { onDelete: "cascade" }),
    wentWell: text("went_well"),
    toImprove: text("to_improve"),
    actionItems: text("action_items"),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("sprint_retro_uq").on(t.sprintId),
  })
);

// One planning record per sprint -- captures the commitment made at Sprint Planning
// (plannedPoints, entered once when the sprint is planned) plus free-text notes, so it can
// later be compared against the velocity chart's "completed" points for that sprint (a basic
// commitment-reliability signal). Same "single evolving record" shape as the retro above.
export const sprintPlannings = pgTable(
  "sprint_plannings",
  {
    id: cuid(),
    sprintId: text("sprint_id")
      .notNull()
      .references(() => sprints.id, { onDelete: "cascade" }),
    plannedPoints: real("planned_points"),
    notes: text("notes"),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("sprint_planning_uq").on(t.sprintId),
  })
);

// One review record per sprint -- what was demoed and what stakeholders said, the two things
// a Sprint Review actually produces. Same shape again: single evolving record per sprint.
export const sprintReviews = pgTable(
  "sprint_reviews",
  {
    id: cuid(),
    sprintId: text("sprint_id")
      .notNull()
      .references(() => sprints.id, { onDelete: "cascade" }),
    demoNotes: text("demo_notes"),
    stakeholderFeedback: text("stakeholder_feedback"),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("sprint_review_uq").on(t.sprintId),
  })
);

export const statusUpdates = pgTable("status_updates", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  date: timestamp("date").notNull().defaultNow(),
  ragStatus: ragStatusEnum("rag_status").notNull().default("GREEN"),
  percentComplete: integer("percent_complete").notNull().default(0),
  summary: text("summary"),
  accomplishments: text("accomplishments"),
  upcoming: text("upcoming"),
  blockers: text("blockers"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const communicationLogs = pgTable("communication_logs", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  date: timestamp("date").notNull().defaultNow(),
  type: commTypeEnum("type").notNull().default("MEETING"),
  summary: text("summary"),
  participants: text("participants"),
  actionItems: text("action_items"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const riskItems = pgTable("risk_items", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  impact: priorityEnum("impact").notNull().default("MEDIUM"),
  likelihood: priorityEnum("likelihood").notNull().default("MEDIUM"),
  mitigation: text("mitigation"),
  owner: text("owner"),
  status: riskStatusEnum("status").notNull().default("OPEN"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const milestones = pgTable("milestones", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  dueDate: timestamp("due_date"),
  completedAt: timestamp("completed_at"),
  status: taskStatusEnum("status").notNull().default("TODO"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  // Set when this milestone came from an SOW's contractual milestone list (AI-drafted or
  // owner-added) rather than being added directly on the Milestones tab — lets a milestone
  // show up in both places (one shared list) instead of maintaining a separate SOW-only
  // milestones table.
  sowId: text("sow_id").references((): AnyPgColumn => sows.id, { onDelete: "cascade" }),
});

// Billing lifecycle of an organization's subscription. TRIALING is the default for every
// newly created org (see settings.trialDays); an org stays effectively "unblocked" while
// TRIALING and trialEndsAt is still in the future, or once ACTIVE via Stripe or an admin
// comp (organizations.billingCompedByAdmin) — see isOrgBillingBlocked() in lib/billing.ts.
export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "TRIALING",
  "ACTIVE",
  "PAST_DUE",
  "CANCELED",
]);

// A purchasable tier (e.g. "Starter", "Pro", "Enterprise"), admin-managed from
// Admin > Plans rather than hardcoded — so pricing/limits can change without a deploy.
// stripePriceId is null until an admin creates the matching Product/Price in the Stripe
// Dashboard and pastes the id in; a plan without one can't be subscribed to yet (still fine
// to show as "coming soon"). projectLimit/seatLimit are soft caps read by the UI to nudge
// upgrades — null means unlimited. Actual entitlement enforcement is just the trial/billing
// gate (isOrgBillingBlocked); limits here are informational, not hard-enforced per-object
// quotas, to avoid a second, harder-to-reason-about gating system on top of the first.
export const plans = pgTable("plans", {
  id: cuid(),
  name: text("name").notNull(),
  description: text("description"),
  stripePriceId: text("stripe_price_id"),
  priceCents: integer("price_cents"),
  billingInterval: text("billing_interval").notNull().default("month"), // "month" | "year"
  // "flat" = one price for the whole org, quantity 1 at checkout. "per_seat" = price is
  // per user; checkout quantity is the org's active user count (see billing.ts), and
  // volume/bulk discounts for larger teams are configured on the Stripe Price itself
  // (Stripe's native "Graduated"/"Volume" pricing schemes) -- nothing extra to build here,
  // the checkout just needs to pass quantity instead of always 1.
  billingModel: text("billing_model").notNull().default("flat"), // "flat" | "per_seat"
  projectLimit: integer("project_limit"),
  seatLimit: integer("seat_limit"),
  // Which optional lifecycle modules an org on this plan can use, beyond the always-on core
  // (Dashboard, Projects, project detail tabs, Templates, AI Assistant, My Organization,
  // Billing). Null = every module enabled -- the backward-compatible default so existing
  // plans (created before this column existed) don't suddenly hide anything. See
  // MODULE_REGISTRY in lib/modules.ts for the fixed set of togglable keys and where each is
  // enforced (Sidebar nav + the page itself, not just the nav).
  enabledModules: jsonb("enabled_modules").$type<string[] | null>(),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A client company (tenant). Internal staff (your own team) have organizationId = null on
// their user row and are not "in" any organization; every client-side user belongs to
// exactly one. Every project optionally belongs to one organization (the client it's for).
export const organizations = pgTable("organizations", {
  id: cuid(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),

  // Data export & deletion self-service (Request -> Admin confirms flow): a SUPER_USER
  // requests deletion of their own organization's data; nothing is actually deleted until
  // an ADMIN reviews and confirms (or dismisses) the request. Null/null means no pending
  // request.
  deletionRequestedAt: timestamp("deletion_requested_at"),
  deletionRequestedBy: text("deletion_requested_by"), // snapshot of requester's name/email

  // Soft enable/disable (distinct from deletion): an ADMIN can temporarily hide a company --
  // e.g. a lapsed contract or a company created for testing -- without destroying its
  // projects/users/history the way DELETE does. Disabled companies still show in the admin
  // list (so they can be re-enabled) but are excluded from org-picker dropdowns elsewhere.
  isActive: boolean("is_active").notNull().default(true),

  // Billing. Stamped at org-creation time from settings.trialDays (see the three insert sites:
  // /api/auth/register, /api/admin/registrations/[id]/approve, /api/admin/organizations) --
  // every org, individual or company, gets a trial the same way. isOrgBillingBlocked() in
  // lib/billing.ts is the single source of truth for "is this org locked out"; everything else
  // here just feeds that decision.
  trialEndsAt: timestamp("trial_ends_at"),
  subscriptionStatus: subscriptionStatusEnum("subscription_status").notNull().default("TRIALING"),
  planId: text("plan_id").references(() => plans.id, { onDelete: "set null" }),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  // Admin manual override ("hard lock but can be unlocked by admin") -- independent of Stripe.
  // isOrgBillingBlocked() treats this the same as a real ACTIVE subscription. Kept as its own
  // flag (rather than just setting subscriptionStatus="ACTIVE") so the admin UI can still show
  // "(comped)" and distinguish a real payer from a manual grant.
  billingCompedByAdmin: boolean("billing_comped_by_admin").notNull().default(false),

  // Self-service white-label branding (SUPER_USER-managed, see PATCH /api/organization).
  // logoDataUrl is stored inline as a base64 data: URI -- same "no external object storage
  // needed" tradeoff already made for scDeliverables.signedDocumentData, and a logo is even
  // smaller than a signed contract. brandColor is a single hex string; [data-theme="custom"]
  // in globals.css derives a full --accent-50..900 ramp from it via color-mix(), the same
  // indirection every named theme already goes through. Neither field forces itself onto a
  // member's session -- see getBrandingContext() in lib/auth.ts -- it only makes a 7th
  // "Custom" swatch available in that org's ThemeSwitcher; existing personal theme choices
  // are never silently overridden.
  logoDataUrl: text("logo_data_url"),
  brandColor: text("brand_color"),

  // White-label (client portal): what clients see instead of "Executa". brandDisplayName
  // falls back to `name`. loginSlug powers a branded sign-in page at /login?org=<slug>.
  // hidePoweredBy removes the "Powered by Executa" footer. emailFromName brands outbound
  // notification emails ("<name> via Executa" style sender display name).
  brandDisplayName: text("brand_display_name"),
  loginSlug: text("login_slug").unique(),
  loginTagline: text("login_tagline"),
  hidePoweredBy: boolean("hide_powered_by").notNull().default(false),
  emailFromName: text("email_from_name"),
  emailReplyTo: text("email_reply_to"),

  // Stripe Connect (client invoice payments): the consulting company's OWN connected
  // account -- client card/ACH payments settle straight to it, never through Executa's
  // balance. stripeConnectReady flips true once Stripe reports charges_enabled.
  stripeConnectAccountId: text("stripe_connect_account_id"),
  stripeConnectReady: boolean("stripe_connect_ready").notNull().default(false),

  // Optional per-organization incident SLA override: { CRITICAL: { ack, resolve }, ... } in
  // minutes. Null = use the built-in defaults in lib/incidentSla.ts.
  slaTargets: jsonb("sla_targets"),

  // AI governance switch: ON | AUTO_PAUSED | ALL_PAUSED (see lib/aiGovernance.ts).
  aiMode: text("ai_mode").notNull().default("ON"),
});

// Who a promo code is meant for, distinct from who *can technically* redeem it (Stripe itself
// enforces the actual restriction -- see lib/promo.ts):
//   SPECIFIC_ORG  -- one named organization (a hand-picked prospect like eWorkConnections). The
//                    Stripe promotion code is created with `customer` set to that org's Stripe
//                    Customer, so Stripe itself refuses redemption by anyone else. Auto-applied
//                    at checkout -- the org never has to type a code.
//   GROUP         -- a shared code for a defined cohort (e.g. "Beta partners", "Q1 pilot
//                    orgs"). Nothing in Stripe distinguishes "group" from "generic" -- this is
//                    enforced by distribution + maxRedemptions, same as any real-world group
//                    coupon. groupLabel is purely descriptive for the admin list.
//   GENERIC       -- a public code meant to be shared anywhere (social media, a landing page).
//                    Relies entirely on maxRedemptions/expiresAt for containment.
export const promoScopeEnum = pgEnum("promo_scope", ["SPECIFIC_ORG", "GROUP", "GENERIC"]);

// Maps 1:1 to a Stripe Coupon's `duration`: ONCE applies to the customer's first invoice only,
// FOREVER applies for the life of the subscription, REPEATING applies for exactly
// durationInMonths invoices. Most acquisition promos should be ONCE or a short REPEATING
// window -- FOREVER is available for a rare "lifetime deal" case but isn't the default.
export const promoDurationEnum = pgEnum("promo_duration", ["ONCE", "REPEATING", "FOREVER"]);

// A discount an admin can generate and hand out -- backed by a real Stripe Coupon +
// Promotion Code (see lib/promo.ts createPromoCode) so Stripe is the actual source of truth
// for "is this code still valid, and how many times has it been used." This table exists
// alongside Stripe for two things Stripe doesn't give us for free: our own admin list/audit
// trail, and the SPECIFIC_ORG auto-apply-at-checkout flow (billing.ts looks this table up by
// targetOrganizationId, not by asking Stripe "which coupons does this customer have").
export const promoCodes = pgTable("promo_codes", {
  id: cuid(),
  // Always stored upper-cased (see normalizePromoCode in lib/promo.ts) -- this is also the
  // literal string Stripe's Promotion Code is created with, so what the admin sees here is
  // exactly what someone would type into Stripe Checkout's "Add promotion code" field.
  code: text("code").notNull().unique(),
  percentOff: integer("percent_off").notNull(), // 10-100, enforced in lib/promo.ts
  scope: promoScopeEnum("scope").notNull(),
  duration: promoDurationEnum("duration").notNull().default("ONCE"),
  durationInMonths: integer("duration_in_months"), // only meaningful when duration = REPEATING
  // SPECIFIC_ORG only. Nullable rather than a separate table since only one scope needs it.
  targetOrganizationId: text("target_organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  // GROUP only, purely descriptive (e.g. "Beta partners", "Consulting-firm pilot") -- shown in
  // the admin list so a shared code's intent isn't lost once it's out in the world.
  groupLabel: text("group_label"),
  maxRedemptions: integer("max_redemptions"), // null = unlimited (only sane for SPECIFIC_ORG)
  redemptionCount: integer("redemption_count").notNull().default(0),
  expiresAt: timestamp("expires_at"),
  isActive: boolean("is_active").notNull().default(true),
  stripeCouponId: text("stripe_coupon_id"),
  stripePromotionCodeId: text("stripe_promotion_code_id"),
  createdBy: text("created_by"), // snapshot of the admin's name, same convention as organizations.deletionRequestedBy
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// One row per successful redemption -- written from the Stripe webhook (checkout.session.
// completed) once the discount is confirmed applied, not at promo-creation time. Gives the
// admin list a real "who actually used this" trail beyond the raw counter on promoCodes.
export const promoRedemptions = pgTable("promo_redemptions", {
  id: cuid(),
  promoCodeId: text("promo_code_id").notNull().references(() => promoCodes.id, { onDelete: "cascade" }),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "set null" }),
  organizationName: text("organization_name"), // snapshot -- survives the org being deleted later
  stripeCheckoutSessionId: text("stripe_checkout_session_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  // Financial snapshot at the moment of redemption, read straight from the Checkout Session
  // Stripe already computed rather than recalculated from percentOff * plan price -- avoids
  // drifting from reality if the plan's price or the coupon changes later. amountDiscountedCents
  // is session.total_details.amount_discount (what this redemption is worth); subscriptionAmount
  // Cents is session.amount_total (what the org's first invoice actually came to, post-discount).
  // See getPromoFinancialSummary() in lib/promo.ts for how these roll up into a report.
  amountDiscountedCents: integer("amount_discounted_cents"),
  subscriptionAmountCents: integer("subscription_amount_cents"),
  currency: text("currency"),
  planName: text("plan_name"), // snapshot -- survives the plan being renamed/deleted later
  redeemedAt: timestamp("redeemed_at").notNull().defaultNow(),
});

// Deliberately distinct from costItems/costItemCategoryEnum, which price out a *client's*
// project (Executa is the vendor billing them). This table is the mirror image: Executa's own
// operating expenses as a business -- payroll, contractors, infrastructure, tooling, and so on
// -- used only for internal profitability reporting (see lib/finance.ts getProfitability()).
// Recording an expense here never moves money; it's a manual ledger entry an ADMIN enters
// after paying someone through whatever real channel (payroll provider, bank transfer,
// invoice) they actually used -- Executa has no payment-execution capability of its own and
// isn't meant to gain one through this table.
export const businessExpenseCategoryEnum = pgEnum("business_expense_category", [
  "PAYROLL",
  "CONTRACTOR",
  "INFRASTRUCTURE",
  "TOOLING",
  "MARKETING",
  "LEGAL_AND_ADMIN",
  "OTHER",
]);

export const businessExpenses = pgTable("business_expenses", {
  id: cuid(),
  category: businessExpenseCategoryEnum("category").notNull(),
  payeeName: text("payee_name").notNull(), // e.g. an employee or contractor's name, or a vendor
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull().default("usd"),
  expenseDate: timestamp("expense_date").notNull(), // when it was actually paid/incurred, not created_at
  // A recurring entry (e.g. monthly payroll) is still one row per actual payment -- isRecurring
  // just flags "expect another one of these," it does not auto-generate future rows. Admins log
  // each payment as it happens, same as every other manually-entered record in this app.
  isRecurring: boolean("is_recurring").notNull().default(false),
  notes: text("notes"),
  createdBy: text("created_by"), // snapshot of the admin's name
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Enterprise SAML SSO, one identity provider per organization (v1 -- no multi-IdP support).
// SUPER_USER-managed from My Organization; see lib/sso.ts for how this drives the actual
// SP-initiated login flow. Executa acts only as the Service Provider (SP) side of SAML -- these
// fields describe the customer's IdP, not us.
export const ssoConfigurations = pgTable("sso_configurations", {
  id: cuid(),
  organizationId: text("organization_id")
    .notNull()
    .unique()
    .references(() => organizations.id, { onDelete: "cascade" }),
  isEnabled: boolean("is_enabled").notNull().default(false),
  // The work-email domain this org's employees sign in with (e.g. "acme.com") -- how the
  // "Sign in with SSO" flow on the login page finds which organization's IdP to redirect a
  // given email to (see /api/sso/discover). Also re-checked against the IdP's asserted NameID
  // at login time as a defense-in-depth guard against a misconfigured IdP.
  emailDomain: text("email_domain").notNull().unique(),
  idpEntityId: text("idp_entity_id").notNull(),
  idpSsoUrl: text("idp_sso_url").notNull(),
  // PEM-encoded X.509 certificate the IdP signs its SAMLResponse assertions with. This -- not
  // XML schema validation -- is the actual security boundary for the whole feature: whoever
  // holds the matching private key is trusted as "this org's IdP." See the samlify
  // wantAssertionsSigned setting in lib/sso.ts, which rejects any response that isn't signed
  // with this exact certificate.
  idpCertificate: text("idp_certificate").notNull(),
  // Role granted to a brand-new user the first time they sign in via this IdP (no existing
  // Executa account). Defaults to the least-privileged tier -- an org can raise a specific
  // person's role afterward from the team list like any other teammate.
  defaultRole: userRoleEnum("default_role").notNull().default("VIEWER"),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// A department/business unit within one client organization (e.g. "Finance", "Operations").
// Company-owner-managed (add/remove from the My Organization page) so a SUPER_USER can
// organize their own team and stakeholders without needing Executa support to do it for them.
export const divisions = pgTable(
  "divisions",
  {
    id: cuid(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("division_org_name_uq").on(t.organizationId, t.name),
  })
);

// A named business stakeholder at a client organization (not necessarily a Executa login —
// most project sponsors are executives who never touch the tool themselves). Structured
// so the same person can be picked as sponsor across multiple projects and carries their
// division with them, instead of re-typing a name as free text every time.
export const stakeholders = pgTable("stakeholders", {
  id: cuid(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  title: text("title"),
  email: text("email"),
  divisionId: text("division_id").references(() => divisions.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: cuid(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: userRoleEnum("role").notNull().default("VIEWER"),
  resourceId: text("resource_id").references(() => resources.id),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "set null" }),
  // Which division of their organization this teammate sits in — set by the company
  // owner from the My Organization team list. Null for internal staff (divisions are a
  // client-organization concept) and for client users not yet assigned one.
  divisionId: text("division_id").references(() => divisions.id, { onDelete: "set null" }),
  lastLoginAt: timestamp("last_login_at"),
  loginCount: integer("login_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  // Set when an admin rejects/disables this account after the fact — checked at login. Only
  // meaningful path today: an INDIVIDUAL self-registration is auto-provisioned with an
  // account immediately (see registrationRequests below), and an admin who later rejects
  // that request needs a way to actually revoke the login they already have.
  disabledAt: timestamp("disabled_at"),
  disabledReason: text("disabled_reason"),
  // Gates downloads/exports specifically (not login, not general app use) — see
  // isDownloadBlocked() in lib/auth.ts. Defaults to now() so every existing account and every
  // other account-creation path (admin-created users, company-owner approval, the seed admin)
  // is verified from the moment it's created; the one deliberate exception is the
  // auto-provisioned INDIVIDUAL self-registration path (see /api/auth/register), which
  // explicitly passes null here until an admin reviews it from Admin > Pending Registrations.
  verifiedAt: timestamp("verified_at").defaultNow(),
  // Account-level color theme (one of the ids in ThemeSwitcher.tsx / the [data-theme] blocks
  // in globals.css) — saved here rather than the browser's localStorage so it follows the
  // person to any device/browser they log into. The root layout reads this at request time
  // (see getCurrentTheme() in lib/auth.ts) and renders it straight onto <html> server-side,
  // so there's no flash-of-wrong-theme to guard against on load.
  theme: text("theme").notNull().default("indigo"),
  // Set when this person dismisses the "Getting Started" checklist on /home (either by
  // clicking its close control, or automatically once every item is complete -- see
  // getOnboardingChecklist() in lib/onboarding.ts). Null means "still show it if there's
  // anything left to do." Per-user rather than per-organization since what a VIEWER has
  // and hasn't tried is independent of what their SUPER_USER teammate has.
  onboardingDismissedAt: timestamp("onboarding_dismissed_at"),
});

// A sign-up submitted through the public /register page. The password is hashed at
// submission time (never stored in plain text). Behavior differs by type:
// - INDIVIDUAL: a low-risk request — the resulting account can't see anyone else's data
//   until a PM/admin explicitly adds them to a project, so there's nothing sensitive for
//   approval to gate. Their `users` row (and a personal organization) is created immediately
//   at registration time so they can log in right away; this row stays PENDING for admin
//   visibility/review, and a later rejection disables the account via users.disabledAt.
// - COMPANY_OWNER: a real-tenant-creation request — approving it creates a brand-new
//   organization with this person as its SUPER_USER, able to invite others and administer
//   it. This stays fully gated: no `users` row (and no login) exists until an ADMIN
//   explicitly approves it.
export const registrationRequests = pgTable("registration_requests", {
  id: cuid(),
  type: registrationTypeEnum("type").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  // Only set (and only relevant) for COMPANY_OWNER requests.
  companyName: text("company_name"),
  status: registrationStatusEnum("status").notNull().default("PENDING"),
  requestedAt: timestamp("requested_at").notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at"),
  reviewedBy: text("reviewed_by"), // snapshot of the admin's name, not a hard FK
  // Populated once approved, so the request row keeps a permanent record of what it created.
  resultingUserId: text("resulting_user_id").references(() => users.id, { onDelete: "set null" }),
  resultingOrganizationId: text("resulting_organization_id").references(() => organizations.id, { onDelete: "set null" }),
});

// Self-service and admin-initiated password resets. Same tokenized-link pattern as
// statusRequests (a random opaque token, not a JWT, so it can be looked up and invalidated
// server-side) rather than reusing the session-token machinery in auth.ts, which is meant
// for logged-in sessions, not one-time unauthenticated actions.
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: cuid(),
  token: text("token").notNull().unique(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const projectMembers = pgTable(
  "project_members",
  {
    id: cuid(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("project_member_uq").on(t.projectId, t.userId),
  })
);

export const statusRequests = pgTable("status_requests", {
  id: cuid(),
  token: text("token").notNull().unique(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  taskId: text("task_id").references(() => tasks.id, { onDelete: "cascade" }),
  resourceId: text("resource_id")
    .notNull()
    .references(() => resources.id),
  status: statusRequestStatusEnum("status").notNull().default("PENDING"),
  message: text("message"),
  responseText: text("response_text"),
  emailedAt: timestamp("emailed_at"),
  respondedAt: timestamp("responded_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const satisfactionSurveyTriggerEnum = pgEnum("satisfaction_survey_trigger", [
  "MILESTONE",
  "PROJECT_CLOSE",
  "MANUAL",
]);

export const satisfactionSurveyStatusEnum = pgEnum("satisfaction_survey_status", [
  "PENDING",
  "COMPLETED",
  "EXPIRED",
]);

// Client-side sentiment, not vendor performance (that's the existing vendor scorecard) or
// internal incident tracking -- nothing else in the app captures how the client actually
// feels. Same no-login tokenized-link shape as statusRequests above (a client stakeholder
// shouldn't need an Executa login just to answer two questions), reused deliberately rather
// than repurposing statusRequests itself, since a satisfaction response isn't a status update
// and mixing the two would make both harder to query and reason about independently.
export const satisfactionSurveys = pgTable("satisfaction_surveys", {
  id: cuid(),
  token: text("token").notNull().unique(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  // Which moment prompted this -- a milestone hit, the project closing out, or a PM sending
  // one ad hoc. milestoneId is only ever set when triggerType is MILESTONE.
  triggerType: satisfactionSurveyTriggerEnum("trigger_type").notNull().default("MANUAL"),
  milestoneId: text("milestone_id").references(() => milestones.id, { onDelete: "set null" }),
  status: satisfactionSurveyStatusEnum("status").notNull().default("PENDING"),
  respondentName: text("respondent_name"),
  respondentEmail: text("respondent_email"),
  // NPS is the standard 0-10 "how likely to recommend" scale; CSAT is a separate 1-5
  // "how satisfied with this specific moment" scale -- kept as two distinct nullable columns
  // rather than one generic "score" field since they measure different things and a
  // respondent might answer one without the other.
  npsScore: integer("nps_score"),
  csatScore: integer("csat_score"),
  comments: text("comments"),
  sentBy: text("sent_by").notNull(), // snapshot of the sending user's name
  sentAt: timestamp("sent_at").notNull().defaultNow(),
  respondedAt: timestamp("responded_at"),
});

export const reports = pgTable("reports", {
  id: cuid(),
  projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
  type: reportTypeEnum("type").notNull(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  generatedAt: timestamp("generated_at").notNull().defaultNow(),
});

export const costItems = pgTable("cost_items", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  category: costItemCategoryEnum("category").notNull().default("MATERIAL"),
  name: text("name").notNull(),
  amount: real("amount").notNull().default(0),
  isRecurring: boolean("is_recurring").notNull().default(false),
  cadence: text("cadence"), // free text: "one-time", "monthly", "annual", etc.
  notes: text("notes"),
  createdByAi: boolean("created_by_ai").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const invoices = pgTable("invoices", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  vendor: text("vendor").notNull(),
  invoiceNumber: text("invoice_number"),
  amount: real("amount").notNull().default(0),
  invoiceDate: timestamp("invoice_date"),
  dueDate: timestamp("due_date"),
  status: invoiceStatusEnum("status").notNull().default("PENDING"),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const budgetChangeRequestStatusEnum = pgEnum("budget_change_request_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
]);

// A locked, versioned snapshot of a project's approved budget. Distinct from
// projects.budgetPlanned (the live, freely-editable top-line figure a PM can just type over)
// and costItems (the itemized breakdown that can be edited or deleted at any time) -- once a
// baseline is locked, it's meant to be an immutable historical record: what was actually
// approved, and when. Every approved budgetChangeRequest produces a NEW baseline row
// (versionNumber + 1) rather than mutating an existing one, so "what was the approved budget
// as of March 1st" stays answerable no matter how many changes land later. Exactly one
// baseline per project has isActive = true at any time; approving a change flips the old one's
// isActive off (and stamps supersededAt) in the same transaction that inserts the new one.
export const budgetBaselines = pgTable("budget_baselines", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  versionNumber: integer("version_number").notNull(),
  totalAmount: real("total_amount").notNull(),
  // Free-text snapshot of the itemized cost breakdown at lock time -- kept as a point-in-time
  // record independent of the live costItems rows, which may be edited or deleted after this
  // baseline is locked. A baseline must never silently reflect edits made after the fact.
  breakdownSnapshot: text("breakdown_snapshot"),
  notes: text("notes"),
  isActive: boolean("is_active").notNull().default(true),
  lockedBy: text("locked_by").notNull(), // snapshot of the locking user's name
  lockedAt: timestamp("locked_at").notNull().defaultNow(),
  supersededAt: timestamp("superseded_at"),
});

// A proposed change against the currently active baseline -- the audit trail of *why* the
// budget moved, not just that it did. Approving one creates a new budgetBaselines row (active
// baseline's total + amountDelta) and links back via resultingBaselineId; rejecting one just
// records the decision and leaves the active baseline untouched. Nothing here ever mutates a
// baseline in place -- see the comment on budgetBaselines above for why that matters.
export const budgetChangeRequests = pgTable("budget_change_requests", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  // The baseline this change was proposed against -- nullable (rather than required) so a
  // change request can still be filed on a project that hasn't locked its first baseline yet;
  // approving it in that case both creates baseline v1 and resolves the request in one step.
  baselineId: text("baseline_id").references((): AnyPgColumn => budgetBaselines.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description"),
  amountDelta: real("amount_delta").notNull(), // positive = increase, negative = decrease
  status: budgetChangeRequestStatusEnum("status").notNull().default("PENDING"),
  requestedBy: text("requested_by").notNull(), // snapshot of the requesting user's name
  requestedAt: timestamp("requested_at").notNull().defaultNow(),
  decidedBy: text("decided_by"),
  decidedAt: timestamp("decided_at"),
  decisionNotes: text("decision_notes"),
  // Set only once approval creates the new baseline -- lets the UI link "this change" -> "the
  // baseline version it produced" without re-deriving the relationship.
  resultingBaselineId: text("resulting_baseline_id").references((): AnyPgColumn => budgetBaselines.id, { onDelete: "set null" }),
});

// Governance layer 1 of 3 (see also escalations, portfolioDecisions below): gives the
// project's Sponsor stakeholder real approval authority instead of just being a name on the
// charter. A sponsor has no Executa login, so this follows the same tokenized no-login
// pattern as statusRequests/rfpVendors -- the token itself is the entire security boundary,
// looked up directly with no additional auth check. One-time-ness is enforced purely by the
// `status` check, same as those two tables; no separate expiry.
export const approvalEntityTypeEnum = pgEnum("approval_entity_type", ["CHARTER", "BUDGET_CHANGE_REQUEST", "GENERAL"]);
export const approvalStatusEnum = pgEnum("approval_status", ["PENDING", "APPROVED", "REJECTED"]);

export const approvalRequests = pgTable("approval_requests", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  entityType: approvalEntityTypeEnum("entity_type").notNull().default("GENERAL"),
  // Id of the thing being approved when entityType points at a real row (e.g. a
  // budgetChangeRequests id) -- null for CHARTER/GENERAL, which aren't row-based.
  entityId: text("entity_id"),
  sponsorStakeholderId: text("sponsor_stakeholder_id")
    .notNull()
    .references((): AnyPgColumn => stakeholders.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  status: approvalStatusEnum("status").notNull().default("PENDING"),
  // What the sponsor is being asked to approve -- a snapshot of the relevant text at request
  // time, so the sponsor's decision page doesn't need project-edit access to render.
  summary: text("summary"),
  decisionNote: text("decision_note"),
  requestedBy: text("requested_by").notNull(),
  requestedAt: timestamp("requested_at").notNull().defaultNow(),
  decidedAt: timestamp("decided_at"),
});

// Governance layer 2 of 3: turns "Escalations" from a free-text heading the AI infers inside
// the steering committee report into a real, trackable item with a status and an owner --
// see generateSteeringCommitteeReport in reportGenerator.ts, which now pulls open rows from
// here instead of (or alongside) inferring from portfolio data alone. Deliberately a sibling
// of riskItems rather than a riskItems column: an escalation is "this needs committee-level
// help right now", which is a narrower and more urgent thing than every open risk.
export const escalationStatusEnum = pgEnum("escalation_status", ["OPEN", "IN_PROGRESS", "RESOLVED"]);

export const escalations = pgTable("escalations", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  severity: priorityEnum("severity").notNull().default("HIGH"),
  status: escalationStatusEnum("status").notNull().default("OPEN"),
  owner: text("owner"),
  raisedBy: text("raised_by").notNull(),
  // Optional link back to the risk this escalation grew out of, if any -- most escalations
  // won't have one (e.g. a budget or stakeholder issue with no prior risk entry).
  linkedRiskId: text("linked_risk_id").references((): AnyPgColumn => riskItems.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at"),
  resolution: text("resolution"),
});

// Governance layer 3 of 3: a decision log for the Portfolio Board level -- which initiatives
// actually got funded, deferred, held, or killed, by whom, and why. Deliberately append-only
// (every decision is its own row, not an update to a single "current decision" field) so the
// history of a project's funding story stays intact; the Portfolio Board view reads the most
// recent row per project as the "current" decision.
export const portfolioDecisionTypeEnum = pgEnum("portfolio_decision_type", ["FUND", "DEFER", "HOLD", "KILL"]);

export const portfolioDecisions = pgTable("portfolio_decisions", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  decisionType: portfolioDecisionTypeEnum("decision_type").notNull(),
  budgetRequested: real("budget_requested"),
  budgetApproved: real("budget_approved"),
  rationale: text("rationale"),
  decidedBy: text("decided_by").notNull(),
  decidedAt: timestamp("decided_at").notNull().defaultNow(),
});

export const timeEntries = pgTable("time_entries", {
  id: cuid(),
  taskId: text("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  resourceId: text("resource_id").references(() => resources.id),
  hours: real("hours").notNull().default(0),
  entryDate: timestamp("entry_date").notNull().defaultNow(),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const incidentStatusEnum = pgEnum("incident_status", [
  "OPEN",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
]);

// Ongoing Support: a standalone, portfolio-wide incident/issue queue — not scoped to a
// single project's tabs. projectId is optional since an incident may not tie to any
// specific project (e.g. shared infrastructure); set null rather than cascade-delete so
// incident history survives a project being removed.
export const incidents = pgTable("incidents", {
  id: cuid(),
  projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description"),
  severity: priorityEnum("severity").notNull().default("MEDIUM"),
  status: incidentStatusEnum("status").notNull().default("OPEN"),
  // Free-text fallback (e.g. a customer or external reporter with no Executa account) --
  // kept alongside the *UserId columns below rather than replaced, since not every reporter
  // or assignee is necessarily a user in the system.
  reportedBy: text("reported_by"),
  assignee: text("assignee"),
  // Structured references, set when the reporter/assignee IS an Executa user -- lets the
  // UI show a real picker and (eventually) notify someone, instead of a name that can typo
  // or go stale. Nullable/set-null: losing the user shouldn't lose the incident.
  reportedByUserId: text("reported_by_user_id").references(() => users.id, { onDelete: "set null" }),
  assigneeUserId: text("assignee_user_id").references(() => users.id, { onDelete: "set null" }),
  // Set only when this incident was filed through the public API (see POST /api/public/v1/
  // incidents) -- an audit trail of which integration/application actually created it,
  // independent of whatever free-text reportedBy the caller supplied. apiKeys is declared
  // later in this file, hence the lazy AnyPgColumn callback (same forward-reference pattern
  // already used elsewhere in this schema, e.g. milestones.sowId).
  createdViaApiKeyId: text("created_via_api_key_id").references((): AnyPgColumn => apiKeys.id, { onDelete: "set null" }),
  // Same idea as createdViaApiKeyId, but for an incident filed by email (see
  // /api/webhooks/inbound-email and lib/emailIntake.ts) -- emailIntakeRoutes is also declared
  // later in this file, hence the same lazy AnyPgColumn forward-reference pattern.
  createdViaEmailRouteId: text("created_via_email_route_id").references((): AnyPgColumn => emailIntakeRoutes.id, { onDelete: "set null" }),
  reportedAt: timestamp("reported_at").notNull().defaultNow(),
  // Stamped the first time status moves to IN_PROGRESS (see patchIncident in lib/incidents.ts)
  // -- lets SLA tracking measure time-to-acknowledge separately from time-to-resolve.
  acknowledgedAt: timestamp("acknowledged_at"),
  resolvedAt: timestamp("resolved_at"),
  resolutionNotes: text("resolution_notes"),
  aiRecommendation: text("ai_recommendation"),
  // Stamped the moment severity is set/raised to CRITICAL while it wasn't already -- powers
  // the INCIDENT_ESCALATED webhook and an "escalated N ago" indicator, without needing a
  // full audit log just to answer "when did this become critical."
  escalatedAt: timestamp("escalated_at"),
  // Set when a resolution spins off a tracked follow-up (root-cause fix, hardening work,
  // postmortem action item) in the linked project -- see createFollowUpTask in
  // lib/incidents.ts. Only possible when the incident has a projectId; onDelete set null so
  // deleting the task doesn't take the incident record down with it.
  followUpTaskId: text("follow_up_task_id").references(() => tasks.id, { onDelete: "set null" }),
  // Reporter's email when they are not an Executa user (email intake / public API / manual entry) --
  // lets the reporter be kept informed without needing an account. Falls back to the linked
  // reportedByUserId's email.
  reporterEmail: text("reporter_email"),
  // Proactive-ops bookkeeping, written by the SLA sweep (lib/incidentOps.ts). Each is stamped
  // once so warnings/escalations are never repeated on every sweep.
  slaWarnedAt: timestamp("sla_warned_at"),
  slaBreachedAt: timestamp("sla_breached_at"),
  // Last time the reporter was sent an update; drives the "keep the reporter informed" nudge.
  lastReporterUpdateAt: timestamp("last_reporter_update_at"),
  // The underlying problem this incident is a symptom of (problem management).
  problemId: text("problem_id").references((): AnyPgColumn => problems.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Chronological timeline/comment log on an incident -- mirrors communicationLogs/statusUpdates
// for projects. Append-only: lets multiple responders leave dated notes as an incident
// progresses, instead of overwriting a single resolutionNotes field.
export const incidentUpdates = pgTable("incident_updates", {
  id: cuid(),
  incidentId: text("incident_id")
    .notNull()
    .references(() => incidents.id, { onDelete: "cascade" }),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  authorName: text("author_name").notNull(),
  body: text("body").notNull(),
  // "INTERNAL" (responders only) or "PUBLIC" (shared with the reporter by email as well).
  visibility: text("visibility").notNull().default("INTERNAL"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Problem management: the underlying cause behind one or more incidents. A problem tracks
// investigation -> known error (with a workaround/runbook shown on new matching incidents) ->
// resolved (permanent fix done). Linked incidents point back via incidents.problemId.
export const problemStatusEnum = pgEnum("problem_status", ["INVESTIGATING", "KNOWN_ERROR", "RESOLVED"]);
export const problems = pgTable("problems", {
  id: cuid(),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description"),
  status: problemStatusEnum("status").notNull().default("INVESTIGATING"),
  rootCause: text("root_cause"),
  // Temporary mitigation users/responders can apply right now, and ordered runbook steps.
  workaround: text("workaround"),
  runbook: text("runbook"),
  permanentFix: text("permanent_fix"),
  // The tracked task that delivers the permanent fix; the problem resolves when it is done.
  fixTaskId: text("fix_task_id").references(() => tasks.id, { onDelete: "set null" }),
  createdBy: text("created_by"),
  resolvedAt: timestamp("resolved_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Running ideation brainstorm log: a dated, append-only list of entries (AI-generated or
// manual notes) so an idea's thinking is preserved across multiple sessions instead of
// being overwritten by the latest AI call.
export const brainstormEntrySourceEnum = pgEnum("brainstorm_entry_source", ["AI", "MANUAL"]);

export const brainstormEntries = pgTable("brainstorm_entries", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  source: brainstormEntrySourceEnum("source").notNull().default("MANUAL"),
  author: text("author"),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Candidate solution approaches for Problem-type ideas — a lightweight side-by-side
// comparison so a team compares options before committing to one, rather than jumping
// straight to a single proposed solution.
export const solutionOptions = pgTable("solution_options", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  pros: text("pros"),
  cons: text("cons"),
  feasibilityNotes: text("feasibility_notes"),
  isSelected: boolean("is_selected").notNull().default(false),
  createdByAi: boolean("created_by_ai").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// People invited to weigh in on an idea before it can advance out of Idea & Alignment —
// always existing Executa users (same organization as the project, or fellow internal staff
// for an internal-only project; see api/projects/[id]/idea-reviewers). The idea is
// "confirmed" only once every row here is APPROVED — no majority, no single sign-off.
export const ideaReviewers = pgTable(
  "idea_reviewers",
  {
    id: cuid(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    invitedBy: text("invited_by"),
    invitedAt: timestamp("invited_at").notNull().defaultNow(),
    decision: ideaReviewDecisionEnum("decision").notNull().default("PENDING"),
    comment: text("comment"),
    respondedAt: timestamp("responded_at"),
  },
  (t) => ({
    uq: uniqueIndex("idea_reviewer_uq").on(t.projectId, t.userId),
  })
);

// Per-project sourcing breakdown for the Delivery & Pricing tab: one row per role,
// with what % of that role's hours are onsite vs offshore vs contractor. Hours and
// percentages are deterministic/editable; only the initial split + rationale come from
// the AI recommendation (createdByAi), same "AI proposes, math computes" pattern used
// by the Support Cost Estimator.
export const deliveryRoleMix = pgTable("delivery_role_mix", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  hours: real("hours").notNull().default(0),
  onsitePercent: real("onsite_percent").notNull().default(100),
  offshorePercent: real("offshore_percent").notNull().default(0),
  contractorPercent: real("contractor_percent").notNull().default(0),
  rationale: text("rationale"),
  createdByAi: boolean("created_by_ai").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  id: text("id").primaryKey().default("default"),
  weeklyReportCadence: reportCadenceEnum("weekly_report_cadence").notNull().default("WEEKLY"),
  steeringCadence: reportCadenceEnum("steering_cadence").notNull().default("MONTHLY"),
  avatarVoiceGender: text("avatar_voice_gender").notNull().default("female"),
  // Free trial length applied to every newly created organization -- see the column comment
  // on organizations.trialEndsAt. Admin-editable from Admin > Automation settings.
  trialDays: integer("trial_days").notNull().default(14),
  // Which PMO governance model our own delivery organization runs under -- see
  // pmoGovernanceModelEnum above and lib/pmoGovernance.ts. Defaults to SUPPORTIVE (today's
  // existing behavior: any CONTRIBUTOR-tier project member can approve their own Ideation
  // gates), so this is purely additive until an admin deliberately tightens it.
  pmoGovernanceModel: pmoGovernanceModelEnum("pmo_governance_model").notNull().default("SUPPORTIVE"),
  // Display-layer PRINCE2 relabeling + two extra report types -- see terminologyModeEnum
  // above and lib/prince2.ts. Defaults to STANDARD (today's plain-English labels).
  terminologyMode: terminologyModeEnum("terminology_mode").notNull().default("STANDARD"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Append-only record of sensitive/high-stakes actions — approvals, reviews, rate changes,
// deletions — so a decision can be traced back to who made it and when. Deliberately
// generic (entityType/entityId/action, free-text detail) rather than one table per action
// type, so new audited actions don't need a schema change.
export const auditLog = pgTable("audit_log", {
  id: cuid(),
  actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  actorName: text("actor_name"), // snapshot in case the user is later deleted
  action: text("action").notNull(), // e.g. "charter.approved", "technical_review.approved", "rate_card.updated", "organization.deleted"
  entityType: text("entity_type"), // e.g. "project", "rate_card", "organization"
  entityId: text("entity_id"),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "set null" }),
  detail: text("detail"), // free-text description of what changed
  createdAt: timestamp("created_at").notNull().defaultNow(),
  // JSON snapshots for entity state changes (e.g. via the generic AI-edit-via-chat flow),
  // per the "immutable ... before/after values" requirement -- the free-text `detail` above
  // isn't structured enough for that.
  beforeValue: text("before_value"),
  afterValue: text("after_value"),
});

// Lightweight record of "someone showed up" events — logins, and visits to public/no-login
// links (the marketing homepage, the login page, a vendor's RFP response link). Separate
// from auditLog on purpose: auditLog is for tracing who made a sensitive business decision;
// this is just traffic/usage counting and would otherwise drown that out.
export const activityEvents = pgTable("activity_events", {
  id: cuid(),
  type: text("type").notNull(), // "LOGIN" | "PUBLIC_VISIT"
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  userName: text("user_name"), // snapshot in case the user is later deleted
  path: text("path"), // e.g. "/", "/login", "/rfp/respond/<token>"
  detail: text("detail"), // e.g. an RFP title or vendor name for a public visit
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// User-reported bugs/feedback, captured with an automatic client-side screenshot of the
// page they were on (data URL, taken via html2canvas in the browser — no server-side
// rendering needed). Any logged-in user can file one from anywhere in the app via the
// floating "Report an issue" button; only ADMIN can see the resulting list (the event log
// at /admin/issues). Deliberately its own table rather than reusing auditLog: auditLog is
// an append-only trace of sensitive actions someone took, this is inbound reports that get
// triaged and closed out, with a mutable status.
export const issueReports = pgTable("issue_reports", {
  id: cuid(),
  reporterId: text("reporter_id").references(() => users.id, { onDelete: "set null" }),
  reporterName: text("reporter_name"), // snapshot in case the user is later deleted
  reporterEmail: text("reporter_email"),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "set null" }),
  pagePath: text("page_path").notNull(), // e.g. "/projects/abc123" — where they were when they reported it
  description: text("description").notNull(),
  screenshotDataUrl: text("screenshot_data_url"), // "data:image/png;base64,..." — null if capture failed client-side
  status: issueStatusEnum("status").notNull().default("OPEN"),
  resolvedBy: text("resolved_by"), // snapshot name of the admin who closed it out
  resolvedAt: timestamp("resolved_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// --- Vendor Evaluation (RFP) module ---
// A company owner (SUPER_USER) builds an RFP — either auto-drafted from a project's
// completed charter, or from a handful of pointers the owner types in when there's no
// project/charter yet — invites vendors by email (no-login, tokenized response link, same
// pattern as the existing status-request flow), collects their proposals, then has the AI
// score each vendor against a weighted rubric and recommend one. Standalone by design: an
// RFP may or may not be linked to a project, and can exist before a project is ever created.

export const rfps = pgTable("rfps", {
  id: cuid(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  // Optional — an RFP can be created standalone, before any project exists, or linked to
  // one later. If linked to a project with a completed charter, the charter's own fields
  // are what seed the AI draft.
  projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  status: rfpStatusEnum("status").notNull().default("DRAFT"),

  // Inputs — either pulled from the linked project's charter, or typed in directly by the
  // owner when there's no charter to draw from.
  background: text("background"),
  scope: text("scope"),
  requirements: text("requirements"),
  timeline: text("timeline"),
  budgetRange: text("budget_range"),

  // The full AI-drafted (or owner-edited) RFP document vendors actually see.
  content: text("content"),
  createdByAi: boolean("created_by_ai").notNull().default(false),
  createdBy: text("created_by"), // snapshot of the owner's name
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  publishedAt: timestamp("published_at"),
});

// Weighted scoring rubric, defined by the company owner per RFP (some fields — the
// criteria and their weights — are exactly the "owner-editable fields" called for).
export const rfpCriteria = pgTable("rfp_criteria", {
  id: cuid(),
  rfpId: text("rfp_id")
    .notNull()
    .references(() => rfps.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // e.g. "Cost", "Timeline", "Technical Fit"
  weightPercent: real("weight_percent").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// One row per invited vendor. `token` is the sole credential for the vendor's no-login
// response link — treat it like a password: a vendor's link must only ever resolve their
// own row, never another vendor's, and must never expose the scoring rubric or any other
// vendor's response.
export const rfpVendors = pgTable("rfp_vendors", {
  id: cuid(),
  rfpId: text("rfp_id")
    .notNull()
    .references(() => rfps.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // vendor company name
  contactName: text("contact_name"),
  contactEmail: text("contact_email").notNull(),
  token: text("token").notNull().unique(),
  status: vendorResponseStatusEnum("status").notNull().default("INVITED"),
  invitedAt: timestamp("invited_at").notNull().defaultNow(),
  viewedAt: timestamp("viewed_at"),
  responseText: text("response_text"), // vendor's submitted proposed solution
  proposedCost: real("proposed_cost"),
  proposedTimelineWeeks: real("proposed_timeline_weeks"),
  submittedAt: timestamp("submitted_at"),
});

// AI-generated per-criterion score for one vendor. createdByAi is always true today (there's
// no manual override UI yet) but the flag is kept for the same "AI proposes" convention
// used elsewhere (delivery role mix, cost items) in case manual adjustment is added later.
export const rfpVendorScores = pgTable(
  "rfp_vendor_scores",
  {
    id: cuid(),
    rfpVendorId: text("rfp_vendor_id")
      .notNull()
      .references(() => rfpVendors.id, { onDelete: "cascade" }),
    criterionId: text("criterion_id")
      .notNull()
      .references(() => rfpCriteria.id, { onDelete: "cascade" }),
    score: real("score").notNull().default(0), // 0-10
    rationale: text("rationale"),
    createdByAi: boolean("created_by_ai").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uq: uniqueIndex("rfp_vendor_score_uq").on(t.rfpVendorId, t.criterionId),
  })
);

// One overall AI recommendation per RFP — re-generated (overwritten) each time the owner
// re-runs evaluation, so there's always exactly one current recommendation, not a growing
// history of stale ones.
export const rfpRecommendations = pgTable("rfp_recommendations", {
  id: cuid(),
  rfpId: text("rfp_id")
    .notNull()
    .references(() => rfps.id, { onDelete: "cascade" })
    .unique(),
  recommendedVendorId: text("recommended_vendor_id").references(() => rfpVendors.id, { onDelete: "set null" }),
  summary: text("summary"), // AI-generated overall comparison + rationale
  generatedAt: timestamp("generated_at").notNull().defaultNow(),
});

// Statement of Work: the formal contract document between the company and a vendor for a
// specific project, created by the company owner once a charter and plan exist. Deliberately
// its own table rather than reusing charter fields — a charter describes the project to
// yourselves, an SOW is the contractual document exchanged with a vendor, and a project can
// have more than one SOW (different vendors, or renewals/amendments over time). Optionally
// linked to a vendor already evaluated through the RFP module (rfpVendorId), but doesn't
// require one — an owner with an existing vendor relationship can create one directly.
export const sowStatusEnum = pgEnum("sow_status", [
  "DRAFT",
  "APPROVED",
  "PENDING_SIGNATURE",
  "SIGNED",
  "ACTIVE",
  "COMPLETED",
  "TERMINATED",
]);

export const sows = pgTable("sows", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  rfpVendorId: text("rfp_vendor_id").references(() => rfpVendors.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  vendorName: text("vendor_name").notNull(),
  vendorContactName: text("vendor_contact_name"),
  vendorContactEmail: text("vendor_contact_email"),
  status: sowStatusEnum("status").notNull().default("DRAFT"),

  // Same idea as projects.executiveSummary — a short, standalone readout for whoever signs
  // off on the contract, broken out of `content` (the full document) rather than buried in it.
  executiveSummary: text("executive_summary"),
  scope: text("scope"),
  deliverablesSummary: text("deliverables_summary"),
  timeline: text("timeline"),
  fundingAmount: real("funding_amount"),
  fundingTerms: text("funding_terms"),
  risks: text("risks"),
  issues: text("issues"),

  // The full AI-drafted (or owner-edited) SOW document text.
  content: text("content"),
  createdByAi: boolean("created_by_ai").notNull().default(false),

  signedBy: text("signed_by"),
  signedAt: timestamp("signed_at"),

  // Internal review/approval — a separate moment from the vendor's own signature above.
  // Stamped server-side only when status transitions to APPROVED, never client-supplied.
  approvedBy: text("approved_by"),
  approvedAt: timestamp("approved_at"),

  // The executed contract, scanned/exported as a PDF and attached back onto this SOW —
  // stored inline as base64 rather than in external object storage, so no additional service
  // (S3, Vercel Blob, etc.) needs to be provisioned to use this. Fine for the size of a typical
  // signed contract; would need to move to blob storage if attachments grow much larger.
  signedDocumentFilename: text("signed_document_filename"),
  signedDocumentData: text("signed_document_data"), // base64-encoded PDF bytes
  signedDocumentUploadedAt: timestamp("signed_document_uploaded_at"),
  signedDocumentUploadedBy: text("signed_document_uploaded_by"),

  createdBy: text("created_by"), // snapshot of the owner's name
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Working deliverable documents for a project, generated with AI from the charter/plan and
// then reviewed/edited by the team. Five specific types were called for; OTHER exists so the
// same tab can hold anything else worth attaching without inventing a new type each time.
export const deliverableTypeEnum = pgEnum("deliverable_type", [
  "REQUIREMENTS_NFR",
  "DESIGN",
  "FUNCTIONAL_TEST_SCRIPT",
  "UAT_SCRIPT",
  "RELEASE_DOCUMENTATION",
  "OTHER",
]);

export const deliverableStatusEnum = pgEnum("deliverable_status", [
  "DRAFT",
  "IN_REVIEW",
  "APPROVED",
  "FINAL",
  // Set when the client reviewer asks for revisions in the client portal; the PM addresses the
  // note and moves it back to IN_REVIEW.
  "CHANGES_REQUESTED",
]);

export const deliverables = pgTable("deliverables", {
  id: cuid(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  type: deliverableTypeEnum("type").notNull(),
  title: text("title").notNull(),
  // SDLC phase this deliverable belongs to — same free-text convention as tasks.phase, so a
  // deliverable and the tasks that produce it line up against the same lifecycle. Defaulted
  // from `type` on create (see deliverablePhaseForType in lib/deliverables.ts) but editable,
  // since a project's actual phase names can vary by methodology/project type.
  phase: text("phase"),
  // Document body (markdown) — populated for the narrative types (requirements/NFR, design,
  // release documentation, other). The two test-script types instead use structured rows in
  // deliverableTestCases below, since those are meant to actually be executed, not just read.
  content: text("content"),
  // Short, standalone readout for the narrative types (requirements/NFR, design, release
  // documentation) — same idea as projects.executiveSummary. Unused for test-script types,
  // which are working artifacts for a tester, not something presented to a sponsor.
  executiveSummary: text("executive_summary"),
  // Mermaid diagram syntax (same convention as projects.architectureDiagram) — populated for
  // DESIGN deliverables so the key components and how they interact can be shown as an actual
  // picture, not just described in prose. Nullable/unused for every other type.
  diagram: text("diagram"),
  // The next four are DESIGN-specific structured sections, broken out of `content` so they
  // read as distinct, individually-editable pieces instead of one long prose blob: which
  // components make up the design, why this architecture was chosen, and its trade-offs.
  // AI drafts all four alongside content/diagram in draft-deliverable; nullable/unused for
  // every other deliverable type.
  componentList: text("component_list"),
  architectureHighlights: text("architecture_highlights"),
  pros: text("pros"),
  cons: text("cons"),
  status: deliverableStatusEnum("status").notNull().default("DRAFT"),
  createdByAi: boolean("created_by_ai").notNull().default(false),
  createdBy: text("created_by"),

  // Stamped server-side only when status transitions to APPROVED, never client-supplied.
  approvedBy: text("approved_by"),
  approvedAt: timestamp("approved_at"),

  // A signed-off copy (e.g. a stakeholder sign-off sheet) attached back onto this deliverable —
  // see the matching comment on sows.signedDocumentData for why this is inline base64 rather
  // than external object storage.
  signedDocumentFilename: text("signed_document_filename"),
  signedDocumentData: text("signed_document_data"),
  signedDocumentUploadedAt: timestamp("signed_document_uploaded_at"),
  signedDocumentUploadedBy: text("signed_document_uploaded_by"),

  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Conversation on a deliverable shared between the delivery team and the client reviewer.
// kind=DECISION rows are the audit trail of client approve / request-changes actions (the
// note the client typed is the body); COMMENT rows are free discussion. Each row can carry
// one attachment, stored inline as base64 (same no-object-storage convention as
// signedDocumentData). authorSide is snapshotted so the thread renders correctly even if the
// author later changes organization.
export const deliverableCommentKindEnum = pgEnum("deliverable_comment_kind", ["COMMENT", "DECISION"]);
export const deliverableComments = pgTable("deliverable_comments", {
  id: cuid(),
  deliverableId: text("deliverable_id")
    .notNull()
    .references(() => deliverables.id, { onDelete: "cascade" }),
  kind: deliverableCommentKindEnum("kind").notNull().default("COMMENT"),
  authorUserId: text("author_user_id"),
  authorName: text("author_name").notNull(),
  authorSide: text("author_side").notNull().default("TEAM"), // "TEAM" | "CLIENT"
  body: text("body").notNull().default(""),
  attachmentFilename: text("attachment_filename"),
  attachmentMime: text("attachment_mime"),
  attachmentSize: integer("attachment_size"),
  attachmentData: text("attachment_data"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Receivables: what a client owes the consulting company, payable online through the
// company's own Stripe Connect account. Deliberately separate from `invoices`, which holds
// vendor bills the project OWNER pays (payables).
export const clientInvoiceStatusEnum = pgEnum("client_invoice_status", ["DRAFT", "SENT", "PAID", "VOID"]);
export const clientInvoices = pgTable("client_invoices", {
  id: cuid(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  number: text("number").notNull(),
  description: text("description"),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull().default("usd"),
  dueDate: timestamp("due_date"),
  status: clientInvoiceStatusEnum("status").notNull().default("DRAFT"),
  // Stripe linkage (written by the checkout route + webhook, idempotent on paidAt).
  stripeCheckoutSessionId: text("stripe_checkout_session_id"),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  paidAt: timestamp("paid_at"),
  paymentMethod: text("payment_method"), // "card" | "us_bank_account" | ...
  receiptUrl: text("receipt_url"),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const testCaseStatusEnum = pgEnum("test_case_status", [
  "NOT_RUN",
  "PASS",
  "FAIL",
  "BLOCKED",
]);

// One row per test case for a FUNCTIONAL_TEST_SCRIPT or UAT_SCRIPT deliverable — AI-generated
// initially, then actually executed by the team: actualResult/status/executedBy/executedAt
// get filled in as each one is run, which is the whole point of calling these "scripts"
// rather than just a document describing testing.
export const deliverableTestCases = pgTable("deliverable_test_cases", {
  id: cuid(),
  deliverableId: text("deliverable_id")
    .notNull()
    .references(() => deliverables.id, { onDelete: "cascade" }),
  sequence: integer("sequence").notNull().default(0),
  scenario: text("scenario").notNull(),
  steps: text("steps"),
  expectedResult: text("expected_result"),
  actualResult: text("actual_result"),
  status: testCaseStatusEnum("status").notNull().default("NOT_RUN"),
  executedBy: text("executed_by"),
  executedAt: timestamp("executed_at"),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Relations
export const projectsRelations = relations(projects, ({ many, one }) => ({
  organization: one(organizations, {
    fields: [projects.organizationId],
    references: [organizations.id],
  }),
  tasks: many(tasks),
  resources: many(projectResources),
  statusUpdates: many(statusUpdates),
  communications: many(communicationLogs),
  risks: many(riskItems),
  milestones: many(milestones),
  costItems: many(costItems),
  invoices: many(invoices),
  budgetBaselines: many(budgetBaselines),
  budgetChangeRequests: many(budgetChangeRequests),
  incidents: many(incidents),
  brainstormEntries: many(brainstormEntries),
  solutionOptions: many(solutionOptions),
  deliveryRoleMix: many(deliveryRoleMix),
  sprints: many(sprints),
}));

export const resourcesRelations = relations(resources, ({ many }) => ({
  projects: many(projectResources),
  tasks: many(tasks),
}));

export const organizationsRelations = relations(organizations, ({ many }) => ({
  users: many(users),
  projects: many(projects),
}));

export const deliveryRoleMixRelations = relations(deliveryRoleMix, ({ one }) => ({
  project: one(projects, {
    fields: [deliveryRoleMix.projectId],
    references: [projects.id],
  }),
}));

export const projectResourcesRelations = relations(projectResources, ({ one }) => ({
  project: one(projects, {
    fields: [projectResources.projectId],
    references: [projects.id],
  }),
  resource: one(resources, {
    fields: [projectResources.resourceId],
    references: [resources.id],
  }),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  project: one(projects, {
    fields: [tasks.projectId],
    references: [projects.id],
  }),
  assignee: one(resources, {
    fields: [tasks.assigneeId],
    references: [resources.id],
  }),
  sprint: one(sprints, {
    fields: [tasks.sprintId],
    references: [sprints.id],
  }),
  timeEntries: many(timeEntries),
}));

export const sprintsRelations = relations(sprints, ({ one, many }) => ({
  project: one(projects, {
    fields: [sprints.projectId],
    references: [projects.id],
  }),
  tasks: many(tasks),
}));

export const costItemsRelations = relations(costItems, ({ one }) => ({
  project: one(projects, {
    fields: [costItems.projectId],
    references: [projects.id],
  }),
}));

export const invoicesRelations = relations(invoices, ({ one }) => ({
  project: one(projects, {
    fields: [invoices.projectId],
    references: [projects.id],
  }),
}));

export const budgetBaselinesRelations = relations(budgetBaselines, ({ one, many }) => ({
  project: one(projects, {
    fields: [budgetBaselines.projectId],
    references: [projects.id],
  }),
  changeRequests: many(budgetChangeRequests),
}));

export const budgetChangeRequestsRelations = relations(budgetChangeRequests, ({ one }) => ({
  project: one(projects, {
    fields: [budgetChangeRequests.projectId],
    references: [projects.id],
  }),
  baseline: one(budgetBaselines, {
    fields: [budgetChangeRequests.baselineId],
    references: [budgetBaselines.id],
  }),
}));

export const approvalRequestsRelations = relations(approvalRequests, ({ one }) => ({
  project: one(projects, {
    fields: [approvalRequests.projectId],
    references: [projects.id],
  }),
  sponsorStakeholder: one(stakeholders, {
    fields: [approvalRequests.sponsorStakeholderId],
    references: [stakeholders.id],
  }),
}));

export const escalationsRelations = relations(escalations, ({ one }) => ({
  project: one(projects, {
    fields: [escalations.projectId],
    references: [projects.id],
  }),
  linkedRisk: one(riskItems, {
    fields: [escalations.linkedRiskId],
    references: [riskItems.id],
  }),
}));

export const portfolioDecisionsRelations = relations(portfolioDecisions, ({ one }) => ({
  project: one(projects, {
    fields: [portfolioDecisions.projectId],
    references: [projects.id],
  }),
}));

export const timeEntriesRelations = relations(timeEntries, ({ one }) => ({
  task: one(tasks, {
    fields: [timeEntries.taskId],
    references: [tasks.id],
  }),
  resource: one(resources, {
    fields: [timeEntries.resourceId],
    references: [resources.id],
  }),
}));

export const incidentsRelations = relations(incidents, ({ one, many }) => ({
  project: one(projects, {
    fields: [incidents.projectId],
    references: [projects.id],
  }),
  assigneeUser: one(users, {
    fields: [incidents.assigneeUserId],
    references: [users.id],
  }),
  reportedByUser: one(users, {
    fields: [incidents.reportedByUserId],
    references: [users.id],
  }),
  followUpTask: one(tasks, {
    fields: [incidents.followUpTaskId],
    references: [tasks.id],
  }),
  updates: many(incidentUpdates),
}));

export const incidentUpdatesRelations = relations(incidentUpdates, ({ one }) => ({
  incident: one(incidents, {
    fields: [incidentUpdates.incidentId],
    references: [incidents.id],
  }),
  author: one(users, {
    fields: [incidentUpdates.authorId],
    references: [users.id],
  }),
}));

export const brainstormEntriesRelations = relations(brainstormEntries, ({ one }) => ({
  project: one(projects, {
    fields: [brainstormEntries.projectId],
    references: [projects.id],
  }),
}));

export const solutionOptionsRelations = relations(solutionOptions, ({ one }) => ({
  project: one(projects, {
    fields: [solutionOptions.projectId],
    references: [projects.id],
  }),
}));

export const ideaReviewersRelations = relations(ideaReviewers, ({ one }) => ({
  project: one(projects, {
    fields: [ideaReviewers.projectId],
    references: [projects.id],
  }),
  user: one(users, {
    fields: [ideaReviewers.userId],
    references: [users.id],
  }),
}));

export const statusUpdatesRelations = relations(statusUpdates, ({ one }) => ({
  project: one(projects, {
    fields: [statusUpdates.projectId],
    references: [projects.id],
  }),
}));

export const communicationLogsRelations = relations(communicationLogs, ({ one }) => ({
  project: one(projects, {
    fields: [communicationLogs.projectId],
    references: [projects.id],
  }),
}));

export const riskItemsRelations = relations(riskItems, ({ one }) => ({
  project: one(projects, {
    fields: [riskItems.projectId],
    references: [projects.id],
  }),
}));

export const milestonesRelations = relations(milestones, ({ one }) => ({
  project: one(projects, {
    fields: [milestones.projectId],
    references: [projects.id],
  }),
}));

export const usersRelations = relations(users, ({ many, one }) => ({
  projectMemberships: many(projectMembers),
  resource: one(resources, {
    fields: [users.resourceId],
    references: [resources.id],
  }),
  organization: one(organizations, {
    fields: [users.organizationId],
    references: [organizations.id],
  }),
}));

export const projectMembersRelations = relations(projectMembers, ({ one }) => ({
  project: one(projects, {
    fields: [projectMembers.projectId],
    references: [projects.id],
  }),
  user: one(users, {
    fields: [projectMembers.userId],
    references: [users.id],
  }),
}));

export const statusRequestsRelations = relations(statusRequests, ({ one }) => ({
  project: one(projects, {
    fields: [statusRequests.projectId],
    references: [projects.id],
  }),
  task: one(tasks, {
    fields: [statusRequests.taskId],
    references: [tasks.id],
  }),
  resource: one(resources, {
    fields: [statusRequests.resourceId],
    references: [resources.id],
  }),
}));

export const reportsRelations = relations(reports, ({ one }) => ({
  project: one(projects, {
    fields: [reports.projectId],
    references: [projects.id],
  }),
}));

// Roadmap: an on-demand, independent action a PM can run after ideas clear Feasibility --
// not a gate in the Ideation sequence itself, since it looks across many ideas at once rather
// than advancing one. Answers "of everything we've assessed, what's a quick win vs a longer
// bet, and in what order." Mirrors the same "known inputs -> AI drafts a prioritized roadmap"
// approach as the standalone ai-strategy-blueprint lead-gen tool, but fed by data already
// collected on each idea (feasibility score, architecture notes, cost/effort) instead of a
// fresh six-question intake. Regenerable -- each run creates a new roadmap row rather than
// overwriting the last, so a portfolio's prioritization history isn't lost.
export const roadmaps = pgTable("roadmaps", {
  id: cuid(),
  // null = internal Executa's own portfolio roadmap; set = a specific client organization's.
  // Same null-means-internal convention as rateCards.organizationId.
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  executiveSummary: text("executive_summary"),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  // Set when this roadmap was produced by "Revise with AI" on an earlier one, rather than a
  // fresh Generate — each revision is its own new row (full history kept, nothing overwritten),
  // linked back to the roadmap it revised so the sidebar list can show "revision of <date>".
  // Self-reference, so the same forward-ref thunk pattern used elsewhere in this file
  // (e.g. sponsorStakeholderId -> stakeholders.id) is needed here too.
  revisedFromRoadmapId: text("revised_from_roadmap_id").references((): AnyPgColumn => roadmaps.id, { onDelete: "set null" }),
  // The free-text instruction the user typed for that revision (e.g. "push the vendor portal
  // to a later phase") — shown alongside the revision in the sidebar so its intent isn't lost.
  revisionInstruction: text("revision_instruction"),
});

// One row per idea included in a given roadmap run. impact/effort/quickWin are the AI's
// classification (PM-editable afterward, same as every other AI-drafted field in the app);
// rationale is the 1-2 sentence "why" so the placement isn't a black box.
export const roadmapItems = pgTable("roadmap_items", {
  id: cuid(),
  roadmapId: text("roadmap_id").notNull().references(() => roadmaps.id, { onDelete: "cascade" }),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  impact: priorityEnum("impact").notNull().default("MEDIUM"),
  effort: priorityEnum("effort").notNull().default("MEDIUM"),
  quickWin: boolean("quick_win").notNull().default(false),
  rationale: text("rationale"),
  sortOrder: integer("sort_order").notNull().default(0),
});

// Phased sequencing for a roadmap run (e.g. "Days 1-30" / "31-60" / "61-90"). `actions` is
// newline "- " bulleted free text, the same convention already used for
// projects.architectureProsCons, rather than a separate child table for a short bullet list.
export const roadmapPhases = pgTable("roadmap_phases", {
  id: cuid(),
  roadmapId: text("roadmap_id").notNull().references(() => roadmaps.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  focus: text("focus"),
  actions: text("actions"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const roadmapsRelations = relations(roadmaps, ({ many }) => ({
  items: many(roadmapItems),
  phases: many(roadmapPhases),
}));

export const roadmapItemsRelations = relations(roadmapItems, ({ one }) => ({
  roadmap: one(roadmaps, { fields: [roadmapItems.roadmapId], references: [roadmaps.id] }),
  project: one(projects, { fields: [roadmapItems.projectId], references: [projects.id] }),
}));

export const roadmapPhasesRelations = relations(roadmapPhases, ({ one }) => ({
  roadmap: one(roadmaps, { fields: [roadmapPhases.roadmapId], references: [roadmaps.id] }),
}));

// ---------------------------------------------------------------------------
// Feature: project templates (global search itself needs no new table — it
// queries existing projects/tasks/deliverables/risks directly via Postgres
// full-text search, see lib/search.ts).
// ---------------------------------------------------------------------------

// A point-in-time copy, not a live-linked structure — snapshot is a single jsonb blob
// (charter fields + phase/task skeleton + default custom fields/workflow stages) rather
// than a web of child tables, since there's nothing to keep in sync after it's saved.
export const projectTemplates = pgTable("project_templates", {
  id: cuid(),
  // null = usable by any organization (an Executa-provided starter template); set = private
  // to that org, same null-means-shared convention as roadmaps.organizationId.
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  snapshot: jsonb("snapshot").notNull(),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Feature: content templates for RFPs, SOWs, and status reports — the same
// reusable-template idea as projectTemplates, generalized with an entityType
// discriminator instead of forking the table three times. Two unrelated
// "kinds" share the shape: a SKELETON is a reusable starting-point snapshot of
// the entity's own pointer/summary fields (+ RFP scoring criteria), applied by
// the client when starting a new RFP/SOW; a STYLE_PRESET is just a named,
// reusable instruction string appended to the existing hardcoded AI system
// prompt for that entity's draft/generate flow (draftRfpContent, draft-sow,
// reportGenerator) — it never touches the entity's persisted fields. Status
// reports have no persisted section content to snapshot (see reportGenerator.ts
// — content is computed fresh from live portfolio data every time), so they
// only ever get STYLE_PRESET rows, never SKELETON.
// ---------------------------------------------------------------------------

export const contentTemplateEntityEnum = pgEnum("content_template_entity", ["RFP", "SOW", "STATUS_REPORT"]);
export const contentTemplateKindEnum = pgEnum("content_template_kind", ["SKELETON", "STYLE_PRESET"]);

export const contentTemplates = pgTable("content_templates", {
  id: cuid(),
  // null = shared/starter template usable by any organization, same convention as
  // projectTemplates.organizationId.
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  entityType: contentTemplateEntityEnum("entity_type").notNull(),
  kind: contentTemplateKindEnum("kind").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  snapshot: jsonb("snapshot").notNull(),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Feature: custom fields + per-project workflow configuration
// ---------------------------------------------------------------------------

export const customFieldEntityEnum = pgEnum("custom_field_entity", [
  "PROJECT",
  "TASK",
  "RISK",
  "DELIVERABLE",
]);

export const customFieldTypeEnum = pgEnum("custom_field_type", [
  "TEXT",
  "NUMBER",
  "DATE",
  "BOOLEAN",
  "SELECT",
  "MULTISELECT",
]);

// Definitions are org-wide by default (projectId null) so a company sets its vocabulary
// once; projectId set lets one project add a field just for itself without polluting every
// other project's forms.
export const customFieldDefinitions = pgTable("custom_field_definitions", {
  id: cuid(),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
  entity: customFieldEntityEnum("entity").notNull(),
  fieldKey: text("field_key").notNull(),
  label: text("label").notNull(),
  type: customFieldTypeEnum("type").notNull().default("TEXT"),
  options: text("options").array(), // SELECT / MULTISELECT choices
  required: boolean("required").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// EAV-lite: one row per (fieldDefinition, entity) pair. Adding a new custom field is a row
// insert into customFieldDefinitions, never a schema migration — the trade-off (values
// always stored as text, MULTISELECT comma-joined) is deliberate to avoid a migration every
// time someone wants a new field.
export const customFieldValues = pgTable(
  "custom_field_values",
  {
    id: cuid(),
    fieldDefinitionId: text("field_definition_id")
      .notNull()
      .references(() => customFieldDefinitions.id, { onDelete: "cascade" }),
    entityId: text("entity_id").notNull(),
    value: text("value"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    oneValuePerField: uniqueIndex("custom_field_values_field_entity_idx").on(t.fieldDefinitionId, t.entityId),
  })
);

// Per-project override of the fixed taskStatusEnum board columns. A project with no rows
// here still uses the hardcoded TODO/IN_PROGRESS/BLOCKED/DONE columns (see sprint board) —
// this is additive configuration, not a replacement of the default.
export const workflowStages = pgTable("workflow_stages", {
  id: cuid(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").notNull().default("#64748b"),
  isTerminal: boolean("is_terminal").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});

// ---------------------------------------------------------------------------
// Feature: automation rules engine
// ---------------------------------------------------------------------------

export const automationTriggerEnum = pgEnum("automation_trigger", [
  "TASK_STATUS_CHANGED",
  "TASK_ASSIGNED",
  "TASK_OVERDUE",
  "RISK_CREATED",
  "DELIVERABLE_APPROVED",
]);

// conditions/actions are jsonb rather than rigid columns because each trigger's event
// payload has a different shape (a TASK_OVERDUE rule cares about daysOverdue, a
// TASK_STATUS_CHANGED rule cares about fromStatus/toStatus) — same "event has its own
// shape" reasoning as automationRules.conditions below.
export const automationRules = pgTable("automation_rules", {
  id: cuid(),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }), // null = applies org-wide
  name: text("name").notNull(),
  trigger: automationTriggerEnum("trigger").notNull(),
  conditions: jsonb("conditions").notNull().default({}),
  // Ordered action list, e.g. [{"type":"NOTIFY","target":"ASSIGNEE"},{"type":"SET_STATUS","value":"BLOCKED"}]
  actions: jsonb("actions").notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastRunAt: timestamp("last_run_at"),
  runCount: integer("run_count").notNull().default(0),
});

// ---------------------------------------------------------------------------
// Feature: public API + outbound webhooks + GitHub task links
// ---------------------------------------------------------------------------

// Only a SHA-256 hash of the key is stored, same principle as users.passwordHash — the raw
// key is shown once at creation time in the UI and never again.
export const apiKeys = pgTable("api_keys", {
  id: cuid(),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // doubles as the "which application/integration is this" label
  hashedKey: text("hashed_key").notNull().unique(),
  keyPrefix: text("key_prefix").notNull(), // first chars shown in UI so a key can be identified without re-revealing it
  scopes: text("scopes").array().notNull().default([]),
  // Optional single-project lock, on top of the existing org-wide scoping -- null (the
  // pre-existing default) means the key can act on any project in its organization, same as
  // before this column existed. Set means the key can ONLY read/write that one project via the
  // public API (see isApiKeyAllowedForProject in lib/apiKeys.ts and its two call sites:
  // /api/public/v1/incidents and /api/public/v1/projects/[id]/tasks). This is what lets an
  // admin hand a specific external application a key that can only ever touch one project's
  // data, rather than every project the organization owns.
  projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
  // Configurable, no-code ticket routing: when set, an incident created via this key that
  // doesn't specify its own assigneeUserId is auto-assigned to this person instead of landing
  // unassigned. Lets an admin point an integration (e.g. a monitoring tool) at a specific
  // owner entirely from the Settings > Integrations UI -- the calling application never has to
  // know or pass a user id. Set-null: losing the user shouldn't break the key.
  defaultAssigneeUserId: text("default_assignee_user_id").references(() => users.id, { onDelete: "set null" }),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at"),
  revokedAt: timestamp("revoked_at"),
});

// A no-code alternative front door to the public incident API (#434-439): an org gets a
// dedicated inbound email address (e.g. via Resend's inbound-email feature), and any mail sent
// there becomes an incident with zero integration code -- just "email us at this address."
// Deliberately org-required (unlike apiKeys.organizationId, which can be null for an internal/
// unrestricted key) -- an inbound email address only ever makes sense scoped to one customer.
export const emailIntakeRoutes = pgTable("email_intake_routes", {
  id: cuid(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  // Optional single-project lock, same idea as apiKeys.projectId -- null means incidents from
  // this address land unlinked (internal-only) unless a project is picked.
  projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
  // The generated inbound address itself (see lib/emailIntake.ts generateInboundAddress) --
  // globally unique since it's the only thing standing in for authentication here: whoever
  // knows the address can file an incident, so it's random rather than a guessable pattern.
  inboundAddress: text("inbound_address").notNull().unique(),
  defaultSeverity: priorityEnum("default_severity").notNull().default("MEDIUM"),
  // Same no-code routing pattern as apiKeys.defaultAssigneeUserId -- an admin points this
  // address at a specific owner from the UI, the calling human never has to know a user id.
  defaultAssigneeUserId: text("default_assignee_user_id").references(() => users.id, { onDelete: "set null" }),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at"),
});

// Signing secret drives an X-Executa-Signature HMAC header on every delivery — same pattern
// Stripe/GitHub webhooks use, so a receiver can verify a payload wasn't spoofed.
export const webhooks = pgTable("webhooks", {
  id: cuid(),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  secret: text("secret").notNull(),
  events: text("events").array().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastDeliveryAt: timestamp("last_delivery_at"),
  lastDeliveryStatus: integer("last_delivery_status"),
});

// Lightweight link, not a synced mirror — v1 GitHub integration is "attach an issue/PR to a
// task and show it," not two-way status sync (that's a bigger, higher-maintenance build; see
// the product-strategy discussion on why GitHub goes first and stays shallow before Jira).
export const taskGithubLinks = pgTable("task_github_links", {
  id: cuid(),
  taskId: text("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  repo: text("repo").notNull(), // "owner/repo"
  issueOrPrNumber: integer("issue_or_pr_number").notNull(),
  linkType: text("link_type").notNull().default("ISSUE"), // ISSUE | PR
  url: text("url").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Feature: demand management (front door to Ideation)
// ---------------------------------------------------------------------------

export const demandStatusEnum = pgEnum("demand_status", [
  "SUBMITTED",
  "TRIAGED",
  "SCORED",
  "APPROVED",
  "DEFERRED",
  "REJECTED",
  "CONVERTED",
]);

export const demandTypeEnum = pgEnum("demand_type", [
  "STRATEGIC",
  "RUN_THE_BUSINESS",
  "COMPLIANCE",
  "ENHANCEMENT",
]);

// One row per raw request, from submission through triage/scoring/capacity-check/decision
// to (optionally) conversion into a real project that enters the existing Ideation gates.
// Deliberately shallow compared to `projects` — this is meant to be cheap to fill out, not
// a second Ideation form.
export const demandRequests = pgTable("demand_requests", {
  id: cuid(),
  // null = submitted without being tied to a specific client org (an internal ask); set =
  // that client organization's demand, same null-means-internal convention as projects.
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull(),
  // Optional -- kept separate from `description` (the problem statement) so the submitter can
  // articulate success criteria without cramming it into one field. Gives whoever triages (and
  // any future AI scoring) a cleaner signal than parsing it back out of a single paragraph.
  expectedOutcome: text("expected_outcome"),
  requestedByName: text("requested_by_name").notNull(),
  requestedByEmail: text("requested_by_email").notNull(),
  divisionId: text("division_id").references(() => divisions.id, { onDelete: "set null" }),
  type: demandTypeEnum("type"),
  status: demandStatusEnum("status").notNull().default("SUBMITTED"),

  // Triage
  triageNotes: text("triage_notes"),
  isDuplicateOfId: text("is_duplicate_of_id").references((): AnyPgColumn => demandRequests.id, { onDelete: "set null" }),

  // Scoring — t-shirt-light, intentionally coarser than the post-conversion
  // projects.feasibilityScore; this only needs to be good enough to rank the backlog.
  businessValueScore: integer("business_value_score"), // 1-5
  urgencyScore: integer("urgency_score"), // 1-5
  effortTshirtSize: text("effort_tshirt_size"), // S / M / L / XL
  priorityScore: real("priority_score"), // computed ranking score, recalculated on any score edit

  // Capacity check, filled in at decision time by whoever reviews the backlog against
  // current resource/rate-card capacity.
  capacityNotes: text("capacity_notes"),

  // Decision
  decisionReason: text("decision_reason"),
  decidedBy: text("decided_by"),
  decidedAt: timestamp("decided_at"),

  // Conversion — set once promoted into a real project, which then enters the existing
  // Ideation gates unchanged. This table's job ends here; nothing downstream reads it.
  convertedProjectId: text("converted_project_id").references(() => projects.id, { onDelete: "set null" }),
  convertedAt: timestamp("converted_at"),

  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const demandRequestsRelations = relations(demandRequests, ({ one }) => ({
  organization: one(organizations, { fields: [demandRequests.organizationId], references: [organizations.id] }),
  convertedProject: one(projects, { fields: [demandRequests.convertedProjectId], references: [projects.id] }),
}));

export const projectTemplatesRelations = relations(projectTemplates, ({ one }) => ({
  organization: one(organizations, { fields: [projectTemplates.organizationId], references: [organizations.id] }),
}));

export const workflowStagesRelations = relations(workflowStages, ({ one }) => ({
  project: one(projects, { fields: [workflowStages.projectId], references: [projects.id] }),
}));

export const automationRulesRelations = relations(automationRules, ({ one }) => ({
  project: one(projects, { fields: [automationRules.projectId], references: [projects.id] }),
}));

export const customFieldValuesRelations = relations(customFieldValues, ({ one }) => ({
  fieldDefinition: one(customFieldDefinitions, {
    fields: [customFieldValues.fieldDefinitionId],
    references: [customFieldDefinitions.id],
  }),
}));
