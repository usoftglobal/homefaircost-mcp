import {
  auditContractorQuote,
  compareWarrantyVsCash,
  estimateRepairCost,
  evaluateApplianceRepairVsReplace,
  getStateTradeWages,
  listCatalogSummary,
} from "./engine.js";

export const MCP_TOOLS = [
  {
    name: "estimate_repair_cost",
    description:
      "Estimate state-localized US home repair or remodel cost (labor, materials, permits, low/median/high range, and delta vs US national median) across 18 projects and 50 states + DC using official BLS May 2025 OEWS trade wages.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description:
            "Repair project slug (e.g. roof-replacement, hvac-replacement, water-heater-replacement, electrical-panel-upgrade, window-replacement, bathroom-remodel, ac-repair, tree-removal).",
        },
        state: {
          type: "string",
          description: "2-letter US state code (e.g. TX, CA, MA, NY, WA, DC) or 'US' for national baseline. Default: US.",
        },
        scale: {
          type: "number",
          description: "Optional project size in project scale units (e.g. sq ft, linear ft, tons, windows).",
        },
        tierId: {
          type: "string",
          description: "Optional material/equipment tier ID (varies by project; defaults to mid-grade).",
        },
        complexityId: {
          type: "string",
          description: "Optional site complexity ID (defaults to standard).",
        },
      },
      required: ["project"],
    },
  },
  {
    name: "audit_contractor_quote",
    description:
      "Audit a contractor's bid against state-localized BLS May 2025 trade labor and wholesale material floors, returning grade (below-typical, fair, above-average, high-markup), dollar/percent delta, and itemized breakdown.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Repair project slug (e.g. hvac-replacement, roof-replacement, water-heater-replacement).",
        },
        state: {
          type: "string",
          description: "2-letter US state code (e.g. TX, CA, FL) or 'US'. Default: US.",
        },
        quotedUsd: {
          type: "number",
          description: "The contractor's quoted price in USD.",
        },
        scale: { type: "number", description: "Optional project size." },
        tierId: { type: "string", description: "Optional material/equipment tier ID." },
        complexityId: { type: "string", description: "Optional site complexity ID." },
      },
      required: ["project", "quotedUsd"],
    },
  },
  {
    name: "compare_warranty_vs_cash",
    description:
      "Run 3-year Home Warranty vs. High-Yield Cash Reserve (HYSA) breakeven analysis across all 8 audited US home warranty providers (Choice, AHS, AFC, Select, Liberty, First American, 2-10, Cinch), incorporating state BLS repair labor, equipment ages, payout caps ($500 Select trap vs uncapped First American), code-upgrade exclusions, and state exclusions.",
    inputSchema: {
      type: "object",
      properties: {
        state: { type: "string", description: "2-letter US state code (e.g. TX, WA, NY, CA). Default: TX." },
        hvacAgeYears: { type: "number", description: "Age of central HVAC system in years (0–20). Default: 10." },
        waterHeaterAgeYears: { type: "number", description: "Age of water heater in years (0–18). Default: 7." },
        appliancesAgeYears: { type: "number", description: "Average age of kitchen/laundry appliances (0–18). Default: 7." },
        providerSlug: {
          type: "string",
          description:
            "Primary warranty provider slug to benchmark (choice-home-warranty, american-home-shield, afc-home-warranty, select-home-warranty, liberty-home-guard, first-american-home-warranty, 2-10-home-buyers-warranty, cinch-home-services).",
        },
        hysaAprPct: { type: "number", description: "HYSA annual percentage yield (0–8). Default: 4.0." },
        includeCodeUpgradeBuffer: {
          type: "boolean",
          description: "Include non-covered municipal code upgrade & disposal costs. Default: true.",
        },
      },
    },
  },
  {
    name: "get_state_trade_wages",
    description:
      "Look up official US Bureau of Labor Statistics (BLS May 2025 OEWS) hourly W-2 wages (P25, median, P75), shop burden multiplier, and estimated billable contractor rates across 7 residential trades and 50 states + DC.",
    inputSchema: {
      type: "object",
      properties: {
        trade: {
          type: "string",
          description:
            "Trade slug or SOC code (roofers, hvac-mechanics, plumbers, electricians, carpenters, pest-control, landscaping).",
        },
        state: {
          type: "string",
          description: "2-letter US state code, 'US', or omit/'all' to return highest/lowest state rankings.",
        },
        topN: {
          type: "number",
          description: "Number of top-wage states to return when state is omitted/'all' (default: 10).",
        },
      },
      required: ["trade"],
    },
  },
  {
    name: "evaluate_appliance_repair_vs_replace",
    description:
      "Evaluate the 50% appliance repair-vs-replace rule across 8 major residential appliances (refrigerator, washing-machine, clothes-dryer, dishwasher, oven-range, built-in-microwave, water-heater, central-ac).",
    inputSchema: {
      type: "object",
      properties: {
        appliance: {
          type: "string",
          description: "Appliance slug (refrigerator, washing-machine, clothes-dryer, dishwasher, oven-range, built-in-microwave, water-heater, central-ac).",
        },
        ageYears: { type: "number", description: "Current age of the unit in years." },
        repairQuoteUsd: { type: "number", description: "Estimated repair bill in USD." },
        replacementCostUsd: {
          type: "number",
          description: "Optional custom installed replacement cost USD (defaults to national mid-grade installed average).",
        },
      },
      required: ["appliance", "ageYears", "repairQuoteUsd"],
    },
  },
  {
    name: "list_homefaircost_catalog",
    description:
      "List all 18 supported home repair projects, 7 BLS residential trades, 8 US home warranty providers, and 8 appliance models in the HomeFairCost dataset.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

export function dispatchToolCall(toolName, args = {}) {
  switch (toolName) {
    case "estimate_repair_cost":
      return estimateRepairCost(args);
    case "audit_contractor_quote":
      return auditContractorQuote(args);
    case "compare_warranty_vs_cash":
      return compareWarrantyVsCash(args);
    case "get_state_trade_wages":
      return getStateTradeWages(args);
    case "evaluate_appliance_repair_vs_replace":
      return evaluateApplianceRepairVsReplace(args);
    case "list_homefaircost_catalog":
      return listCatalogSummary();
    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}
