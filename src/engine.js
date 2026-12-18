import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "..", "data");

const BLS_WAGES = JSON.parse(readFileSync(join(DATA_DIR, "bls-may-2025-wages.json"), "utf8"));
const PROJECTS = JSON.parse(readFileSync(join(DATA_DIR, "projects.json"), "utf8"));
const PROVIDERS = JSON.parse(readFileSync(join(DATA_DIR, "providers.json"), "utf8"));
const TRADES = JSON.parse(readFileSync(join(DATA_DIR, "trades.json"), "utf8"));
const STATES = JSON.parse(readFileSync(join(DATA_DIR, "states.json"), "utf8"));
const APPLIANCES = JSON.parse(readFileSync(join(DATA_DIR, "appliances.json"), "utf8"));

const TRADE_BY_SLUG = Object.fromEntries(TRADES.map((t) => [t.slug, t]));

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

function roundMoney(n) {
  if (!Number.isFinite(n)) return 0;
  if (Math.abs(n) >= 1000) return Math.round(n / 10) * 10;
  return Math.round(n);
}

function resolveTradeDef(tradeQuery) {
  const key = String(tradeQuery || "").trim().toLowerCase();
  const found = TRADES.find(
    (t) =>
      t.slug === key ||
      t.erpSlug === key ||
      t.socCode === key ||
      t.shortTitle.toLowerCase() === key
  );
  if (!found) {
    const valid = TRADES.map((t) => t.slug).join(", ");
    throw new Error(`Unknown trade "${tradeQuery}". Valid trades: ${valid}`);
  }
  return found;
}

function resolveProject(projectSlug) {
  const key = String(projectSlug || "").trim().toLowerCase();
  const found = PROJECTS.find((p) => p.slug === key || p.name.toLowerCase() === key);
  if (!found) {
    const valid = PROJECTS.map((p) => p.slug).join(", ");
    throw new Error(`Unknown repair project "${projectSlug}". Valid projects: ${valid}`);
  }
  return found;
}

function resolveStateCode(rawState) {
  const s = String(rawState || "US").trim();
  if (!s || s.toUpperCase() === "US") return "US";
  const upper = s.toUpperCase();
  if (STATES.some((st) => st.code === upper)) return upper;
  const lower = s.toLowerCase();
  const byName = STATES.find((st) => st.name.toLowerCase() === lower || st.slug === lower);
  if (byName) return byName.code;
  throw new Error(`Unknown US state "${rawState}". Use a 2-letter USPS code (e.g. TX, CA, NY, DC) or "US".`);
}

function findBlsTradeRecord(tradeSlug) {
  const def = TRADE_BY_SLUG[tradeSlug];
  return BLS_WAGES.trades.find(
    (t) => t.soc_code === def.socCode || t.slug === def.erpSlug || t.slug === tradeSlug
  );
}

