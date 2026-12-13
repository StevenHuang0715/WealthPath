import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  LineChart as LineChartIcon,
  AlertTriangle,
  Sliders,
  Flag,
  Shuffle,
  ShieldCheck,
} from 'lucide-react';
import { formatCompactTwd, runWealthProjection } from '../utils/simulation';
import { formatTwd } from '../utils/holdings';

const SAMPLE_PATH_COLORS = ['#e11d48', '#7c3aed', '#0896b2'];

function AssetAgeSvgChart({
  points,
  retirementAge,
  valueMode,
  enableMonteCarlo,
  clecStressPaths,
  showMcBand,
  showSamplePaths,
  showOptimistic,
  showConservative,
  hoverAge,
  onHoverAge,
}) {
  if (!points || points.length < 2) return null;

  const width = 920;
  const height = 400;
  const padLeft = 82;
  const padRight = 24;
  const padTop = 30;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const isReal = valueMode === 'real';

  const getVal = (p, key) => {
    switch (key) {
      case 'optimistic':
        return isReal ? p.optimisticReal : p.optimisticNominal;
      case 'conservative':
        return isReal ? p.conservativeReal : p.conservativeNominal;
      case 'mcP10':
        return isReal ? p.mcP10Real : p.mcP10Nominal;
      case 'mcP25':
        return isReal ? p.mcP25Real : p.mcP25Nominal;
      case 'mcP50':
        return isReal ? p.mcP50Real : p.mcP50Nominal;
      case 'mcP75':
        return isReal ? p.mcP75Real : p.mcP75Nominal;
      case 'mcP90':
        return isReal ? p.mcP90Real : p.mcP90Nominal;
      default:
        return isReal ? p.netWorthReal : p.netWorthNominal;
    }
  };

  const allVals = [];
  points.forEach((p) => {
    allVals.push(getVal(p, 'base'));
    if (showOptimistic) allVals.push(getVal(p, 'optimistic'));
    if (showConservative) allVals.push(getVal(p, 'conservative'));
    if (enableMonteCarlo && showMcBand) {
      allVals.push(getVal(p, 'mcP25'));
      allVals.push(getVal(p, 'mcP75'));
    }
    if (p.clecStressPathsAtAge) {
      p.clecStressPathsAtAge.forEach((sp) => {
        allVals.push(isReal ? sp.netWorthReal : sp.netWorthNominal);
      });
    }
  });

  const rawMin = Math.min(0, ...allVals);
  const rawMax = Math.max(100000, ...allVals);
  const paddingRange = (rawMax - rawMin) * 0.08 || 100000;
  const minVal = rawMin < 0 ? rawMin - paddingRange * 0.5 : 0;
  const maxVal = rawMax + paddingRange;
  const span = maxVal - minVal || 1;

  const xOfIndex = (i) => padLeft + (i / (points.length - 1)) * plotW;
  const yOfValue = (v) => padTop + plotH - ((v - minVal) / span) * plotH;

  const buildPath = (key) =>
    points
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${xOfIndex(idx).toFixed(1)} ${yOfValue(
            getVal(p, key)
          ).toFixed(1)}`
      )
      .join(' ');

  const buildBandPolygonPath = (upperKey, lowerKey) => {
    const upper = points
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${xOfIndex(idx).toFixed(1)} ${yOfValue(
            getVal(p, upperKey)
          ).toFixed(1)}`
      )
      .join(' ');
    const lower = [...points]
      .reverse()
      .map((p, revIdx) => {
        const idx = points.length - 1 - revIdx;
        return `L ${xOfIndex(idx).toFixed(1)} ${yOfValue(
          getVal(p, lowerKey)
        ).toFixed(1)}`;
      })
      .join(' ');
    return `${upper} ${lower} Z`;
  };

  const baseLinePath = buildPath('base');
  const baseAreaPath = `${baseLinePath} L ${xOfIndex(
    points.length - 1
  ).toFixed(1)} ${yOfValue(Math.max(0, minVal)).toFixed(1)} L ${xOfIndex(
    0
  ).toFixed(1)} ${yOfValue(Math.max(0, minVal)).toFixed(1)} Z`;

  const samplePathStrings =
    enableMonteCarlo && showSamplePaths && points[0]?.samplePathsAtAge
      ? points[0].samplePathsAtAge.map((_, pathIdx) =>
          points
            .map((p, idx) => {
              const sp = p.samplePathsAtAge[pathIdx];
              const v = isReal ? sp.netWorthReal : sp.netWorthNominal;
              return `${idx === 0 ? 'M' : 'L'} ${xOfIndex(idx).toFixed(
                1
              )} ${yOfValue(v).toFixed(1)}`;
            })
            .join(' ')
        )
      : [];

  const clecStressPathStrings =
    Array.isArray(clecStressPaths) && points[0]?.clecStressPathsAtAge
      ? clecStressPaths.map((_, pathIdx) =>
        points
          .map((p, idx) => {
            const sp = p.clecStressPathsAtAge[pathIdx];
            const v = isReal ? sp.netWorthReal : sp.netWorthNominal;
            return `${idx === 0 ? 'M' : 'L'} ${xOfIndex(idx).toFixed(
              1
            )} ${yOfValue(v).toFixed(1)}`;
          })
          .join(' ')
      )
      : [];

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = minVal + t * span;
    return { val, y: yOfValue(val) };
  });

  const ageSpan = points.length - 1;
  const xStep = ageSpan <= 15 ? 2 : ageSpan <= 35 ? 5 : 10;
  const xTicks = points
    .map((p, idx) => ({ age: p.age, idx, x: xOfIndex(idx) }))
    .filter(
      (item, i) =>
        i === 0 || i === points.length - 1 || item.age % xStep === 0
    );

  const retireIdx = points.findIndex((p) => p.age === retirementAge);
  const retireX = retireIdx >= 0 ? xOfIndex(retireIdx) : null;

  const activeHoverIdx =
    hoverAge !== null
      ? points.findIndex((p) => p.age === hoverAge)
      : points.length - 1;
  const safeHoverIdx = activeHoverIdx >= 0 ? activeHoverIdx : points.length - 1;
  const activePoint = points[safeHoverIdx];
  const hoverX = xOfIndex(safeHoverIdx);

  const handlePointerMove = (e) => {
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padLeft, Math.min(width - padRight, relX));
    const ratio = (clamped - padLeft) / plotW;
    const idx = Math.round(ratio * (points.length - 1));
    if (points[idx]) {
      onHoverAge(points[idx].age);
    }
  };

  return (
    <div className="asset-chart-wrapper">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="asset-chart-svg"
        onMouseMove={handlePointerMove}
        onMouseLeave={() => onHoverAge(null)}
        role="img"
        aria-label="資產與年齡蒙地卡羅模擬摺線圖"
      >
        <defs>
          <linearGradient id="baseAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(29, 78, 216, 0.14)" />
            <stop offset="100%" stopColor="rgba(29, 78, 216, 0.01)" />
          </linearGradient>
        </defs>

        {/* Y Gridlines */}
        {yTicks.map((t) => (
          <g key={t.val}>
            <line
              x1={padLeft}
              y1={t.y}
              x2={width - padRight}
              y2={t.y}
              stroke="#e2e8f0"
              strokeWidth="1"
            />
            <text
              x={padLeft - 10}
              y={t.y + 4}
              textAnchor="end"
              fontSize="11"
              fill="#64748b"
            >
              {formatCompactTwd(t.val)}
            </text>
          </g>
        ))}

        {/* Zero baseline if chart goes negative */}
        {minVal < 0 && (
          <line
            x1={padLeft}
            y1={yOfValue(0)}
            x2={width - padRight}
            y2={yOfValue(0)}
            stroke="#e11d48"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />
        )}

        {/* Monte Carlo Core Probability Fan Band (P25-P75) */}
        {enableMonteCarlo && showMcBand && (
          <g>
            <path
              d={buildBandPolygonPath('mcP75', 'mcP25')}
              fill="rgba(37, 99, 235, 0.16)"
            />
          </g>
        )}

        {/* Retirement vertical line */}
        {retireX !== null && (
          <g>
            <line
              x1={retireX}
              y1={padTop}
              x2={retireX}
              y2={padTop + plotH}
              stroke="#0f766e"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <rect
              x={Math.min(width - padRight - 72, Math.max(padLeft, retireX - 34))}
              y={padTop - 22}
              width="68"
              height="18"
              rx="9"
              fill="#ccfbf1"
            />
            <text
              x={Math.min(width - padRight - 38, Math.max(padLeft + 34, retireX))}
              y={padTop - 9}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="700"
              fill="#0f766e"
            >
              退休 {retirementAge}歲
            </text>
          </g>
        )}

        {/* X Axis Age Labels */}
        {xTicks.map((t) => (
          <text
            key={t.age}
            x={t.x}
            y={height - 14}
            textAnchor="middle"
            fontSize="11"
            fill="#64748b"
          >
            {t.age}歲
          </text>
        ))}

        {/* Deterministic Area + Optional Fixed Bounds */}
        {(!enableMonteCarlo || !showMcBand) && (
          <path d={baseAreaPath} fill="url(#baseAreaGrad)" />
        )}

        {showConservative && (
          <path
            d={buildPath('conservative')}
            fill="none"
            stroke="#d97706"
            strokeWidth="1.8"
            strokeDasharray="6 4"
          />
        )}

        {showOptimistic && (
          <path
            d={buildPath('optimistic')}
            fill="none"
            stroke="#059669"
            strokeWidth="1.8"
            strokeDasharray="6 4"
          />
        )}

        {/* Monte Carlo Volatile Sample Paths (Zig-Zag) */}
        {samplePathStrings.map((d, idx) => (
          <path
            key={`mc-sp-${idx}`}
            d={d}
            fill="none"
            stroke={SAMPLE_PATH_COLORS[idx % SAMPLE_PATH_COLORS.length]}
            strokeWidth="1.8"
            strokeOpacity="0.82"
          />
        ))}

        {clecStressPathStrings.map((d, idx) => (
          <path
            key={`clec-stress-${idx}`}
            d={d}
            fill="none"
            stroke={idx === 0 ? '#b45309' : idx === 1 ? '#dc2626' : '#7c3aed'}
            strokeWidth={idx === 2 ? 2.6 : 2}
            strokeDasharray={idx === 2 ? '6 3' : '5 4'}
          >
            <title>{clecStressPaths[idx]?.label}</title>
          </path>
        ))}

        {/* Monte Carlo Median P50 */}
        {enableMonteCarlo && showMcBand && (
          <path
            d={buildPath('mcP50')}
            fill="none"
            stroke="#0f766e"
            strokeWidth="2.4"
            strokeDasharray="4 2"
          />
        )}

        {/* Deterministic Smooth Teacher Baseline */}
        <path
          d={baseLinePath}
          fill="none"
          stroke="#1d4ed8"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Planned Event Markers on Base Curve */}
        {points.map((p, idx) => {
          if (p.eventMarkerSpendingNominal <= 0) return null;
          const cx = xOfIndex(idx);
          const cy = yOfValue(getVal(p, 'base'));
          return (
            <circle
              key={`ev-${p.age}`}
              cx={cx}
              cy={cy}
              r="4.5"
              fill="#e11d48"
              stroke="#ffffff"
              strokeWidth="1.5"
            >
              <title>
                {`${p.age}歲 重大花費 (${p.eventMarkerTitles.join('、')}): -${formatTwd(
                  p.eventMarkerSpendingNominal
                )}`}
              </title>
            </circle>
          );
        })}

        {/* Hover Crosshair & Active Dots */}
        <line
          x1={hoverX}
          y1={padTop}
          x2={hoverX}
          y2={padTop + plotH}
          stroke="#94a3b8"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        {enableMonteCarlo && showMcBand && (
          <circle
            cx={hoverX}
            cy={yOfValue(getVal(activePoint, 'mcP50'))}
            r="4.5"
            fill="#0f766e"
            stroke="#ffffff"
            strokeWidth="2"
          />
        )}

        <circle
          cx={hoverX}
          cy={yOfValue(getVal(activePoint, 'base'))}
          r="5"
          fill="#1d4ed8"
          stroke="#ffffff"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}

