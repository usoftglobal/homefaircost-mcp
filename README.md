# homefaircost-mcp

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-usoftglobal-homefaircost-mcp-6cd651c6/badge.svg)](https://www.tensorblock.co/mcp/servers/github-usoftglobal-homefaircost-mcp-6cd651c6)

Open-source, zero-dependency **CLI & Model Context Protocol (MCP) server** for US home repair & remodel cost estimation, contractor quote auditing, official **BLS May 2025 OEWS** residential trade wage lookups across 50 states + DC, and 3-year **Home Warranty vs. Cash Reserve (HYSA)** breakeven math.

Powered by the phone-free, zero-lead-gen dataset from **[HomeFairCost.com](https://homefaircost.com/)**.

## Included Data & Calculators

- **Official BLS May 2025 OEWS Trade Wages**: 7 residential trades (Roofers, HVAC Mechanics, Plumbers, Electricians, Carpenters, Pest Control, Landscaping) across **50 states + DC**, preserving exact `null` cells where BLS suppresses counts.
- **18 Home Repair & Remodel Projects**: Roof Replacement, Metal Roof, Roof Repair, HVAC Replacement, Heat Pump, AC Replacement, AC Repair, Furnace, Water Heater, Tankless Water Heater, Electrical Panel Upgrade, Window Replacement, Bathroom Remodel, Fence, Driveway Paving, Tree Removal, Pest Control, and Termite Treatment.
- **8 Audited US Home Warranty Providers**: Choice Home Warranty, American Home Shield (AHS), AFC Home Warranty, Select Home Warranty (exposing the $500 per-item cap), Liberty Home Guard, First American (uncapped core systems), 2-10 Home Buyers Warranty, and Cinch Home Services — with exact state exclusions (WA, NY, AK, DC, etc.).
- **50% Appliance Repair-vs-Replace Rule**: 8 major appliances with typical lifespans, common repair cost bands, and warranty coverage gotchas.

## Quick Start (CLI)

Requires Node.js >= 20. Zero external runtime dependencies.

```bash
# Estimate a 2,000 sq ft roof replacement in Texas vs Massachusetts
npx homefaircost-mcp estimate --project roof-replacement --state TX --scale 2000
npx homefaircost-mcp estimate --project roof-replacement --state MA --scale 2000 --json

# Audit a contractor's HVAC replacement quote in California
npx homefaircost-mcp audit --project hvac-replacement --state CA --quote 18500

# Compare 3-year Home Warranty vs 4.0% HYSA Cash Reserve
npx homefaircost-mcp warranty --state TX --hvac-age 12 --wh-age 8 --app-age 8 --provider american-home-shield

# Look up BLS May 2025 electrician wages across US states
npx homefaircost-mcp wages --trade electricians

# Evaluate the 50% appliance repair-vs-replace rule
npx homefaircost-mcp appliance --appliance dishwasher --age 8 --repair 480
```

## MCP Server Configuration

Add to **Claude Desktop**, **Cursor**, **Windsurf**, or any MCP-compatible client:

```json
{
  "mcpServers": {
    "homefaircost": {
      "command": "npx",
      "args": ["-y", "homefaircost-mcp"]
    }
  }
}
```

### Exposed MCP Tools

1. **`estimate_repair_cost`** — State-localized labor, materials, permits, low/median/high total cost, and delta vs. US national median across 18 projects.
2. **`audit_contractor_quote`** — Benchmark any contractor bid (`below-typical`, `fair`, `above-average`, `high-markup`) against state BLS labor and wholesale material floors.
3. **`compare_warranty_vs_cash`** — 3-year Home Warranty vs. HYSA Cash Reserve math across all 8 providers with cap-gap and state-exclusion checks.
4. **`get_state_trade_wages`** — Official BLS May 2025 W-2 hourly wages (P25/median/P75) and contractor billable rates across 7 trades × 50 states + DC.
5. **`evaluate_appliance_repair_vs_replace`** — 50% repair-vs-replace rule across 8 major residential appliances.
6. **`list_homefaircost_catalog`** — List all supported projects, trades, warranty providers, and appliances.

## Interactive Web Calculators & Methodology

- Home repair cost directory (18 projects × 50 states): [https://homefaircost.com/costs](https://homefaircost.com/costs)
- Free contractor quote checker (no phone number required): [https://homefaircost.com/quote-check](https://homefaircost.com/quote-check)
- 3-Year Home Warranty vs. Cash Reserve calculator: [https://homefaircost.com/warranty-vs-cash](https://homefaircost.com/warranty-vs-cash)
- 8-provider Home Warranty cap matrix: [https://homefaircost.com/home-warranty](https://homefaircost.com/home-warranty)
- 50-state BLS May 2025 trade wages directory: [https://homefaircost.com/states](https://homefaircost.com/states)
- Methodology & BLS source documentation: [https://homefaircost.com/methodology](https://homefaircost.com/methodology)

## License

MIT © 2026 [HomeFairCost](https://homefaircost.com/)