export function resolveTradeRate(tradeQuery, stateInput = "US") {
  const def = resolveTradeDef(tradeQuery);
  const code = resolveStateCode(stateInput);
  const record = findBlsTradeRecord(def.slug);
  const stateObj = STATES.find((s) => s.code === code);
  const stateName = code === "US" ? "United States (National)" : stateObj?.name ?? code;

  const natMedian = record?.national?.h_median ?? 25;
  const natP25 = record?.national?.h_p25 ?? Number((natMedian * 0.82).toFixed(2));
  const natP75 = record?.national?.h_p75 ?? Number((natMedian * 1.22).toFixed(2));
  const natMean = record?.national?.h_mean ?? null;
  const natEmp = record?.national?.emp ?? null;
  const mult = def.burdenMultiplier;

  if (code === "US" || !record) {
    return {
      surveyPeriod: BLS_WAGES.survey_period,
      tradeSlug: def.slug,
      socCode: def.socCode,
      tradeTitle: def.title,
      stateCode: "US",
      stateName,
      isStateSuppressedFallback: false,
      blsHourlyP25: natP25,
      blsHourlyMedian: natMedian,
      blsHourlyP75: natP75,
      blsHourlyMean: natMean,
      blsEmployment: natEmp,
      usNationalMedian: natMedian,
      indexVsUs: 1.0,
      burdenMultiplier: mult,
      billableRateLow: Math.round(natP25 * mult),
      billableRateMedian: Math.round(natMedian * mult),
      billableRateHigh: Math.round(natP75 * mult),
      seriesId: null,
      sourceUrl: `https://homefaircost.com/trades/${def.slug}`,
    };
  }

  const st = record.states?.[code];
  const hasStateMedian = typeof st?.h_median === "number" && Number.isFinite(st.h_median);
  const hMedian = hasStateMedian ? st.h_median : natMedian;
  const hP25 =
    typeof st?.h_p25 === "number" && Number.isFinite(st.h_p25)
      ? st.h_p25
      : Number((hMedian * (natP25 / natMedian)).toFixed(2));
  const hP75 =
    typeof st?.h_p75 === "number" && Number.isFinite(st.h_p75)
      ? st.h_p75
      : Number((hMedian * (natP75 / natMedian)).toFixed(2));
  const hMean =
    typeof st?.h_mean === "number" && Number.isFinite(st.h_mean) ? st.h_mean : null;
  const emp = typeof st?.emp === "number" && Number.isFinite(st.emp) ? st.emp : null;
  const indexVsUs =
    typeof st?.index_vs_us === "number" && Number.isFinite(st.index_vs_us)
      ? st.index_vs_us
      : Number((hMedian / natMedian).toFixed(3));

  return {
    surveyPeriod: BLS_WAGES.survey_period,
    tradeSlug: def.slug,
    socCode: def.socCode,
    tradeTitle: def.title,
    stateCode: code,
    stateName,
    isStateSuppressedFallback: !hasStateMedian,
    blsHourlyP25: hP25,
    blsHourlyMedian: hMedian,
    blsHourlyP75: hP75,
    blsHourlyMean: hMean,
    blsEmployment: emp,
    usNationalMedian: natMedian,
    indexVsUs,
    burdenMultiplier: mult,
    billableRateLow: Math.round(hP25 * mult),
    billableRateMedian: Math.round(hMedian * mult),
    billableRateHigh: Math.round(hP75 * mult),
    seriesId: st?.series_id ?? null,
    sourceUrl: `https://homefaircost.com/states/${stateObj?.slug ?? code.toLowerCase()}`,
  };
}

export function getStateTradeWages({ trade = "hvac-mechanics", state = null, topN = 10 } = {}) {
  const def = resolveTradeDef(trade);
  if (state && String(state).toLowerCase() !== "all") {
    return resolveTradeRate(def.slug, state);
  }
  const national = resolveTradeRate(def.slug, "US");
  const all = STATES.map((st) => resolveTradeRate(def.slug, st.code)).sort(
    (a, b) => b.blsHourlyMedian - a.blsHourlyMedian
  );
  const measured = all.filter((s) => !s.isStateSuppressedFallback);
  const highest = measured[0] ?? all[0];
  const lowest = measured[measured.length - 1] ?? all[all.length - 1];
  const spreadRatio = Number((highest.blsHourlyMedian / Math.max(1, lowest.blsHourlyMedian)).toFixed(2));
  const limit = clamp(Math.round(Number(topN) || 10), 1, 51);

  return {
    surveyPeriod: BLS_WAGES.survey_period,
    tradeSlug: def.slug,
    socCode: def.socCode,
    tradeTitle: def.title,
    national,
    highestState: highest,
    lowestState: lowest,
    interstateSpreadRatio: spreadRatio,
    stateCount: all.length,
    topStates: all.slice(0, limit),
    bottomStates: all.slice(-Math.min(5, limit)).reverse(),
    sourceUrl: `https://homefaircost.com/trades/${def.slug}`,
  };
}

