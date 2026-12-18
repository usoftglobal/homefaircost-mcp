#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  auditContractorQuote,
  compareWarrantyVsCash,
  estimateRepairCost,
  evaluateApplianceRepairVsReplace,
  getStateTradeWages,
  listCatalogSummary,
} from "../src/engine.js";
import { startStdioMcpServer } from "../src/mcp-server.js";
import { MCP_TOOLS, dispatchToolCall } from "../src/tools.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8"));

function parseFlags(argv) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { flags, positionals };
}

function asBool(v) {
  if (v === true) return true;
  if (typeof v === "string") return ["1", "true", "yes"].includes(v.toLowerCase());
  return false;
}

function formatTable(headers, rows) {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => String(r[i] ?? "").length))
  );
  const line = (cols) => cols.map((c, i) => String(c ?? "").padEnd(widths[i])).join("  ");
  return [line(headers), widths.map((w) => "-".repeat(w)).join("  "), ...rows.map(line)].join("\n");
}

function printHelp() {
  console.log(`${pkg.name} v${pkg.version} — US Home Repair Cost, BLS Trade Wages & Home Warranty CLI & MCP Server
Backed by https://homefaircost.com/

Usage:
  homefaircost-mcp                        Start stdio MCP server (default)
  homefaircost-mcp mcp                    Start stdio MCP server
  homefaircost-mcp estimate [options]     Estimate state-localized home repair cost (BLS May 2025)
  homefaircost-mcp audit [options]        Audit a contractor quote against state fair bands
  homefaircost-mcp warranty [options]     Compare 3-year Home Warranty vs. HYSA Cash Reserve
  homefaircost-mcp wages [options]        Query official BLS May 2025 state trade wages
  homefaircost-mcp appliance [options]    Run 50% appliance repair-vs-replace check
  homefaircost-mcp catalog [options]      List 18 projects, 7 trades, 8 warranty providers & 8 appliances

Options:
  --project <slug>        Project slug (roof-replacement, hvac-replacement, water-heater-replacement, ...)
  --state <code>          2-letter US state code (TX, CA, MA, NY, WA, DC) or US
  --scale <number>        Project scale (sq ft, linear ft, tons, windows)
  --tier <id>             Material/equipment tier ID
  --complexity <id>       Site complexity ID
  --quote <usd>           Contractor quote USD (for audit)
  --provider <slug>       Warranty provider slug (for warranty)
  --hvac-age <yrs>        HVAC age in years (default: 10)
  --wh-age <yrs>          Water heater age in years (default: 7)
  --app-age <yrs>         Appliances average age in years (default: 7)
  --apr <pct>             HYSA APR % (default: 4.0)
  --trade <slug>          BLS trade slug (roofers, hvac-mechanics, plumbers, electricians, carpenters, pest-control, landscaping)
  --appliance <slug>      Appliance slug (refrigerator, dishwasher, central-ac, ...)
  --age <yrs>             Appliance age in years
  --repair <usd>          Appliance repair quote USD
  --json                  Output machine-readable JSON
  --help, -h              Show this help message
  --version, -v           Show version
`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === "mcp" || args[0] === "serve" || args[0] === "--mcp") {
    startStdioMcpServer({
      name: pkg.name,
      version: pkg.version,
      tools: MCP_TOOLS,
      callTool: dispatchToolCall,
    });
    return;
  }

  if (args.includes("--help") || args.includes("-h") || args[0] === "help") {
    printHelp();
    return;
  }

  if (args.includes("--version") || args.includes("-v")) {
    console.log(pkg.version);
    return;
  }

  const cmd = args[0];
  const { flags, positionals } = parseFlags(args.slice(1));
  const wantJson = asBool(flags.json);

  try {
    if (cmd === "estimate") {
      const result = estimateRepairCost({
        project: String(flags.project ?? positionals[0] ?? "hvac-replacement"),
        state: String(flags.state ?? "US"),
        scale: flags.scale !== undefined ? Number(flags.scale) : undefined,
        tierId: typeof flags.tier === "string" ? flags.tier : undefined,
        complexityId: typeof flags.complexity === "string" ? flags.complexity : undefined,
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`${result.projectName} — ${result.stateName} (${result.scale} ${result.scaleUnit}, ${result.tierLabel})`);
        console.log(`  Fair Total Range:  $${result.totalLow.toLocaleString("en-US")} – $${result.totalHigh.toLocaleString("en-US")} (Median: $${result.totalMedian.toLocaleString("en-US")})`);
        console.log(`  Labor (${result.laborSharePct}%):      $${result.laborMedian.toLocaleString("en-US")} (${result.laborHours} hrs @ $${result.primaryTrade.billableRateMedian}/hr billable)`);
        console.log(`  Materials (${result.materialSharePct}%):  $${result.materialMedian.toLocaleString("en-US")}`);
        console.log(`  Permits/Disp (${result.permitSharePct}%): $${result.permitMedian.toLocaleString("en-US")}`);
        console.log(`  vs US Median:      ${result.diffVsUsDollars >= 0 ? "+" : ""}$${result.diffVsUsDollars.toLocaleString("en-US")} (${result.diffVsUsPct >= 0 ? "+" : ""}${result.diffVsUsPct}%)`);
        console.log(`  BLS Anchor:        ${result.primaryTrade.title} (SOC ${result.primaryTrade.socCode}) $${result.primaryTrade.blsHourlyMedian.toFixed(2)}/hr × ${result.primaryTrade.burdenMultiplier}x`);
        console.log(`  Reference:         ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "audit") {
      const result = auditContractorQuote({
        project: String(flags.project ?? positionals[0] ?? "hvac-replacement"),
        state: String(flags.state ?? "TX"),
        quotedUsd: Number(flags.quote ?? positionals[1]),
        scale: flags.scale !== undefined ? Number(flags.scale) : undefined,
        tierId: typeof flags.tier === "string" ? flags.tier : undefined,
        complexityId: typeof flags.complexity === "string" ? flags.complexity : undefined,
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`[${result.badgeLabel}] ${result.headline}`);
        console.log(`  Fair Band:  $${result.estimate.totalLow.toLocaleString("en-US")} – $${result.estimate.totalHigh.toLocaleString("en-US")} (Median: $${result.estimate.totalMedian.toLocaleString("en-US")})`);
        console.log(`  Analysis:   ${result.explanation}`);
        console.log(`  Reference:  ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "warranty") {
      const result = compareWarrantyVsCash({
        state: String(flags.state ?? "TX"),
        hvacAgeYears: flags["hvac-age"] !== undefined ? Number(flags["hvac-age"]) : 10,
        waterHeaterAgeYears: flags["wh-age"] !== undefined ? Number(flags["wh-age"]) : 7,
        appliancesAgeYears: flags["app-age"] !== undefined ? Number(flags["app-age"]) : 7,
        providerSlug: String(flags.provider ?? "choice-home-warranty"),
        hysaAprPct: flags.apr !== undefined ? Number(flags.apr) : 4.0,
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`3-Year Home Warranty vs. Cash Reserve (${result.stateCode}) — ${result.headlineVerdict}`);
        console.log(`  Selected: ${result.selectedProvider.name} -> $${result.selectedProvider.warrantyNet3YrOutOfPocketUsd.toLocaleString("en-US")} 3-yr net (Premiums $${result.selectedProvider.premiums3YrUsd}, Fees $${result.selectedProvider.serviceFees3YrUsd}, Cap Gaps $${result.selectedProvider.capGaps3YrUsd})`);
        console.log(`  Cash + ${result.cashReserve.hysaAprPct}% HYSA -> $${result.cashReserve.cashNet3YrOutOfPocketUsd.toLocaleString("en-US")} 3-yr net (Expected repairs $${result.cashReserve.cashGrossRepairs3YrUsd} - $${result.cashReserve.hysaInterestEarned3YrUsd} interest)`);
        if (result.selectedProvider.stateAvailabilityWarning) {
          console.log(`  Warning: ${result.selectedProvider.stateAvailabilityWarning}`);
        }
        console.log("");
        console.log(
          formatTable(
            ["Provider", "Monthly", "Fee", "HVAC Cap", "3Y Net", "Avail"],
            result.providersRanked.map((p) => [
              p.name,
              `$${p.monthlyPremiumUsd}`,
              `$${p.serviceFeeUsd}`,
              p.hvacCapLabel,
              `$${p.warrantyNet3YrUsd.toLocaleString("en-US")}`,
              p.availableInState ? "Yes" : "No",
            ])
          )
        );
        console.log(`\nReference: ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "wages") {
      const result = getStateTradeWages({
        trade: String(flags.trade ?? positionals[0] ?? "hvac-mechanics"),
        state: typeof flags.state === "string" ? flags.state : positionals[1],
        topN: flags.top !== undefined ? Number(flags.top) : 10,
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else if (result.topStates) {
        console.log(`${result.tradeTitle} (SOC ${result.socCode}) — BLS ${result.surveyPeriod} (US Median $${result.national.blsHourlyMedian.toFixed(2)}/hr, Spread ${result.interstateSpreadRatio}x)`);
        console.log(
          formatTable(
            ["State", "BLS Median", "P25–P75", "Billable Med", "Index vs US"],
            result.topStates.map((s) => [
              `${s.stateCode} (${s.stateName})`,
              `$${s.blsHourlyMedian.toFixed(2)}/hr`,
              `$${s.blsHourlyP25.toFixed(2)}–$${s.blsHourlyP75.toFixed(2)}`,
              `$${s.billableRateMedian}/hr`,
              `${s.indexVsUs.toFixed(2)}x`,
            ])
          )
        );
        console.log(`\nReference: ${result.sourceUrl}`);
      } else {
        console.log(`${result.tradeTitle} (SOC ${result.socCode}) — ${result.stateName} (BLS ${result.surveyPeriod})`);
        console.log(`  BLS W-2 Hourly:   $${result.blsHourlyMedian.toFixed(2)}/hr (P25 $${result.blsHourlyP25.toFixed(2)} – P75 $${result.blsHourlyP75.toFixed(2)})`);
        console.log(`  Billable Rate:    $${result.billableRateMedian}/hr (${result.burdenMultiplier}x burden; range $${result.billableRateLow}–$${result.billableRateHigh}/hr)`);
        console.log(`  Index vs US:      ${result.indexVsUs.toFixed(3)}x (US median $${result.usNationalMedian.toFixed(2)}/hr)`);
        console.log(`  Reference:        ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "appliance") {
      const result = evaluateApplianceRepairVsReplace({
        appliance: String(flags.appliance ?? positionals[0] ?? "refrigerator"),
        ageYears: Number(flags.age ?? 8),
        repairQuoteUsd: Number(flags.repair ?? 450),
        replacementCostUsd: flags.replace !== undefined ? Number(flags.replace) : undefined,
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`${result.applianceName} -> Recommendation: ${result.recommendation.toUpperCase()}`);
        console.log(`  ${result.rationale}`);
        console.log(`  Warranty Note: ${result.warrantyNote}`);
        console.log(`  Reference:     ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "catalog") {
      const result = listCatalogSummary();
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`HomeFairCost Catalog — BLS ${result.surveyPeriod} (${result.stateCount} jurisdictions, ${result.projects.length} projects, ${result.trades.length} trades, ${result.warrantyProviders.length} warranty providers, ${result.appliances.length} appliances)`);
        console.log(
          formatTable(
            ["Project Slug", "Name", "Primary Trade", "Default Scale"],
            result.projects.map((p) => [p.slug, p.name, p.primaryTrade, `${p.defaultScale} ${p.scaleUnit}`])
          )
        );
        console.log(`\nReference: ${result.sourceUrl}`);
      }
      return;
    }

    console.error(`Unknown command: ${cmd}. Run "homefaircost-mcp --help" for usage.`);
    process.exit(1);
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

main();