export default function AssetAgeChartStep({
  holdingsCount,
  startHoldingsTwd,
  cashProfile,
  cashFlowItems,
  cashFlowSummary,
  effectiveStep1Cagr,
  scenarioSpread,
  simConfig,
  lifeEvents,
  onBackToSimulation,
  onBackToHoldings,
  onBackToCashFlow,
}) {
  const [valueMode, setValueMode] = useState('nominal');
  const [showMcBand, setShowMcBand] = useState(true);
  const [showSamplePaths, setShowSamplePaths] = useState(true);
  const [showOptimistic, setShowOptimistic] = useState(false);
  const [showConservative, setShowConservative] = useState(false);
  const [hoverAge, setHoverAge] = useState(null);
  const [mcSeed, setMcSeed] = useState(20261213);
  const [clecDiceConfig, setClecDiceConfig] = useState({
    drawPct: 70,
    drawYears: 10,
    reboundPct: 18,
  });

  const rollClecDice = () => {
    setClecDiceConfig({
      drawPct: 60 + Math.floor(Math.random() * 21),
      drawYears: 5 + Math.floor(Math.random() * 11),
      reboundPct: 8 + Math.floor(Math.random() * 13),
    });
  };

  const projection = useMemo(() => {
    return runWealthProjection({
      startHoldingsTwd,
      startCashTwd: cashProfile.cashBalanceTwd,
      startDebtTwd: cashProfile.debtBalanceTwd,
      cashFlowItems,
      cashProfile,
      annualExpenseFromStep2: cashFlowSummary.annualLivingExpense,
      effectiveStep1Cagr,
      scenarioSpread,
      simConfig,
      lifeEvents,
      mcSeed,
      clecDiceConfig,
    });
  }, [
    startHoldingsTwd,
    cashProfile,
    cashFlowItems,
    cashFlowSummary,
    effectiveStep1Cagr,
    scenarioSpread,
    simConfig,
    lifeEvents,
    mcSeed,
    clecDiceConfig,
  ]);

  const {
    points,
    basePrePct,
    basePostPct,
    spreadPct,
    enableMonteCarlo,
    numRuns,
    preVolPct,
    mcSuccessRatePct,
    clecStressPaths,
  } = projection;

  const stats = useMemo(() => {
    if (!points || points.length === 0) return null;
    const isReal = valueMode === 'real';
    const pickBase = (p) => (isReal ? p.netWorthReal : p.netWorthNominal);
    const pickDice = (p) => {
      if (!p?.clecStressPathsAtAge) return null;
      const dice = p.clecStressPathsAtAge.find((sp) => sp.id === 'stress-dice');
      return dice ? (isReal ? dice.netWorthReal : dice.netWorthNominal) : null;
    };
    const pickP50 = (p) =>
      enableMonteCarlo
        ? isReal
          ? p.mcP50Real
          : p.mcP50Nominal
        : pickBase(p);
    const pickP10 = (p) => (isReal ? p.mcP10Real : p.mcP10Nominal);
    const pickP90 = (p) => (isReal ? p.mcP90Real : p.mcP90Nominal);

    const startPoint = points[0];
    const endPoint = points[points.length - 1];
    const retirePoint =
      points.find((p) => p.age === simConfig.retirementAge) || endPoint;
    const useDiceStats =
      simConfig.clecEnabled !== false && pickDice(endPoint) !== null;
    const pickPrimary = (p) =>
      useDiceStats ? (pickDice(p) ?? pickBase(p)) : pickBase(p);

    let peakPoint = startPoint;
    let firstNegativeAge = null;

    points.forEach((p) => {
      if (pickPrimary(p) > pickPrimary(peakPoint)) peakPoint = p;
      if (firstNegativeAge === null && pickPrimary(p) < 0) firstNegativeAge = p.age;
    });

    return {
      startVal: pickBase(startPoint),
      retireVal: useDiceStats ? pickPrimary(retirePoint) : pickP50(retirePoint),
      retireP10: enableMonteCarlo ? pickP10(retirePoint) : null,
      retireP90: enableMonteCarlo ? pickP90(retirePoint) : null,
      retireAge: retirePoint.age,
      endVal: useDiceStats ? pickPrimary(endPoint) : pickP50(endPoint),
      endP10: enableMonteCarlo ? pickP10(endPoint) : null,
      endP90: enableMonteCarlo ? pickP90(endPoint) : null,
      endAge: endPoint.age,
      peakVal: pickPrimary(peakPoint),
      peakAge: peakPoint.age,
      firstNegativeAge,
      useDiceStats,
    };
  }, [points, valueMode, simConfig.retirementAge, enableMonteCarlo]);

  const inspectedPoint = useMemo(() => {
    if (!points || points.length === 0) return null;
    if (hoverAge !== null) {
      const found = points.find((p) => p.age === hoverAge);
      if (found) return found;
    }
    return points[points.length - 1];
  }, [points, hoverAge]);

  const handleExportCsv = () => {
    const header = [
      '年齡',
      '西元年',
      '階段',
      '基準投入金額',
      '重大花費',
      '老師基準總淨資產(名目)',
      '00662原型(名目)',
      '00670L正2(名目)',
      '00865B空氣瓶(名目)',
      '蒙地卡羅P10(名目)',
      '蒙地卡羅P50中位數(名目)',
      '蒙地卡羅P90(名目)',
      '老師基準總淨資產(實質)',
      '重大花費項目',
    ];
    const rows = points.map((p) => [
      p.age,
      p.calendarYear,
      p.isRetired ? '退休提領期' : '工作累積期',
      Math.round(p.portfolioContributionNominal),
      Math.round(p.eventSpendingNominal),
      Math.round(p.netWorthNominal),
      Math.round(p.clecCoreNominal || 0),
      Math.round(p.clecLeverNominal || 0),
      Math.round(p.clecDefenseNominal || 0),
      enableMonteCarlo ? Math.round(p.mcP10Nominal) : '',
      enableMonteCarlo ? Math.round(p.mcP50Nominal) : '',
      enableMonteCarlo ? Math.round(p.mcP90Nominal) : '',
      Math.round(p.netWorthReal),
      p.eventTitles.join('、'),
    ]);

    const csvContent =
      '\uFEFF' + [header, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wealthpath-projection-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildAiExport = () => ({
    exportedAt: new Date().toISOString(),
    system: 'WealthPath',
    mode: isReal ? 'real_purchase_power' : 'nominal',
    parameters: {
      currentAge: simConfig.currentAge,
      retirementAge: simConfig.retirementAge,
      targetAge: simConfig.targetAge,
      inflationRatePct: simConfig.inflationRatePct,
      savingsGrowthPct: simConfig.savingsGrowthPct,
      cashInterestPct: simConfig.cashInterestPct,
      preRetirementCagrPct: projection.basePrePct,
      postRetirementCagrPct: projection.basePostPct,
      monteCarloEnabled: enableMonteCarlo,
      monteCarloRuns: numRuns,
      preRetirementVolatilityPct: projection.preVolPct,
      postRetirementVolatilityPct: projection.postVolPct,
      mcSeed,
      clecDiceDrawPct: clecDiceConfig.drawPct,
      clecDiceDrawYears: clecDiceConfig.drawYears,
      clecDiceReboundPct: clecDiceConfig.reboundPct,
      clecDiceReboundYears:
        Math.max(0, simConfig.targetAge - simConfig.currentAge - clecDiceConfig.drawYears),
      retirementAnnualExpenseNominal:
        projection.annualLivingExpense,
    },
    startingPosition: {
      holdingsTwd: startHoldingsTwd,
      cashTwd: cashProfile.cashBalanceTwd,
      debtTwd: cashProfile.debtBalanceTwd,
      netWorthTwd: startHoldingsTwd + cashProfile.cashBalanceTwd - cashProfile.debtBalanceTwd,
    },
    cashFlowSummary,
    cashFlowItems,
    lifeEvents,
    monteCarlo: enableMonteCarlo
      ? {
          successRatePct: mcSuccessRatePct,
          percentileDefinition: 'P25 = 25th percentile, P50 = median, P75 = 75th percentile',
        }
      : null,
    yearly: points.map((p) => ({
      age: p.age,
      calendarYear: p.calendarYear,
      phase: p.isRetired ? 'retirement' : 'accumulation',
      portfolioContributionNominal: p.portfolioContributionNominal,
      dcaContributionNominal: p.dcaContributionNominal,
      retirementOrLivingNetCashFlowNominal: p.netCashFlowNominal,
      majorEventSpendingNominal: p.eventSpendingNominal,
      majorEventTitles: p.eventTitles,
      appliedReturnRatePct: p.appliedReturnRate * 100,
      portfolioNominal: p.portfolioNominal,
      clec00662Nominal: p.clecCoreNominal,
      clec00670LNominal: p.clecLeverNominal,
      clec00865BNominal: p.clecDefenseNominal,
      cashNominal: p.cashNominal,
      netWorthNominal: p.netWorthNominal,
      netWorthReal: p.netWorthReal,
      monteCarlo: enableMonteCarlo
        ? {
            p25Nominal: p.mcP25Nominal,
            p50Nominal: p.mcP50Nominal,
            p75Nominal: p.mcP75Nominal,
            p25Real: p.mcP25Real,
            p50Real: p.mcP50Real,
            p75Real: p.mcP75Real,
          }
        : null,
    })),
  });

  const downloadTextFile = (content, mimeType, extension) => {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wealthpath-ai-analysis-${new Date()
      .toISOString()
      .slice(0, 10)}.${extension}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    downloadTextFile(
      JSON.stringify(buildAiExport(), null, 2),
      'application/json',
      'json'
    );
  };

  const handleExportTxt = () => {
    const data = buildAiExport();
    const lines = [
      'WealthPath annual projection for AI analysis',
      `exportedAt: ${data.exportedAt}`,
      `mode: ${data.mode}`,
      '',
      '[parameters]',
      ...Object.entries(data.parameters).map(([key, value]) => `${key}: ${value}`),
      '',
      '[startingPosition]',
      ...Object.entries(data.startingPosition).map(([key, value]) => `${key}: ${value}`),
      '',
      '[monteCarlo]',
      `enabled: ${enableMonteCarlo}`,
      `successRatePct: ${mcSuccessRatePct}`,
      '',
      '[yearly]',
      'age,calendarYear,phase,portfolioContributionNominal,dcaContributionNominal,netCashFlowNominal,majorEventSpendingNominal,netWorthNominal,netWorthReal,p25Nominal,p50Nominal,p75Nominal',
      ...data.yearly.map((p) =>
        [
          p.age,
          p.calendarYear,
          p.phase,
          p.portfolioContributionNominal,
          p.dcaContributionNominal,
          p.retirementOrLivingNetCashFlowNominal,
          p.majorEventSpendingNominal,
          p.netWorthNominal,
          p.netWorthReal,
          p.monteCarlo?.p25Nominal ?? '',
          p.monteCarlo?.p50Nominal ?? '',
          p.monteCarlo?.p75Nominal ?? '',
        ].join(',')
      ),
    ];
    downloadTextFile(lines.join('\n'), 'text/plain', 'txt');
  };

  const isReal = valueMode === 'real';

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-title">第四步：財務總檢視與「資產 × 年齡」蒙地卡羅摺線圖</h2>
          <p className="page-subtitle">
            結合 {holdingsCount} 檔持股、收支定投與老師預期年化（{basePrePct.toFixed(2)}%），透過蒙地卡羅模擬市場大起大落的可能軌跡。
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {enableMonteCarlo && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setMcSeed(Math.floor(Math.random() * 1000000000))}
            >
              <Shuffle size={14} />
              重新抽樣波動路徑
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportCsv}
          >
            <Download size={14} />
            匯出逐年模擬 CSV
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportJson}
          >
            <Download size={14} />
            匯出 JSON（AI 分析）
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportTxt}
          >
            <Download size={14} />
            匯出 TXT（AI 分析）
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onBackToSimulation}
          >
            <Sliders size={14} />
            調整模擬參數
          </button>
        </div>
      </div>

      {/* Warning banner if portfolio runs negative */}
      {stats?.firstNegativeAge !== null && (
        <div className="warning-banner" style={{ marginBottom: '18px' }}>
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>資金缺口提醒：</strong>在基準情境下，預估淨資產於{' '}
            <strong>{stats.firstNegativeAge} 歲</strong> 轉為負值。建議回到{' '}
            <button
              type="button"
              className="inline-link-btn"
              onClick={onBackToCashFlow}
            >
              第二步提高儲蓄投資
            </button>{' '}
            或到{' '}
            <button
              type="button"
              className="inline-link-btn"
              onClick={onBackToSimulation}
            >
              第三步調整退休年齡／花費規劃
            </button>
            。
          </div>
        </div>
      )}

      {/* Top KPI Overview */}
      {stats && (
        <section className="kpi-grid" aria-label="財務模擬總檢視">
          <div className="kpi-card">
            <div className="kpi-label">
              <span>起始總淨資產（{simConfig.currentAge} 歲）</span>
            </div>
            <div className="kpi-value tabular">
              {formatCompactTwd(stats.startVal)}
            </div>
            <div className="kpi-sub tabular">{formatTwd(stats.startVal)}</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>
                退休時預估資產（{stats.retireAge} 歲
                {stats.useDiceStats ? ' · 擲骰子情境' : enableMonteCarlo ? ' P50' : ''}）
              </span>
            </div>
            <div
              className="kpi-value tabular"
              style={{ color: 'var(--accent-primary)' }}
            >
              {formatCompactTwd(stats.retireVal)}
            </div>
            <div className="kpi-sub tabular">
              {stats.useDiceStats
                ? '骰子情境結果'
                : enableMonteCarlo
                ? `P10~P90：${formatCompactTwd(
                    stats.retireP10
                  )} ～ ${formatCompactTwd(stats.retireP90)}`
                : formatTwd(stats.retireVal)}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>模擬結束資產（{stats.endAge} 歲）</span>
            </div>
            <div
              className={`kpi-value tabular ${
                stats.endVal >= 0 ? '' : 'text-loss'
              }`}
            >
              {formatCompactTwd(stats.endVal)}
            </div>
            <div className="kpi-sub tabular">
              {stats.useDiceStats
                ? '骰子情境結果'
                : enableMonteCarlo
                ? `P10~P90：${formatCompactTwd(
                    stats.endP10
                  )} ～ ${formatCompactTwd(stats.endP90)}`
                : formatTwd(stats.endVal)}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>
                {enableMonteCarlo
                  ? `蒙地卡羅計畫成功率（${numRuns} 次）`
                  : stats.useDiceStats
                  ? `骰子情境峰值（${stats.peakAge} 歲）`
                  : `峰值最高資產（${stats.peakAge} 歲）`}
              </span>
              {enableMonteCarlo && <ShieldCheck size={14} />}
            </div>
            <div
              className={`kpi-value tabular ${
                enableMonteCarlo
                  ? mcSuccessRatePct >= 85
                    ? 'text-gain'
                    : mcSuccessRatePct >= 65
                    ? ''
                    : 'text-loss'
                  : 'text-gain'
              }`}
            >
              {enableMonteCarlo
                ? `${mcSuccessRatePct.toFixed(1)}%`
                : formatCompactTwd(stats.peakVal)}
            </div>
            <div className="kpi-sub tabular">
              {stats.useDiceStats
                ? '骰子情境最高資產'
                : enableMonteCarlo
                ? `全程（至 ${stats.endAge} 歲）資產不歸零之機率`
                : formatTwd(stats.peakVal)}
            </div>
          </div>
        </section>
      )}

      {simConfig.clecEnabled !== false && stats && (
        <section className="card panel-pad" style={{ marginBottom: '18px' }}>
          <h3 className="card-title" style={{ marginBottom: '8px' }}>
            <ShieldCheck size={17} />
            CLEC 退休防禦與空頭壓力測試
          </h3>
          <p className="panel-desc">
            配置：{simConfig.clecMode === '7030'
              ? '70/30（00662 70%＋00865B 30%）'
              : '433（00662 40%＋00670L 30%＋00865B 30%）'}
            ｜提領上限：{simConfig.clecWithdrawalRatePct ?? 2}%｜獲利鎖定：
            {simConfig.clecRebalancePct ?? 30}%｜空頭加碼：
            {simConfig.clecBearDipPct ?? 2}%／年
          </p>
          <div className="allocation-header" style={{ marginTop: '10px' }}>
            {(() => {
              const retirementPoint =
                points.find((p) => p.age === simConfig.retirementAge) || points[0];
              const defenseAtRetirement =
                retirementPoint?.clecDefenseNominal || 0;
              const required15x =
                (projection.annualLivingExpense || 0) * 15;
              const isAdequateFor15x =
                retirementPoint?.netWorthNominal >= required15x;
              const twoPctCoverage =
                retirementPoint?.netWorthNominal
                  ? defenseAtRetirement /
                    (retirementPoint.netWorthNominal *
                      (Math.max(1, Math.min(3, simConfig.clecWithdrawalRatePct ?? 2)) /
                        100))
                  : 0;
              return (
                <>
                  <div>
                    <span className="kpi-sub">退休當年 00865B 空氣瓶</span>
                    <div className="kpi-value tabular" style={{ fontSize: '24px', color: '#0f766e' }}>
                      {formatCompactTwd(defenseAtRetirement)}
                    </div>
                  </div>
                  <div>
                    <span className="kpi-sub">理論 2% 提領覆蓋年數</span>
                    <div className="kpi-value tabular" style={{ fontSize: '24px' }}>
                      {twoPctCoverage.toFixed(1)} 年
                    </div>
                  </div>
                  <div>
                    <span className="kpi-sub">退休資產是否達 15 倍年支出</span>
                    <div
                      className={`kpi-value tabular ${isAdequateFor15x ? 'text-gain' : 'text-loss'}`}
                      style={{ fontSize: '24px' }}
                    >
                      {isAdequateFor15x ? '達標' : '未達標'}
                    </div>
                    <div className="kpi-sub tabular">
                      目前年支出×15：{formatCompactTwd(required15x)}
                    </div>
                  </div>
                  {simConfig.clecStressTest !== false && (
                    <div>
                      <span className="kpi-sub">退休第一年壓力情境</span>
                      <div className="kpi-sub">
                        00662 -50% ｜00670L -70% ｜00865B -5%
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </section>
      )}

      {/* Main Asset vs Age Chart Card */}
      <section className="card panel-pad" style={{ marginBottom: '20px' }}>
        <div className="chart-toolbar">
          <div>
            <h3 className="card-title">
              <LineChartIcon size={17} />
              資產 × 年齡趨勢摺線圖
              {enableMonteCarlo && '（蒙地卡羅機率扇形＋波動路徑）'}
            </h3>
            <p className="panel-desc tabular">
              退休前基準年化 <strong>{basePrePct.toFixed(2)}%</strong>
              {enableMonteCarlo ? `（波動率 σ=${preVolPct.toFixed(1)}%）` : ''}
              {' ・ '}退休後年化 <strong>{basePostPct.toFixed(2)}%</strong>
            </p>
          </div>

          <div className="chart-controls">
            <div className="segmented-control" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className={`seg-btn ${valueMode === 'nominal' ? 'active' : ''}`}
                onClick={() => setValueMode('nominal')}
              >
                名目金額
              </button>
              <button
                type="button"
                className={`seg-btn ${valueMode === 'real' ? 'active' : ''}`}
                onClick={() => setValueMode('real')}
              >
                實質購買力
              </button>
            </div>

            {enableMonteCarlo && (
              <>
                <label className="toggle-pill">
                  <input
                    type="checkbox"
                    checked={showMcBand}
                    onChange={(e) => setShowMcBand(e.target.checked)}
                  />
                  機率扇形 (P10–P90)
                </label>
                <label className="toggle-pill">
                  <input
                    type="checkbox"
                    checked={showSamplePaths}
                    onChange={(e) => setShowSamplePaths(e.target.checked)}
                  />
                  隨機震盪路徑 (3條)
                </label>
              </>
            )}

            <label className="toggle-pill">
              <input
                type="checkbox"
                checked={showOptimistic}
                onChange={(e) => setShowOptimistic(e.target.checked)}
              />
              固定樂觀 (+{spreadPct}%)
            </label>

            <label className="toggle-pill">
              <input
                type="checkbox"
                checked={showConservative}
                onChange={(e) => setShowConservative(e.target.checked)}
              />
              固定保守 (-{spreadPct}%)
            </label>
          </div>
        </div>

        {simConfig.clecEnabled !== false && (
          <div className="mc-config-box" style={{ marginBottom: '12px' }}>
            <div className="allocation-header" style={{ marginBottom: '8px' }}>
              <div>
                <strong>🎲 CLEC 擲骰子壓力情境</strong>
                <div className="kpi-sub" style={{ marginTop: '4px' }}>
                  下跌幅度 {clecDiceConfig.drawPct}%｜下跌期間 {clecDiceConfig.drawYears} 年｜
                  上漲幅度 {clecDiceConfig.reboundPct}%｜上漲期間至 85 歲：
                  {Math.max(0, simConfig.targetAge - simConfig.currentAge - clecDiceConfig.drawYears)} 年
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={rollClecDice}
              >
                🎲 擲骰子
              </button>
            </div>
          </div>
        )}

        {/* Interactive Hover Readout Bar */}
        {inspectedPoint && (
          <div className="hover-readout-bar tabular">
            <div>
              <span className="kpi-sub">
                {hoverAge !== null ? '游標檢視年齡' : '模擬終點'}
              </span>
              <div>
                <strong>
                  {inspectedPoint.age} 歲（{inspectedPoint.calendarYear} 年）
                </strong>{' '}
                <span className="cat-pill">
                  {inspectedPoint.isRetired ? '退休提領期' : '工作累積期'}
                </span>
              </div>
            </div>

            <div>
              <span className="kpi-sub">平滑老師基準線</span>
              <div style={{ color: 'var(--accent-primary)', fontWeight: 700 }}>
                {formatTwd(
                  isReal
                    ? inspectedPoint.netWorthReal
                    : inspectedPoint.netWorthNominal
                )}
              </div>
            </div>

            {enableMonteCarlo && (
              <>
                <div>
                  <span className="kpi-sub">蒙地卡羅中位數 (P50)</span>
                  <div style={{ color: '#0f766e', fontWeight: 700 }}>
                    {formatTwd(
                      isReal
                        ? inspectedPoint.mcP50Real
                        : inspectedPoint.mcP50Nominal
                    )}
                  </div>
                </div>

                <div>
                  <span className="kpi-sub">悲觀 P10 ～ 樂觀 P90 區間</span>
                  <div style={{ fontWeight: 600 }}>
                    {formatCompactTwd(
                      isReal
                        ? inspectedPoint.mcP10Real
                        : inspectedPoint.mcP10Nominal
                    )}{' '}
                    ～{' '}
                    {formatCompactTwd(
                      isReal
                        ? inspectedPoint.mcP90Real
                        : inspectedPoint.mcP90Nominal
                    )}
                  </div>
                </div>
              </>
            )}

            <div>
              <span className="kpi-sub">當年重大花費</span>
              <div
                className={
                  inspectedPoint.eventSpendingNominal > 0 ? 'text-loss' : ''
                }
                style={{ fontWeight: 600 }}
              >
                {inspectedPoint.eventSpendingNominal > 0
                  ? `-${formatTwd(
                      inspectedPoint.eventSpendingNominal
                    )} (${inspectedPoint.eventTitles.join('、')})`
                  : '無'}
              </div>
            </div>
          </div>
        )}

        <AssetAgeSvgChart
          points={points}
          retirementAge={simConfig.retirementAge}
          valueMode={valueMode}
          enableMonteCarlo={enableMonteCarlo}
          clecStressPaths={clecStressPaths}
          showMcBand={showMcBand}
          showSamplePaths={showSamplePaths}
          showOptimistic={showOptimistic}
          showConservative={showConservative}
          hoverAge={hoverAge}
          onHoverAge={setHoverAge}
        />

        <div className="allocation-legend" style={{ marginTop: '12px' }}>
          <div className="legend-item">
            <span className="legend-dot" style={{ background: '#1d4ed8' }} />
            <span>平滑基準（老師預期年化）</span>
          </div>
          {enableMonteCarlo && showMcBand && (
            <>
              <div className="legend-item">
                <span className="legend-dot" style={{ background: '#0f766e' }} />
                <span>蒙地卡羅中位數 P50</span>
              </div>
              <div className="legend-item">
                <span
                  className="legend-dot"
                  style={{ background: 'rgba(37, 99, 235, 0.35)' }}
                />
                <span>淺藍核心區間：P25–P75（排除更高低機率極端值）</span>
              </div>
            </>
          )}
          {enableMonteCarlo && showSamplePaths && (
            <div className="legend-item">
              <span className="legend-dot" style={{ background: '#7c3aed' }} />
              <span>實線細折線：3 條真實震盪抽樣走勢（點上方可重新抽樣）</span>
            </div>
          )}
          {simConfig.clecEnabled !== false && (
            <>
              <div className="legend-item">
                <span className="legend-dot" style={{ background: '#b45309' }} />
                <span>CLEC 壓力：433 最大回撤 70% 或 703 最大回撤 67.6%，空頭 10 年</span>
              </div>
              <div className="legend-item">
                <span className="legend-dot" style={{ background: '#dc2626' }} />
                <span>壓力基準：純 QQQ 最大回撤 80%，空頭 10 年</span>
              </div>
              <div className="legend-item">
                <span className="legend-dot" style={{ background: '#7c3aed' }} />
                <span>
                  擲骰子：下跌 {clecDiceConfig.drawPct}% × {clecDiceConfig.drawYears} 年；
                  上漲 {clecDiceConfig.reboundPct}%
                </span>
              </div>
            </>
          )}
          <div className="legend-item">
            <span className="legend-dot" style={{ background: '#e11d48' }} />
            <span>紅點標記：該年齡有重大花費</span>
          </div>
        </div>
      </section>

      {/* Year-by-Year Financial Projection Table */}
      <section className="card table-card" aria-label="逐年資產預估明細表">
        <div className="table-toolbar">
          <h3 className="card-title">
            <Flag size={16} />
            逐年財務檢視與蒙地卡羅區間表（{points.length} 年）
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="kpi-sub">
              金額顯示模式：{isReal ? '已折算今日購買力（實質）' : '未來名目金額'}
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleExportJson}
            >
              <Download size={14} />
              JSON
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleExportTxt}
            >
              <Download size={14} />
              TXT
            </button>
          </div>
        </div>

        <div className="table-scroll" style={{ maxHeight: '420px', overflowY: 'auto' }}>
          <table className="holdings-table">
            <thead>
              <tr>
                <th>年齡 / 年度</th>
                <th>階段</th>
                <th className="num">當年投入股市</th>
                <th className="num">重大花費</th>
                <th className="num">平滑老師基準</th>
                {simConfig.clecEnabled !== false && (
                  <>
                    <th className="num">00662 原型</th>
                    <th className="num">00670L 正 2</th>
                    <th className="num">00865B 空氣瓶</th>
                  </>
                )}
                {enableMonteCarlo && (
                  <>
                    <th className="num">蒙地卡羅 P50</th>
                    <th className="num">P25 ～ P75 核心區間</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="tabular">
              {points.map((p) => {
                const baseWorth = isReal ? p.netWorthReal : p.netWorthNominal;
                const p50Worth = isReal ? p.mcP50Real : p.mcP50Nominal;
                const p25Worth = isReal ? p.mcP25Real : p.mcP25Nominal;
                const p75Worth = isReal ? p.mcP75Real : p.mcP75Nominal;

                return (
                  <tr
                    key={p.age}
                    className={
                      p.age === simConfig.retirementAge ? 'editing-row' : ''
                    }
                  >
                    <td>
                      <strong>{p.age} 歲</strong>{' '}
                      <span className="ticker-name">({p.calendarYear})</span>
                    </td>
                    <td>
                      <span className="cat-pill">
                        {p.isRetired ? '退休提領' : '工作累積'}
                      </span>
                    </td>
                    <td className="num">
                      {p.yearIndex === 0
                        ? '起始年'
                        : p.isRetired
                        ? formatTwd(p.netCashFlowNominal, true)
                        : formatTwd(p.portfolioContributionNominal, true)}
                    </td>
                    <td className="num">
                      {p.eventSpendingNominal > 0 ? (
                        <span className="text-loss">
                          -{formatTwd(p.eventSpendingNominal)}
                          <div className="ticker-name">
                            {p.eventTitles.join('、')}
                          </div>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td
                      className={`num ${baseWorth < 0 ? 'text-loss' : ''}`}
                    >
                      <strong>{formatTwd(baseWorth)}</strong>
                    </td>
                    {simConfig.clecEnabled !== false && (
                      <>
                        <td className="num">{formatTwd(p.clecCoreNominal || 0)}</td>
                        <td className="num">{formatTwd(p.clecLeverNominal || 0)}</td>
                        <td className="num" style={{ color: '#0f766e' }}>
                          <strong>{formatTwd(p.clecDefenseNominal || 0)}</strong>
                        </td>
                      </>
                    )}
                    {enableMonteCarlo && (
                      <>
                        <td className="num" style={{ color: '#0f766e' }}>
                          <strong>{formatTwd(p50Worth)}</strong>
                        </td>
                        <td className="num">
                          <span className="ticker-name">
                            {formatCompactTwd(p25Worth)} ～{' '}
                            {formatCompactTwd(p75Worth)}
                          </span>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Footer */}
      <div className="card step-footer-bar">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onBackToSimulation}
        >
          <ArrowLeft size={15} />
          回到第三步：模擬參數與波動率
        </button>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onBackToHoldings}
          >
            調整持股與老師年化
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onBackToCashFlow}
          >
            調整收入與支出
          </button>
        </div>
      </div>
    </div>
  );
}