export function estimateRepairCost({
  project: projectSlug,
  state = "US",
  scale,
  tierId,
  complexityId,
} = {}) {
  const project = resolveProject(projectSlug);
  const stateCode = resolveStateCode(state);
  const chosenScale = clamp(
    scale !== undefined && scale !== null ? Number(scale) : project.defaultScale,
    project.scaleMin,
    project.scaleMax
  );
  const tier =
    project.tiers.find((t) => t.id === tierId) ??
    project.tiers[Math.min(1, project.tiers.length - 1)] ??
    project.tiers[0];
  const complexity =
    project.complexities.find((c) => c.id === complexityId) ?? project.complexities[0];

  const primary = resolveTradeRate(project.primaryTrade, stateCode);
  const secondary = project.secondaryTrade
    ? resolveTradeRate(project.secondaryTrade, stateCode)
    : null;
  const secShare = secondary ? project.secondaryTradeShare ?? 0.3 : 0;
  const priShare = 1 - secShare;

  const effRateLow =
    primary.billableRateLow * priShare + (secondary ? secondary.billableRateLow * secShare : 0);
  const effRateMed =
    primary.billableRateMedian * priShare +
    (secondary ? secondary.billableRateMedian * secShare : 0);
  const effRateHigh =
    primary.billableRateHigh * priShare + (secondary ? secondary.billableRateHigh * secShare : 0);

  const units = chosenScale / project.scaleDivisor;
  const laborHours = Number(
    (project.baseHoursPerUnit * units * tier.laborMultiplier * complexity.laborMultiplier).toFixed(1)
  );

  const laborLow = roundMoney(laborHours * effRateLow);
  const laborMedian = roundMoney(laborHours * effRateMed);
  const laborHigh = roundMoney(laborHours * effRateHigh);

  const matScaleMult =
    tier.materialMultiplier * (complexity.materialMultiplier ?? 1) * (1 + project.wastePct);
  const regionalMatFactor = Math.min(1.08, Math.max(0.96, 0.92 + primary.indexVsUs * 0.08));
  const materialLow = roundMoney(project.materialLowPerUnit * units * matScaleMult * regionalMatFactor);
  const materialMedian = roundMoney(
    project.materialMedianPerUnit * units * matScaleMult * regionalMatFactor
  );
  const materialHigh = roundMoney(
    project.materialHighPerUnit * units * matScaleMult * regionalMatFactor
  );

  const extraFixed = complexity.extraFixedUsd ?? 0;
  const permitScaleFactor = Math.max(0.85, Math.min(1.25, primary.indexVsUs));
  const permitLow = roundMoney(project.permitAndDisposalLow * permitScaleFactor + extraFixed * 0.85);
  const permitMedian = roundMoney(project.permitAndDisposalMedian * permitScaleFactor + extraFixed);
  const permitHigh = roundMoney(project.permitAndDisposalHigh * permitScaleFactor + extraFixed * 1.2);

  const totalLow = Math.max(50, roundMoney(laborLow + materialLow + permitLow));
  const totalMedian = Math.max(totalLow, roundMoney(laborMedian + materialMedian + permitMedian));
  const totalHigh = Math.max(totalMedian, roundMoney(laborHigh + materialHigh + permitHigh));

  const denom = Math.max(1, totalMedian);
  const laborSharePct = Math.round((laborMedian / denom) * 100);
  const materialSharePct = Math.round((materialMedian / denom) * 100);
  const permitSharePct = Math.max(0, 100 - laborSharePct - materialSharePct);

  let usBaselineMedian = totalMedian;
  if (stateCode !== "US") {
    const usPrimary = resolveTradeRate(project.primaryTrade, "US");
    const usSecondary = project.secondaryTrade ? resolveTradeRate(project.secondaryTrade, "US") : null;
    const usEffMed =
      usPrimary.billableRateMedian * priShare +
      (usSecondary ? usSecondary.billableRateMedian * secShare : 0);
    const usLaborMed = roundMoney(laborHours * usEffMed);
    const usMatMed = roundMoney(project.materialMedianPerUnit * units * matScaleMult);
    const usPermMed = roundMoney(project.permitAndDisposalMedian + extraFixed);
    usBaselineMedian = Math.max(50, roundMoney(usLaborMed + usMatMed + usPermMed));
  }

  const diffVsUsDollars = totalMedian - usBaselineMedian;
  const diffVsUsPct =
    usBaselineMedian > 0 ? Number(((diffVsUsDollars / usBaselineMedian) * 100).toFixed(1)) : 0;

  return {
    surveyPeriod: BLS_WAGES.survey_period,
    projectSlug: project.slug,
    projectName: project.name,
    stateCode: primary.stateCode,
    stateName: primary.stateName,
    scale: chosenScale,
    scaleUnit: project.scaleUnit,
    tierId: tier.id,
    tierLabel: tier.label,
    complexityId: complexity.id,
    complexityLabel: complexity.label,
    primaryTrade: {
      slug: primary.tradeSlug,
      socCode: primary.socCode,
      title: primary.tradeTitle,
      blsHourlyMedian: primary.blsHourlyMedian,
      burdenMultiplier: primary.burdenMultiplier,
      billableRateMedian: primary.billableRateMedian,
      indexVsUs: primary.indexVsUs,
    },
    secondaryTrade: secondary
      ? {
          slug: secondary.tradeSlug,
          socCode: secondary.socCode,
          title: secondary.tradeTitle,
          blsHourlyMedian: secondary.blsHourlyMedian,
          billableRateMedian: secondary.billableRateMedian,
        }
      : null,
    laborHours,
    laborLow,
    laborMedian,
    laborHigh,
    materialLow,
    materialMedian,
    materialHigh,
    permitLow,
    permitMedian,
    permitHigh,
    totalLow,
    totalMedian,
    totalHigh,
    laborSharePct,
    materialSharePct,
    permitSharePct,
    costPerUnitMedian: Number((totalMedian / Math.max(1, chosenScale)).toFixed(2)),
    usBaselineMedian,
    diffVsUsDollars,
    diffVsUsPct,
    sourceUrl: `https://homefaircost.com/costs/${project.slug}`,
  };
}

