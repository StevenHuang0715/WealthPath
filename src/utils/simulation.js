import {
  computeCashFlowForCalendarYear,
  getCurrentYearMonth,
} from './cashFlow';
import { computeHoldingMetrics } from './holdings';

export const SIM_CONFIG_STORAGE_KEY = 'wealthpath.simConfig.v1';
export const LIFE_EVENTS_STORAGE_KEY = 'wealthpath.lifeEvents.v1';

export const DEFAULT_SIM_CONFIG = {
  currentAge: 30,
  retirementAge: 60,
  targetAge: 85,
  useStep1Cagr: true,
  customCagr: 8,
  postRetirementCagr: 5,
  useSeparatePostRetirementCagr: true,
  inflationRatePct: 2.0,
  savingsGrowthPct: 2.0,
  cashInterestPct: 1.5,
  useStep2RetirementExpense: true,
  customRetirementAnnualExpense: 480000,
  enableMonteCarlo: true,
  volatilityPct: 20,
  postRetirementVolatilityPct: 10,
  monteCarloRuns: 500,
  clecEnabled: true,
  clecMode: '433',
  clecWithdrawalRatePct: 2,
  clecRebalancePct: 30,
  clecBearDipPct: 2,
  clecStressTest: true,
  clecDiceDrawPct: 70,
  clecReturnBaseline: 'recent',
  clecQqiEnabled: false,
  clecQqiYieldPct: 10,
};

export const QUICK_LIFE_EVENTS = [
  { title: '買房頭期款', mode: 'once', age: 35, endAge: 35, amount: 2500000, note: '自備款與裝潢' },
  { title: '購車計畫', mode: 'once', age: 33, endAge: 33, amount: 900000, note: '' },
  { title: '結婚與蜜月基金', mode: 'once', age: 32, endAge: 32, amount: 600000, note: '' },
  { title: '子女教育／扶養費', mode: 'range', age: 36, endAge: 54, amount: 240000, note: '每年預估支出' },
  { title: '海外長途旅遊', mode: 'once', age: 45, endAge: 45, amount: 300000, note: '' },
];

export const SAMPLE_LIFE_EVENTS = [
  {
    id: 'ev-sample-1',
    title: '購車與車位預備',
    mode: 'once',
    age: 33,
    endAge: 33,
    amount: 900000,
    note: '一次性大額支出',
  },
  {
    id: 'ev-sample-2',
    title: '買房頭期款與裝潢',
    mode: 'once',
    age: 36,
    endAge: 36,
    amount: 3000000,
    note: '主要人生目標',
  },
  {
    id: 'ev-sample-3',
    title: '家庭／育兒年度額外支出',
    mode: 'range',
    age: 37,
    endAge: 52,
    amount: 200000,
    note: '連續多年每年花費',
  },
];

/**
 * 依目前持股結構估算建議年化波動率 (%)
 */
export function suggestPortfolioVolatilityPct(holdings, usdToTwd) {
  if (!Array.isArray(holdings) || holdings.length === 0) return 18;

  let totalVal = 0;
  let weightedVol = 0;

  holdings.forEach((h) => {
    const val = computeHoldingMetrics(h, usdToTwd).valueTwd;
    if (val <= 0) return;

    const sym = String(h.symbol || '').toUpperCase();
    let estVol = 18;
    if (h.category === '債券' || sym.endsWith('B')) {
      estVol = 7;
    } else if (sym.endsWith('L') || sym.includes('TQQQ') || sym.includes('SOXL')) {
      estVol = 35;
    } else if (h.category === '個股') {
      estVol = 28;
    } else if (h.category === 'ETF') {
      estVol = 17;
    } else {
      estVol = 15;
    }

    totalVal += val;
    weightedVol += val * estVol;
  });

  if (totalVal <= 0) return 18;
  return Math.round((weightedVol / totalVal) * 10) / 10;
}

