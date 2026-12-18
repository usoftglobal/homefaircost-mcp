import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  auditContractorQuote,
  compareWarrantyVsCash,
  estimateRepairCost,
  evaluateApplianceRepairVsReplace,
  getStateTradeWages,
  listCatalogSummary,
} from "../src/engine.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = join(__dirname, "..", "bin", "cli.js");

test("catalog includes 7 BLS May 2025 trades, 18 projects, 8 warranty providers, 51 jurisdictions", () => {
  const cat = listCatalogSummary();
  assert.equal(cat.surveyPeriod, "May 2025");
  assert.equal(cat.stateCount, 51);
  assert.equal(cat.trades.length, 7);
  assert.equal(cat.projects.length, 18);
  assert.equal(cat.warrantyProviders.length, 8);
  assert.equal(cat.appliances.length, 8);
});

test("authentic BLS May 2025 state wages preserve suppressed null employment and real medians", () => {
  const maPlumb = getStateTradeWages({ trade: "plumbers", state: "MA" });
  assert.equal(maPlumb.blsHourlyMedian, 45.14);
  const waElec = getStateTradeWages({ trade: "electricians", state: "WA" });
  assert.equal(waElec.blsHourlyMedian, 45.78);
  const caPest = getStateTradeWages({ trade: "pest-control", state: "CA" });
  assert.equal(caPest.blsHourlyMedian, 22.69);
  assert.equal(caPest.blsEmployment, null);
});

test("state repair cost estimate reflects interstate BLS wage spread (MA > TX)", () => {
  const tx = estimateRepairCost({ project: "roof-replacement", state: "TX", scale: 2000 });
  const ma = estimateRepairCost({ project: "roof-replacement", state: "MA", scale: 2000 });
  assert.ok(ma.totalMedian > tx.totalMedian);
  assert.ok(tx.totalLow < tx.totalMedian && tx.totalMedian < tx.totalHigh);
});

test("contractor quote audit classifies fair and high-markup quotes accurately", () => {
  const est = estimateRepairCost({ project: "hvac-replacement", state: "TX" });
  const fair = auditContractorQuote({
    project: "hvac-replacement",
    state: "TX",
    quotedUsd: est.totalMedian,
  });
  assert.equal(fair.grade, "fair");
  const high = auditContractorQuote({
    project: "hvac-replacement",
    state: "TX",
    quotedUsd: Math.round(est.totalHigh * 1.45),
  });
  assert.equal(high.grade, "high-markup");
});

test("home warranty vs cash math flags Washington state exclusion for Choice and Select $500 cap gap", () => {
  const wa = compareWarrantyVsCash({
    state: "WA",
    hvacAgeYears: 13,
    waterHeaterAgeYears: 10,
    appliancesAgeYears: 9,
    providerSlug: "choice-home-warranty",
  });
  assert.equal(wa.selectedProvider.isAvailableInState, false);
  assert.ok(wa.selectedProvider.stateAvailabilityWarning.includes("NOT available in WA"));
  const select = compareWarrantyVsCash({
    state: "TX",
    hvacAgeYears: 12,
    waterHeaterAgeYears: 10,
    appliancesAgeYears: 10,
    providerSlug: "select-home-warranty",
  });
  assert.ok(select.selectedProvider.capGaps3YrUsd > 500);
});

test("appliance 50% rule recommends replacing old expensive failure and repairing young minor issue", () => {
  const replace = evaluateApplianceRepairVsReplace({
    appliance: "dishwasher",
    ageYears: 8,
    repairQuoteUsd: 520,
  });
  assert.equal(replace.recommendation, "replace");
  const repair = evaluateApplianceRepairVsReplace({
    appliance: "refrigerator",
    ageYears: 3,
    repairQuoteUsd: 260,
  });
  assert.equal(repair.recommendation, "repair");
});

test("CLI --json and MCP stdio JSON-RPC 2.0 server work end-to-end", () => {
  const cli = spawnSync(
    process.execPath,
    [CLI_PATH, "estimate", "--project", "water-heater-replacement", "--state", "CA", "--json"],
    { encoding: "utf8" }
  );
  assert.equal(cli.status, 0, cli.stderr);
  const parsed = JSON.parse(cli.stdout);
  assert.equal(parsed.stateCode, "CA");
  assert.ok(parsed.totalMedian > 1000);

  const reqs = [
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    }),
    JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "compare_warranty_vs_cash",
        arguments: { state: "TX", hvacAgeYears: 12, waterHeaterAgeYears: 8, appliancesAgeYears: 8 },
      },
    }),
  ].join("\n") + "\n";

  const mcp = spawnSync(process.execPath, [CLI_PATH, "mcp"], { input: reqs, encoding: "utf8" });
  assert.equal(mcp.status, 0, mcp.stderr);
  const lines = mcp.stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 3);
  assert.equal(lines[0].result.serverInfo.name, "homefaircost-mcp");
  assert.equal(lines[1].result.tools.length, 6);
  assert.equal(lines[2].result.structuredContent.providersRanked.length, 8);
});