export function auditContractorQuote({
  project: projectSlug,
  state = "US",
  quotedUsd,
  scale,
  tierId,
  complexityId,
} = {}) {
  const quoteNum = Number(quotedUsd);
  if (!Number.isFinite(quoteNum) || quoteNum <= 0) {
    throw new Error("quotedUsd must be a positive number");
  }
  const estimate = estimateRepairCost({
    project: projectSlug,
    state,
    scale,
    tierId,
    complexityId,
  });
  const quote = Math.round(quoteNum);
  const deltaFromMedianUsd = quote - estimate.totalMedian;
  const deltaFromMedianPct =
    estimate.totalMedian > 0
      ? Number(((deltaFromMedianUsd / estimate.totalMedian) * 100).toFixed(1))
      : 0;
  const deltaFromHighUsd = quote - estimate.totalHigh;

  let grade;
  let badgeLabel;
  let headline;
  let explanation;

  if (quote < estimate.totalLow * 0.9) {
    grade = "below-typical";
    badgeLabel = "Unusually Low — Verify Scope";
    headline = `Your $${quote.toLocaleString("en-US")} quote sits ${Math.abs(deltaFromMedianPct)}% below the ${estimate.stateName} fair median`;
    explanation =
      "A bid noticeably below state BLS labor and wholesale material floors can indicate missing permits, lower-tier materials, excluded disposal, or uninsured labor. Verify every line item in writing.";
  } else if (quote <= estimate.totalHigh * 1.02) {
    grade = "fair";
    badgeLabel = "Fair Market Range";
    headline = `Your $${quote.toLocaleString("en-US")} quote falls inside the ${estimate.stateName} fair band ($${estimate.totalLow.toLocaleString("en-US")}–$${estimate.totalHigh.toLocaleString("en-US")})`;
    explanation = `Based on BLS ${estimate.surveyPeriod} ${estimate.primaryTrade.title.toLowerCase()} wages in ${estimate.stateName} ($${estimate.primaryTrade.blsHourlyMedian.toFixed(2)}/hr W-2 median -> ~$${estimate.primaryTrade.billableRateMedian}/hr billable) plus published material baselines, this bid is commercially reasonable.`;
  } else if (quote <= estimate.totalHigh * 1.25) {
    grade = "above-average";
    badgeLabel = "Above Average";
    headline = `Your $${quote.toLocaleString("en-US")} quote is $${deltaFromHighUsd.toLocaleString("en-US")} above the upper ${estimate.stateName} fair band`;
    explanation =
      "This bid is elevated relative to state BLS trade labor and standard material tiers. Unless your site involves difficult access, custom permits, or premium brands, collect 2 more local independent quotes.";
  } else {
    grade = "high-markup";
    badgeLabel = "High Markup Alert";
    headline = `Your $${quote.toLocaleString("en-US")} quote runs +${deltaFromMedianPct}% above the ${estimate.stateName} fair median ($${estimate.totalMedian.toLocaleString("en-US")})`;
    explanation =
      "Bids this far above state BLS labor + material ranges typically reflect franchise sales commissions, dealer 0%-APR financing fees baked into the cash price, or peak-season surge pricing. Get 2–3 independent local bids before signing.";
  }

  return {
    quotedUsd: quote,
    grade,
    badgeLabel,
    headline,
    explanation,
    deltaFromMedianUsd,
    deltaFromMedianPct,
    deltaFromHighUsd,
    estimate,
    sourceUrl: "https://homefaircost.com/quote-check",
  };
}