function createPrng(seed) {
  let s = (seed >>> 0) || 123456789;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rand) {
  const u1 = Math.max(1e-9, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function calculateAnnualLoanPayment(principal, annualRatePct, termYears) {
  const principalTwd = Math.max(0, Number(principal) || 0);
  const term = Math.max(1, Number(termYears) || 1);
  const annualRate = Math.max(0, Number(annualRatePct) || 0) / 100;
  if (principalTwd <= 0) return 0;
  if (annualRate <= 0) return principalTwd / term;
  const factor = Math.pow(1 + annualRate, term);
  return (principalTwd * annualRate * factor) / (factor - 1);
}

function getClecWeights(mode) {
  return mode === '7030'
    ? { core: 0.7, lever: 0, defense: 0.3 }
    : { core: 0.4, lever: 0.3, defense: 0.3 };
}

function getClecBucketReturn(bucket, simConfig, isRetired, baseRate, basePostRate) {
  if (bucket === 'defense') return 0.0375;
  if (bucket === 'lever') {
    if (isRetired) return simConfig.clecReturnBaseline === 'recent' ? 0.16 : 0.12;
    return simConfig.clecReturnBaseline === 'recent' ? 0.30 : 0.22;
  }
  if (isRetired) return basePostRate > 0 ? basePostRate : 0.08;
  return simConfig.clecReturnBaseline === 'recent'
    ? 0.185
    : baseRate > 0
    ? baseRate
    : 0.14;
}

function resolveOngoingLivingAnnual(cashFlowItems, annualExpenseFromStep2) {
  const ongoingLivingAnnual = (cashFlowItems || []).reduce((sum, item) => {
    if (item.type !== 'expense' || item.endMonth) return sum;
    if (item.stopAtRetirement) return sum;
    const cat = String(item.category || '');
    const title = String(item.title || '');
    if (cat.includes('投資') || title === '投資') return sum;
    const amt = Number(item.amount) || 0;
    return sum + (item.frequency === 'annual' ? amt : amt * 12);
  }, 0);

  return ongoingLivingAnnual > 0
    ? ongoingLivingAnnual
    : Number(annualExpenseFromStep2) || 0;
}

function simulateSingleScenario({
  startHoldingsTwd,
  startCashTwd,
  startDebtTwd,
  cashFlowItems,
  cashProfile,
  annualLivingExpense,
  simConfig,
  preRetireRate,
  postRetireRate,
  lifeEvents,
  annualReturnOverrideFn = null,
}) {
  const currentAge = Math.max(18, Math.min(95, Number(simConfig.currentAge) || 30));
  const retirementAge = Math.max(currentAge, Math.min(100, Number(simConfig.retirementAge) || 60));
  const targetAge = Math.max(retirementAge, Math.min(105, Number(simConfig.targetAge) || 85));

  const inflation = (Number(simConfig.inflationRatePct) || 0) / 100;
  const savingsGrowth = (Number(simConfig.savingsGrowthPct) || 0) / 100;
  const cashRate = (Number(simConfig.cashInterestPct) || 0) / 100;

  let portfolio = Math.max(0, Number(startHoldingsTwd) || 0);
  let cash = (Number(startCashTwd) || 0) - (Number(startDebtTwd) || 0);
  let cumulativeContributions = portfolio;

  const clecEnabled = simConfig.clecEnabled === true;
  const clecWeights = getClecWeights(simConfig.clecMode);
  let clecCore = clecEnabled ? portfolio * clecWeights.core : 0;
  let clecLever = clecEnabled ? portfolio * clecWeights.lever : 0;
  let clecDefense = clecEnabled ? portfolio * clecWeights.defense : 0;

  const currentYear = new Date().getFullYear();
  const currentYm = getCurrentYearMonth();
  const points = [];

  for (let age = currentAge; age <= targetAge; age += 1) {
    const yearIndex = age - currentAge;
    const calendarYear = currentYear + yearIndex;
    const inflationFactor = Math.pow(1 + inflation, yearIndex);
    const isRetired = age >= retirementAge;

    const eventsThisAge = (lifeEvents || []).filter((ev) => {
      const start = Number(ev.age) || 0;
      const end = ev.mode === 'range' ? Number(ev.endAge) || start : start;
      return age >= start && age <= end;
    });

    const eventSpendingNominal = (lifeEvents || []).reduce((sum, ev) => {
      const start = Number(ev.age) || 0;
      const end = ev.mode === 'range' ? Number(ev.endAge) || start : start;
      if (age < start || age > end) {
        if (ev.mode === 'once' && ['installment', 'loan'].includes(ev.paymentMethod)) {
          const term = Math.max(1, Number(ev.termYears) || 1);
          const paymentEndAge = start + term - 1;
          if (age < start || age > paymentEndAge) return sum;
          const total = Number(ev.amount) || 0;
          const down = Math.min(total, Math.max(0, Number(ev.downPayment) || 0));
          const principal = Math.max(0, total - down);
          if (ev.paymentMethod === 'loan') {
            const annualPayment = calculateAnnualLoanPayment(
              principal,
              ev.annualInterestPct,
              term
            );
            return sum + annualPayment * inflationFactor;
          }
          return sum + (principal / term) * inflationFactor;
        }
        return sum;
      }

      const total = Number(ev.amount) || 0;
      if (ev.mode === 'range') {
        return sum + total * inflationFactor;
      }

      if (ev.paymentMethod === 'installment' || ev.paymentMethod === 'loan') {
        const down = Math.min(total, Math.max(0, Number(ev.downPayment) || 0));
        const principal = Math.max(0, total - down);
        let recurringPayment = 0;
        if (ev.paymentMethod === 'loan') {
          recurringPayment = calculateAnnualLoanPayment(
            principal,
            ev.annualInterestPct,
            ev.termYears
          );
        } else {
          recurringPayment = principal / Math.max(1, Number(ev.termYears) || 1);
        }
        return sum + (down + recurringPayment) * inflationFactor;
      }

      return sum + total * inflationFactor;
    }, 0);
    const markerEventsThisAge = eventsThisAge.filter((ev) => ev.mode !== 'range');
    const eventMarkerSpendingNominal = markerEventsThisAge.reduce((sum, ev) => {
      const total = Number(ev.amount) || 0;
      if (ev.paymentMethod === 'installment' || ev.paymentMethod === 'loan') {
        const down = Math.min(total, Math.max(0, Number(ev.downPayment) || 0));
        const principal = Math.max(0, total - down);
        const term = Math.max(1, Number(ev.termYears) || 1);
        const recurring =
          ev.paymentMethod === 'loan'
            ? calculateAnnualLoanPayment(
                principal,
                ev.annualInterestPct,
                term
              )
            : principal / term;
        return sum + (down + recurring) * inflationFactor;
      }
      return sum + total * inflationFactor;
    }, 0);

    let netCashFlowNominal = 0;
    let portfolioContributionNominal = 0;
    let dcaContributionNominal = 0;
    let appliedReturnRate = 0;
    let qqiIncomeNominal = 0;

    const clecStartCore = clecCore;
    const clecStartLever = clecLever;
    const clecStartDefense = clecDefense;
    const clecStartPortfolio =
      clecStartCore + clecStartLever + clecStartDefense;

    if (yearIndex > 0) {
      const baseRate = isRetired ? postRetireRate : preRetireRate;

      if (clecEnabled) {
        const returnBucket = (bucket) => {
          const defaultRate = getClecBucketReturn(
            bucket,
            simConfig,
            isRetired,
            baseRate,
            postRetireRate
          );
          return annualReturnOverrideFn
            ? annualReturnOverrideFn({
                yearIndex,
                age,
                isRetired,
                baseRate: defaultRate,
                clecBucket: bucket,
              })
            : defaultRate;
        };

        clecCore = Math.max(0, clecCore * (1 + returnBucket('core')));
        clecLever = Math.max(0, clecLever * (1 + returnBucket('lever')));
        clecDefense = Math.max(
          0,
          clecDefense * (1 + returnBucket('defense'))
        );
        portfolio = clecCore + clecLever + clecDefense;
        appliedReturnRate =
          clecStartPortfolio > 0
            ? (portfolio - clecStartPortfolio) / clecStartPortfolio
            : 0;
      } else {
        appliedReturnRate = annualReturnOverrideFn
          ? annualReturnOverrideFn({ yearIndex, age, isRetired, baseRate })
          : baseRate;
        portfolio = Math.max(0, portfolio * (1 + appliedReturnRate));
      }

      if (cash > 0) {
        cash = cash * (1 + cashRate);
      }

      if (!isRetired) {
        const growthFactor = Math.pow(1 + savingsGrowth, yearIndex);
        const yearCf = computeCashFlowForCalendarYear(
          cashFlowItems,
          cashProfile,
          calendarYear,
          currentYm
        );

        const yearIncome =
          yearCf.incomeOngoing * growthFactor + yearCf.incomeExpiring;
        const yearLiving =
          yearCf.livingOngoing * growthFactor + yearCf.livingExpiring;
        const yearDca =
          yearCf.dcaOngoing * growthFactor + yearCf.dcaExpiring;

        const remainingSurplus = yearIncome - yearLiving - yearDca;
        const surplusToInvest =
          remainingSurplus > 0
            ? remainingSurplus * (yearCf.investRatio / 100)
            : 0;
        const surplusToCash = remainingSurplus - surplusToInvest;

        dcaContributionNominal = yearDca;
        portfolioContributionNominal = yearDca + surplusToInvest;

        if (clecEnabled) {
          clecCore += portfolioContributionNominal * clecWeights.core;
          clecLever += portfolioContributionNominal * clecWeights.lever;
          clecDefense += portfolioContributionNominal * clecWeights.defense;
          portfolio = clecCore + clecLever + clecDefense;
        } else {
          portfolio += portfolioContributionNominal;
        }
        cash += surplusToCash;
        cumulativeContributions += portfolioContributionNominal;
        netCashFlowNominal = yearIncome - yearLiving;
      } else {
        const withdrawalRate =
          clecEnabled
            ? Math.max(0, Math.min(3, Number(simConfig.clecWithdrawalRatePct ?? 2))) / 100
            : 0;
        const retireAssets =
          clecEnabled
            ? clecCore + clecLever + clecDefense + cash
            : portfolio + cash;
        const qqiIncome =
          clecEnabled &&
          simConfig.clecQqiEnabled === true &&
          retireAssets < annualLivingExpense * inflationFactor * 15
            ? Math.min(
                annualLivingExpense * inflationFactor,
                retireAssets *
                  (Math.max(0, Number(simConfig.clecQqiYieldPct ?? 10)) / 100)
              )
            : 0;
        qqiIncomeNominal = qqiIncome;
        const assetWithdrawal =
          clecEnabled
            ? retireAssets * withdrawalRate
            : 0;
        const retirementSpend = clecEnabled
          ? Math.max(
              0,
              Math.max(assetWithdrawal, annualLivingExpense * inflationFactor - qqiIncome)
            )
          : annualLivingExpense * inflationFactor;
        netCashFlowNominal = qqiIncomeNominal - retirementSpend;
        if (clecEnabled) {
          let remainingSpend = retirementSpend;
          if (clecDefense >= remainingSpend) {
            clecDefense -= remainingSpend;
            remainingSpend = 0;
          } else {
            remainingSpend -= clecDefense;
            clecDefense = 0;
            if (clecCore >= remainingSpend) {
              clecCore -= remainingSpend;
              remainingSpend = 0;
            } else {
              remainingSpend -= clecCore;
              clecCore = 0;
              clecLever = Math.max(0, clecLever - remainingSpend);
            }
          }
          portfolio = clecCore + clecLever + clecDefense;
        } else {
          cash -= retirementSpend;
        }
      }
    }

    if (clecEnabled && yearIndex > 0) {
      const leverGain = Math.max(0, clecLever - clecStartLever);
      const takeProfitPct =
        Math.max(0, Math.min(100, Number(simConfig.clecRebalancePct ?? 30))) /
        100;
      if (leverGain > 0) {
        const transfer = leverGain * takeProfitPct;
        clecLever -= transfer;
        clecDefense += transfer;
      }

      const isBearYear =
        clecCore < clecStartCore || clecLever < clecStartLever;
      if (isBearYear) {
        const totalBeforeDip = clecCore + clecLever + clecDefense;
        const dipPct =
          Math.max(0, Math.min(5, Number(simConfig.clecBearDipPct ?? 2))) /
          100;
        const dipAmount = Math.min(
          clecDefense * 0.8,
          totalBeforeDip * dipPct
        );
        clecDefense -= dipAmount;
        clecCore += dipAmount * 0.7;
        clecLever += dipAmount * 0.3;
      }

      portfolio = clecCore + clecLever + clecDefense;
    }

    if (eventSpendingNominal > 0) {
      if (clecEnabled) {
        let remainingEvent = eventSpendingNominal;
        if (clecDefense >= remainingEvent) {
          clecDefense -= remainingEvent;
          remainingEvent = 0;
        } else {
          remainingEvent -= clecDefense;
          clecDefense = 0;
          if (clecCore >= remainingEvent) {
            clecCore -= remainingEvent;
            remainingEvent = 0;
          } else {
            remainingEvent -= clecCore;
            clecCore = 0;
            clecLever = Math.max(0, clecLever - remainingEvent);
          }
        }
        portfolio = clecCore + clecLever + clecDefense;
      } else {
        cash -= eventSpendingNominal;
      }
    }

    if (cash < 0 && portfolio > 0) {
      const drawFromPortfolio = Math.min(portfolio, -cash);
      if (clecEnabled) {
        let remainingDraw = drawFromPortfolio;
        if (clecDefense >= remainingDraw) {
          clecDefense -= remainingDraw;
          remainingDraw = 0;
        } else {
          remainingDraw -= clecDefense;
          clecDefense = 0;
          if (clecCore >= remainingDraw) {
            clecCore -= remainingDraw;
            remainingDraw = 0;
          } else {
            remainingDraw -= clecCore;
            clecCore = 0;
            clecLever = Math.max(0, clecLever - remainingDraw);
          }
        }
        portfolio = clecCore + clecLever + clecDefense;
      } else {
        portfolio -= drawFromPortfolio;
      }
      cash += drawFromPortfolio;
    }

    const nominalNetWorth = portfolio + cash;
    const realNetWorth = nominalNetWorth / inflationFactor;

    points.push({
      age,
      calendarYear,
      yearIndex,
      isRetired,
      appliedReturnRate,
      portfolioNominal: portfolio,
      clecCoreNominal: clecEnabled ? clecCore : 0,
      clecLeverNominal: clecEnabled ? clecLever : 0,
      clecDefenseNominal: clecEnabled ? clecDefense : 0,
      cashNominal: cash,
      netWorthNominal: nominalNetWorth,
      netWorthReal: realNetWorth,
      portfolioReal: portfolio / inflationFactor,
      cashReal: cash / inflationFactor,
      netCashFlowNominal,
      portfolioContributionNominal,
      dcaContributionNominal,
      clecQqiIncomeNominal: qqiIncomeNominal,
      eventSpendingNominal,
      eventMarkerSpendingNominal,
      eventTitles: eventsThisAge.map((ev) => ev.title),
      eventMarkerTitles: markerEventsThisAge.map((ev) => ev.title),
      cumulativeContributionsNominal: cumulativeContributions,
      inflationFactor,
    });
  }

  return points;
}

function getPercentile(sortedAsc, p) {
  if (!sortedAsc.length) return 0;
  const idx = (sortedAsc.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  const weight = idx - lo;
  return sortedAsc[lo] * (1 - weight) + sortedAsc[hi] * weight;
}

/**
 * 執行多情境 + 蒙地卡羅模擬 (對數常態分布，使中位數年化複利對齊老師預期年化，同時展現大起大落波動)
 */
export function runWealthProjection({
  startHoldingsTwd,
  startCashTwd,
  startDebtTwd,
  cashFlowItems,
  cashProfile,
  annualExpenseFromStep2,
  effectiveStep1Cagr,
  scenarioSpread,
  simConfig,
  lifeEvents,
  mcSeed = 20261213,
  clecDiceConfig = null,
}) {
  const basePrePct = simConfig.useStep1Cagr
    ? Number(effectiveStep1Cagr) || 0
    : Number(simConfig.customCagr) || 0;

  const basePostPct = simConfig.useSeparatePostRetirementCagr
    ? Number(simConfig.postRetirementCagr) || 0
    : basePrePct;

  const spreadPct = Math.max(0, Number(scenarioSpread) || 2);
  const step2LivingBaseline = resolveOngoingLivingAnnual(
    cashFlowItems,
    annualExpenseFromStep2
  );
  const annualLivingExpense = simConfig.useStep2RetirementExpense
    ? step2LivingBaseline
    : Number(simConfig.customRetirementAnnualExpense) || 0;

  const basePoints = simulateSingleScenario({
    startHoldingsTwd,
    startCashTwd,
    startDebtTwd,
    cashFlowItems,
    cashProfile,
    annualLivingExpense,
    simConfig,
    preRetireRate: basePrePct / 100,
    postRetireRate: basePostPct / 100,
    lifeEvents,
    annualReturnOverrideFn: simConfig.clecStressTest !== false
      ? ({ isRetired, age, clecBucket, baseRate }) => {
          if (
            simConfig.clecEnabled === true &&
            isRetired &&
            age === Number(simConfig.retirementAge)
          ) {
            if (clecBucket === 'core') return -0.5;
            if (clecBucket === 'lever') return -0.7;
            if (clecBucket === 'defense') return -0.05;
          }
          return baseRate;
        }
      : null,
  });

  const conservativePoints = simulateSingleScenario({
    startHoldingsTwd,
    startCashTwd,
    startDebtTwd,
    cashFlowItems,
    cashProfile,
    annualLivingExpense,
    simConfig,
    preRetireRate: Math.max(-0.5, (basePrePct - spreadPct) / 100),
    postRetireRate: Math.max(-0.5, (basePostPct - spreadPct * 0.5) / 100),
    lifeEvents,
  });

  const optimisticPoints = simulateSingleScenario({
    startHoldingsTwd,
    startCashTwd,
    startDebtTwd,
    cashFlowItems,
    cashProfile,
    annualLivingExpense,
    simConfig,
    preRetireRate: (basePrePct + spreadPct) / 100,
    postRetireRate: (basePostPct + spreadPct * 0.5) / 100,
    lifeEvents,
  });

  // Monte Carlo simulation
  const enableMonteCarlo =
    simConfig.clecEnabled === true
      ? false
      : simConfig.enableMonteCarlo !== false;
  const numRuns = Math.max(
    100,
    Math.min(1500, Number(simConfig.monteCarloRuns) || 500)
  );
  const preVol = Math.max(0, Number(simConfig.volatilityPct ?? 20)) / 100;
  const postVol = Math.max(
    0,
    Number(simConfig.postRetirementVolatilityPct ?? 10)
  ) / 100;

  let mcSummaryByAge = null;
  let samplePaths = [];
  let mcSuccessRatePct = 100;

  if (enableMonteCarlo) {
    const rand = createPrng(mcSeed);
    const allTrials = [];

    for (let r = 0; r < numRuns; r += 1) {
      const trialPoints = simulateSingleScenario({
        startHoldingsTwd,
        startCashTwd,
        startDebtTwd,
        cashFlowItems,
        cashProfile,
        annualLivingExpense,
        simConfig,
        preRetireRate: basePrePct / 100,
        postRetireRate: basePostPct / 100,
        lifeEvents,
        annualReturnOverrideFn: ({ isRetired, age, baseRate, clecBucket }) => {
          if (
            simConfig.clecEnabled === true &&
            simConfig.clecStressTest !== false &&
            isRetired &&
            age === Number(simConfig.retirementAge)
          ) {
            if (clecBucket === 'core') return -0.5;
            if (clecBucket === 'lever') return -0.7;
            if (clecBucket === 'defense') return -0.05;
          }
          let sigma = isRetired ? postVol : preVol;
          if (clecBucket === 'core') sigma = isRetired ? 12 / 100 : 18 / 100;
          if (clecBucket === 'lever') sigma = isRetired ? 30 / 100 : 45 / 100;
          if (clecBucket === 'defense') sigma = 5 / 100;
          if (sigma <= 0) return baseRate;
          const safeBase = Math.max(-0.9, baseRate);
          const muLog = Math.log(1 + safeBase);
          const z = sampleStandardNormal(rand);
          const sampled = Math.exp(muLog + sigma * z) - 1;
          return Math.max(-0.95, sampled);
        },
      });
      allTrials.push(trialPoints);
    }

    const numAges = basePoints.length;
    mcSummaryByAge = Array.from({ length: numAges }, (_, idx) => {
      const nomArr = allTrials
        .map((tr) => tr[idx].netWorthNominal)
        .sort((a, b) => a - b);
      const realArr = allTrials
        .map((tr) => tr[idx].netWorthReal)
        .sort((a, b) => a - b);

      return {
        mcP10Nominal: getPercentile(nomArr, 0.1),
        mcP25Nominal: getPercentile(nomArr, 0.25),
        mcP50Nominal: getPercentile(nomArr, 0.5),
        mcP75Nominal: getPercentile(nomArr, 0.75),
        mcP90Nominal: getPercentile(nomArr, 0.9),
        mcP10Real: getPercentile(realArr, 0.1),
        mcP25Real: getPercentile(realArr, 0.25),
        mcP50Real: getPercentile(realArr, 0.5),
        mcP75Real: getPercentile(realArr, 0.75),
        mcP90Real: getPercentile(realArr, 0.9),
      };
    });

    const successfulRuns = allTrials.filter((tr) =>
      tr.every((pt) => pt.netWorthNominal >= 0)
    ).length;
    mcSuccessRatePct = (successfulRuns / numRuns) * 100;

    // Pick 3 representative volatile sample paths (near 20th, 50th, and 80th percentile at final age)
    const rankedByEnd = allTrials
      .map((tr, i) => ({
        i,
        endVal: tr[tr.length - 1]?.netWorthNominal ?? 0,
        tr,
      }))
      .sort((a, b) => a.endVal - b.endVal);

    const pickIndices = [
      Math.floor(rankedByEnd.length * 0.2),
      Math.floor(rankedByEnd.length * 0.5),
      Math.floor(rankedByEnd.length * 0.8),
    ];

    samplePaths = pickIndices.map((rankIdx, k) => ({
      id: `mc-path-${k}`,
      label:
        k === 0
          ? '隨機波動路徑 A（遭遇回檔）'
          : k === 1
          ? '隨機波動路徑 B（中位震盪）'
          : '隨機波動路徑 C（強勢行情）',
      points: rankedByEnd[rankIdx].tr,
    }));
  }

  const createClecStressPath = (drawPct, id, label) => {
    if (simConfig.clecEnabled !== true) return null;
    const draw = Math.max(60, Math.min(80, Number(drawPct) || 60)) / 100;
    const duration = 10;
    const points = simulateSingleScenario({
      startHoldingsTwd,
      startCashTwd,
      startDebtTwd,
      cashFlowItems,
      cashProfile,
      annualLivingExpense,
      simConfig,
      preRetireRate: basePrePct / 100,
      postRetireRate: basePostPct / 100,
      lifeEvents,
      annualReturnOverrideFn: ({ isRetired, age, clecBucket, baseRate }) => {
        if (!isRetired) return baseRate;
        const retirementYear = Number(simConfig.retirementAge);
        if (age < retirementYear || age >= retirementYear + duration) return baseRate;
        if (clecBucket === 'core') return -(draw / duration);
        if (clecBucket === 'lever') return -Math.min(0.95, draw / duration * 1.2);
        if (clecBucket === 'defense') return -0.05;
        return baseRate;
      },
    });
    return { id, label, points };
  };

  const createClecDicePath = (diceConfig) => {
    if (simConfig.clecEnabled !== true || !diceConfig) return null;
    const startAge = Math.max(
      18,
      Math.min(95, Number(simConfig.currentAge) || 30)
    );
    const drawPct = Math.max(60, Math.min(80, Number(diceConfig.drawPct) || 70)) / 100;
    const drawYears = Math.max(
      1,
      Math.min(20, Number(diceConfig.drawYears) || 10)
    );
    const reboundPct =
      Math.max(0, Math.min(30, Number(diceConfig.reboundPct) || 18)) / 100;
    const drawEndAge = startAge + drawYears - 1;
    const points = simulateSingleScenario({
      startHoldingsTwd,
      startCashTwd,
      startDebtTwd,
      cashFlowItems,
      cashProfile,
      annualLivingExpense,
      simConfig,
      preRetireRate: basePrePct / 100,
      postRetireRate: basePostPct / 100,
      lifeEvents,
      annualReturnOverrideFn: ({ age, clecBucket, baseRate }) => {
        if (age >= startAge && age <= drawEndAge) {
          if (clecBucket === 'core') return -(drawPct / drawYears);
          if (clecBucket === 'lever') {
            return -Math.min(0.95, (drawPct / drawYears) * 1.2);
          }
          if (clecBucket === 'defense') return -0.05;
        }
        if (age > drawEndAge) {
          if (clecBucket === 'core') return reboundPct;
          if (clecBucket === 'lever') return reboundPct * 1.2;
          if (clecBucket === 'defense') return 0.0375;
        }
        return baseRate;
      },
    });
    return {
      id: 'stress-dice',
      label: `骰子：下跌 ${Math.round(drawPct * 100)}%，持續 ${drawYears} 年，上漲 ${Math.round(reboundPct * 100)}%`,
      points,
    };
  };

  const clecStressPaths = simConfig.clecEnabled === true
    ? [
        createClecStressPath(
          simConfig.clecMode === '7030' ? 67.6 : 70,
          'stress-mdd',
          simConfig.clecMode === '7030'
            ? 'CLEC 壓力：703 最大回撤 67.6%，空頭 10 年'
            : 'CLEC 壓力：433 最大回撤 70%，空頭 10 年'
        ),
        createClecStressPath(
          80,
          'stress-pure',
          '壓力基準：純 QQQ 最大回撤 80%，空頭 10 年'
        ),
        createClecDicePath(clecDiceConfig),
      ].filter(Boolean)
    : [];

  const combined = basePoints.map((bp, idx) => ({
    ...bp,
    conservativeNominal: conservativePoints[idx]?.netWorthNominal ?? bp.netWorthNominal,
    conservativeReal: conservativePoints[idx]?.netWorthReal ?? bp.netWorthReal,
    optimisticNominal: optimisticPoints[idx]?.netWorthNominal ?? bp.netWorthNominal,
    optimisticReal: optimisticPoints[idx]?.netWorthReal ?? bp.netWorthReal,
    ...(mcSummaryByAge ? mcSummaryByAge[idx] : {}),
    samplePathsAtAge: samplePaths.map((sp) => ({
      id: sp.id,
      label: sp.label,
      netWorthNominal: sp.points[idx]?.netWorthNominal ?? bp.netWorthNominal,
      netWorthReal: sp.points[idx]?.netWorthReal ?? bp.netWorthReal,
      appliedReturnRate: sp.points[idx]?.appliedReturnRate ?? 0,
    })),
    clecStressPathsAtAge: clecStressPaths.map((sp) => ({
      id: sp.id,
      label: sp.label,
      netWorthNominal: sp.points[idx]?.netWorthNominal ?? bp.netWorthNominal,
      netWorthReal: sp.points[idx]?.netWorthReal ?? bp.netWorthReal,
    })),
  }));

  return {
    basePrePct,
    basePostPct,
    spreadPct,
    annualLivingExpense,
    enableMonteCarlo,
    numRuns,
    preVolPct: preVol * 100,
    postVolPct: postVol * 100,
    mcSuccessRatePct,
    samplePaths,
    clecStressPaths,
    points: combined,
  };
}

export function formatCompactTwd(amount) {
  const num = Number(amount) || 0;
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  if (abs >= 100000000) {
    return `${sign}${(abs / 100000000).toFixed(2)} 億`;
  }
  if (abs >= 10000) {
    return `${sign}${Math.round(abs / 10000).toLocaleString('zh-TW')} 萬`;
  }
  return `${sign}${Math.round(abs).toLocaleString('zh-TW')}`;
}