function isProviderAvailableInState(provider, stateCode) {
  return !(provider.excludedStates || []).includes(stateCode);
}

function breakdownProbability3Yr(age, typicalLife) {
  if (age <= 2) return 0.06;
  if (age <= 5) return 0.14;
  if (age <= 8) return 0.28;
  const ratio = age / typicalLife;
  if (ratio <= 0.85) return 0.48;
  if (ratio <= 1.05) return 0.68;
  return 0.82;
}

function computeProvider3YrNet(
  provider,
  hvacExpectedBill,
  hvacProb,
  whExpectedBill,
  whProb,
  appExpectedBill,
  appProb,
  includeCodeBuffer
) {
  const monthlyPremium = provider.typicalTotalPlanMonthly;
  const serviceFee = provider.defaultServiceFee;
  const rawClaims = hvacProb * 1.4 + whProb * 0.9 + appProb * 1.7;
  const expectedClaims3Yr = Number(clamp(rawClaims, 0.5, 5.5).toFixed(1));

  const hvacCoveredUnit =
    provider.hvacCapUsd === null ? hvacExpectedBill : Math.min(hvacExpectedBill, provider.hvacCapUsd);
  const whCoveredUnit =
    provider.waterHeaterCapUsd === null
      ? whExpectedBill
      : Math.min(whExpectedBill, provider.waterHeaterCapUsd);
  const appCoveredUnit = Math.min(appExpectedBill, provider.applianceCapUsd);

  const failures = [
    {
      label: "HVAC / Heating & Cooling Repair or Swap",
      category: "hvac",
      expectedCost3Yr: Math.round(hvacExpectedBill * hvacProb),
      probability3Yr: hvacProb,
      contractCap: provider.hvacCapUsd,
      warrantyCoveredPortion: Math.round(hvacCoveredUnit * hvacProb),
      outOfPocketCapGap: Math.round(Math.max(0, hvacExpectedBill - hvacCoveredUnit) * hvacProb),
    },
    {
      label: "Water Heater Repair / Tank Replacement",
      category: "water_heater",
      expectedCost3Yr: Math.round(whExpectedBill * whProb),
      probability3Yr: whProb,
      contractCap: provider.waterHeaterCapUsd,
      warrantyCoveredPortion: Math.round(whCoveredUnit * whProb),
      outOfPocketCapGap: Math.round(Math.max(0, whExpectedBill - whCoveredUnit) * whProb),
    },
    {
      label: "Kitchen & Laundry Appliances (Fridge/Washer/Dishwasher)",
      category: "appliance",
      expectedCost3Yr: Math.round(appExpectedBill * appProb),
      probability3Yr: appProb,
      contractCap: provider.applianceCapUsd,
      warrantyCoveredPortion: Math.round(appCoveredUnit * appProb),
      outOfPocketCapGap: Math.round(Math.max(0, appExpectedBill - appCoveredUnit) * appProb),
    },
  ];

  const premiums3Yr = Math.round(monthlyPremium * 36);
  const serviceFees3Yr = Math.round(expectedClaims3Yr * serviceFee);
  const capGaps3Yr = failures.reduce((s, f) => s + f.outOfPocketCapGap, 0);
  const codeBase = provider.slug === "american-home-shield" ? 220 : 380;
  const codeUpgradeExclusions3Yr = includeCodeBuffer
    ? Math.round(codeBase * (hvacProb * 0.7 + whProb * 0.5))
    : 0;
  const warrantyNet3YrOutOfPocket =
    premiums3Yr + serviceFees3Yr + capGaps3Yr + codeUpgradeExclusions3Yr;

  return {
    monthlyPremium,
    serviceFee,
    expectedClaims3Yr,
    premiums3Yr,
    serviceFees3Yr,
    capGaps3Yr,
    codeUpgradeExclusions3Yr,
    warrantyNet3YrOutOfPocket,
    failures,
  };
}

export function compareWarrantyVsCash({
  state = "TX",
  hvacAgeYears = 10,
  waterHeaterAgeYears = 7,
  appliancesAgeYears = 7,
  providerSlug = "choice-home-warranty",
  hysaAprPct = 4.0,
  includeCodeUpgradeBuffer = true,
} = {}) {
  const stateCode = resolveStateCode(state);
  const hvacAge = clamp(Math.round(Number(hvacAgeYears)), 0, 20);
  const whAge = clamp(Math.round(Number(waterHeaterAgeYears)), 0, 18);
  const appAge = clamp(Math.round(Number(appliancesAgeYears)), 0, 18);
  const apr = clamp(Number(hysaAprPct), 0, 8);
  const includeCodeBuffer = includeCodeUpgradeBuffer !== false;

  const provider =
    PROVIDERS.find((p) => p.slug === String(providerSlug || "").toLowerCase()) ?? PROVIDERS[0];
  const isAvailableInState = stateCode === "US" ? true : isProviderAvailableInState(provider, stateCode);

  let stateAvailabilityWarning = null;
  if (!isAvailableInState) {
    stateAvailabilityWarning = `${provider.name} is NOT available in ${stateCode}. ${provider.restrictedLocationsNote}`;
  } else if (provider.slug === "american-home-shield" && stateCode === "NY") {
    stateAvailabilityWarning =
      "Note: American Home Shield serves upstate New York but restricts New York City boroughs — verify your ZIP before enrolling.";
  }

  const hvacRate = resolveTradeRate("hvac-mechanics", stateCode);
  const plumberRate = resolveTradeRate("plumbers", stateCode);

  const hvacBaseBill = hvacAge >= 12 ? 4800 : hvacAge >= 7 ? 1650 : 620;
  const whBaseBill = whAge >= 9 ? 1850 : whAge >= 5 ? 680 : 320;
  const appBaseBill = appAge >= 9 ? 1550 : appAge >= 5 ? 650 : 280;

  const hvacExpectedBill = Math.round(hvacBaseBill * (0.55 + 0.45 * hvacRate.indexVsUs));
  const whExpectedBill = Math.round(whBaseBill * (0.5 + 0.5 * plumberRate.indexVsUs));
  const appExpectedBill = Math.round(appBaseBill * (0.65 + 0.35 * plumberRate.indexVsUs));

  const hvacProb = breakdownProbability3Yr(hvacAge, 14);
  const whProb = breakdownProbability3Yr(whAge, 10);
  const appProb = breakdownProbability3Yr(appAge, 11);

  const primaryMath = computeProvider3YrNet(
    provider,
    hvacExpectedBill,
    hvacProb,
    whExpectedBill,
    whProb,
    appExpectedBill,
    appProb,
    includeCodeBuffer
  );

  const cashGrossRepairs3Yr = primaryMath.failures.reduce((s, f) => s + f.expectedCost3Yr, 0);
  const monthlyRate = apr / 100 / 12;
  let balance = 0;
  for (let m = 0; m < 36; m++) {
    balance = (balance + primaryMath.monthlyPremium) * (1 + monthlyRate);
  }
  const hysaInterestEarned3Yr = Math.max(0, Math.round(balance - primaryMath.monthlyPremium * 36));
  const cashNet3YrOutOfPocket = Math.max(0, cashGrossRepairs3Yr - hysaInterestEarned3Yr);
  const cashSavingsVsWarranty3Yr = primaryMath.warrantyNet3YrOutOfPocket - cashNet3YrOutOfPocket;

  let winner = "tossup";
  if (cashSavingsVsWarranty3Yr >= 180) winner = "cash";
  else if (cashSavingsVsWarranty3Yr <= -180) winner = "warranty";

  const headlineVerdict =
    winner === "cash"
      ? `Self-Insuring Saves ~$${Math.abs(cashSavingsVsWarranty3Yr).toLocaleString("en-US")} over 3 Years`
      : winner === "warranty"
        ? `Warranty Reaches Breakeven — Saves ~$${Math.abs(cashSavingsVsWarranty3Yr).toLocaleString("en-US")} over 3 Years`
        : "Near Breakeven — Cash vs. Warranty Within $180 over 3 Years";

  const providersRanked = PROVIDERS.map((alt) => {
    const math = computeProvider3YrNet(
      alt,
      hvacExpectedBill,
      hvacProb,
      whExpectedBill,
      whProb,
      appExpectedBill,
      appProb,
      includeCodeBuffer
    );
    return {
      slug: alt.slug,
      name: alt.name,
      monthlyPremiumUsd: alt.typicalTotalPlanMonthly,
      serviceFeeUsd: alt.defaultServiceFee,
      hvacCapLabel: alt.hvacCapUsd === null ? "Uncapped" : `$${alt.hvacCapUsd.toLocaleString("en-US")}`,
      applianceCapUsd: alt.applianceCapUsd,
      waterHeaterCapLabel:
        alt.waterHeaterCapUsd === null ? "Uncapped" : `$${alt.waterHeaterCapUsd.toLocaleString("en-US")}`,
      allowsOwnTechnician: alt.allowsOwnTechnician,
      coversUnknownPreExisting: alt.coversUnknownPreExisting,
      warrantyNet3YrUsd: math.warrantyNet3YrOutOfPocket,
      capGaps3YrUsd: math.capGaps3Yr,
      availableInState: stateCode === "US" ? true : isProviderAvailableInState(alt, stateCode),
    };
  }).sort((a, b) => {
    if (a.availableInState !== b.availableInState) return a.availableInState ? -1 : 1;
    return a.warrantyNet3YrUsd - b.warrantyNet3YrUsd;
  });

  return {
    stateCode,
    selectedProvider: {
      slug: provider.slug,
      name: provider.name,
      isAvailableInState,
      stateAvailabilityWarning,
      monthlyPremiumUsd: primaryMath.monthlyPremium,
      serviceFeePerClaimUsd: primaryMath.serviceFee,
      expectedClaims3Yr: primaryMath.expectedClaims3Yr,
      premiums3YrUsd: primaryMath.premiums3Yr,
      serviceFees3YrUsd: primaryMath.serviceFees3Yr,
      capGaps3YrUsd: primaryMath.capGaps3Yr,
      codeUpgradeExclusions3YrUsd: primaryMath.codeUpgradeExclusions3Yr,
      warrantyNet3YrOutOfPocketUsd: primaryMath.warrantyNet3YrOutOfPocket,
    },
    equipmentAges: {
      hvacAgeYears: hvacAge,
      waterHeaterAgeYears: whAge,
      appliancesAgeYears: appAge,
    },
    cashReserve: {
      hysaAprPct: apr,
      cashGrossRepairs3YrUsd: cashGrossRepairs3Yr,
      hysaInterestEarned3YrUsd: hysaInterestEarned3Yr,
      cashNet3YrOutOfPocketUsd: cashNet3YrOutOfPocket,
    },
    cashSavingsVsWarranty3YrUsd: cashSavingsVsWarranty3Yr,
    winner,
    headlineVerdict,
    failures: primaryMath.failures,
    providersRanked,
    sourceUrl: "https://homefaircost.com/warranty-vs-cash",
  };
}

export function evaluateApplianceRepairVsReplace({
  appliance = "refrigerator",
  ageYears = 8,
  repairQuoteUsd = 450,
  replacementCostUsd,
} = {}) {
  const key = String(appliance || "").trim().toLowerCase();
  const model = APPLIANCES.find((a) => a.slug === key || a.name.toLowerCase().includes(key));
  if (!model) {
    const valid = APPLIANCES.map((a) => a.slug).join(", ");
    throw new Error(`Unknown appliance "${appliance}". Valid appliances: ${valid}`);
  }
  const age = clamp(Number(ageYears), 0, 30);
  const repairQuote = Math.max(0, Number(repairQuoteUsd) || 0);
  const defaultNewInstalled =
    Math.round((model.typicalNewUnitLow + model.typicalNewUnitHigh) / 2) + model.typicalInstallCost;
  const newCost =
    replacementCostUsd !== undefined && Number(replacementCostUsd) > 0
      ? Math.round(Number(replacementCostUsd))
      : defaultNewInstalled;

  const lifespanPctUsed = Number(((age / model.avgLifespanYears) * 100).toFixed(1));
  const repairShareOfNewPct = Number(((repairQuote / Math.max(1, newCost)) * 100).toFixed(1));
  const ageHalfLifespanExceeded = age >= model.avgLifespanYears * 0.5;
  const costHalfNewExceeded = repairQuote >= newCost * 0.5;
  // Classic 50% rule + age-weighted threshold (past 75% lifespan, >35% of new favors replacement)
  const shouldReplace =
    (ageHalfLifespanExceeded && costHalfNewExceeded) ||
    (lifespanPctUsed >= 75 && repairShareOfNewPct >= 35) ||
    lifespanPctUsed >= 100;

  return {
    applianceSlug: model.slug,
    applianceName: model.name,
    ageYears: age,
    avgLifespanYears: model.avgLifespanYears,
    lifespanPctUsed,
    repairQuoteUsd: Math.round(repairQuote),
    estimatedNewInstalledUsd: newCost,
    repairShareOfNewPct,
    recommendation: shouldReplace ? "replace" : "repair",
    rationale: shouldReplace
      ? `At ${age} yrs (${lifespanPctUsed}% of ${model.avgLifespanYears}-yr lifespan) with a $${Math.round(repairQuote)} repair (${repairShareOfNewPct}% of $${newCost} installed replacement), replacing beats repairing under the 50% rule.`
      : `Repair is financially justified: at ${age} yrs (${lifespanPctUsed}% of lifespan), $${Math.round(repairQuote)} is ${repairShareOfNewPct}% of a $${newCost} new installed unit.`,
    commonRepairs: model.commonRepairs,
    warrantyNote: model.warrantyNote,
    sourceUrl: "https://homefaircost.com/appliances",
  };
}

export function listCatalogSummary() {
  return {
    surveyPeriod: BLS_WAGES.survey_period,
    stateCount: STATES.length,
    trades: TRADES.map((t) => ({
      slug: t.slug,
      socCode: t.socCode,
      title: t.title,
      burdenMultiplier: t.burdenMultiplier,
    })),
    projects: PROJECTS.map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      primaryTrade: p.primaryTrade,
      defaultScale: p.defaultScale,
      scaleUnit: p.scaleUnit,
      tiers: p.tiers.map((t) => t.id),
      complexities: p.complexities.map((c) => c.id),
    })),
    warrantyProviders: PROVIDERS.map((w) => ({
      slug: w.slug,
      name: w.name,
      typicalTotalPlanMonthly: w.typicalTotalPlanMonthly,
      defaultServiceFee: w.defaultServiceFee,
      hvacCapUsd: w.hvacCapUsd,
      applianceCapUsd: w.applianceCapUsd,
      excludedStates: w.excludedStates,
    })),
    appliances: APPLIANCES.map((a) => ({
      slug: a.slug,
      name: a.name,
      avgLifespanYears: a.avgLifespanYears,
    })),
    sourceUrl: "https://homefaircost.com/",
  };
}
