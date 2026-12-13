import React, { useEffect, useMemo, useRef, useState } from 'react';
import StepperHeader from './components/StepperHeader';
import HoldingsStep from './components/HoldingsStep';
import CashFlowStep from './components/CashFlowStep';
import SimulationStep from './components/SimulationStep';
import AssetAgeChartStep from './components/AssetAgeChartStep';
import {
  FX_STORAGE_KEY,
  GROWTH_CONFIG_STORAGE_KEY,
  PRICE_HISTORY_STORAGE_KEY,
  STORAGE_KEY,
  computeHoldingMetrics,
  computeWeightedPortfolioCagr,
  createSampleHoldings,
} from './utils/holdings';
import {
  CASHFLOW_STORAGE_KEY,
  CASH_PROFILE_STORAGE_KEY,
  DEFAULT_CASH_PROFILE,
  SAMPLE_CASHFLOW_ITEMS,
  computeCashFlowSummary,
} from './utils/cashFlow';
import {
  DEFAULT_SIM_CONFIG,
  LIFE_EVENTS_STORAGE_KEY,
  SAMPLE_LIFE_EVENTS,
  SIM_CONFIG_STORAGE_KEY,
} from './utils/simulation';
import { getTodayDateStr } from './utils/tradingDays';

const DEFAULT_GROWTH_CONFIG = {
  mentorName: '',
  mode: 'weighted',
  overridePortfolioCagr: 8,
  scenarioSpread: 2,
  overallNote: '',
};

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function loadInitialFx() {
  try {
    const raw = localStorage.getItem(FX_STORAGE_KEY);
    const num = parseFloat(raw);
    return !Number.isNaN(num) && num > 0 ? num : 32.0;
  } catch {
    return 32.0;
  }
}

function createId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function normalizeHolding(item) {
  return {
    id: item.id || createId(),
    market: item.market === 'US' ? 'US' : 'TW',
    symbol: String(item.symbol || '').trim().toUpperCase(),
    name: String(item.name || item.symbol || '').trim(),
    category: item.category || 'ETF',
    shares: Number(item.shares) || 0,
    avgCost: Number(item.avgCost) || 0,
    currentPrice:
      item.currentPrice !== undefined
        ? Number(item.currentPrice)
        : Number(item.avgCost) || 0,
    recordedDate: item.recordedDate || getTodayDateStr(),
    expectedCagr:
      item.expectedCagr !== undefined ? Number(item.expectedCagr) : 8,
    returnSource: item.returnSource || '投資老師預估',
    mentorNote: item.mentorNote || '',
  };
}

function normalizeCashFlowItem(item) {
  return {
    id: item.id || createId(),
    type: item.type === 'income' ? 'income' : 'expense',
    title: String(item.title || '').trim(),
    category: String(
      item.category || (item.type === 'income' ? '薪資收入' : '其他支出')
    ),
    frequency: item.frequency === 'annual' ? 'annual' : 'monthly',
    amount: Number(item.amount) || 0,
    endMonth: item.endMonth ? String(item.endMonth) : '',
    stopAtRetirement: item.stopAtRetirement === true,
    paymentMethod: ['cash', 'credit', 'installment', 'loan'].includes(item.paymentMethod)
      ? item.paymentMethod
      : 'cash',
    installmentMonths: Math.max(0, Number(item.installmentMonths) || 0),
    downPaymentTwd: Math.max(0, Number(item.downPaymentTwd) || 0),
    note: String(item.note || ''),
  };
}

function normalizeLifeEvent(item) {
  const age = Number(item.age) || 35;
  return {
    id: item.id || createId(),
    title: String(item.title || '').trim(),
    mode: item.mode === 'range' ? 'range' : 'once',
    age,
    endAge: item.mode === 'range' ? Number(item.endAge) || age : age,
    amount: Number(item.amount) || 0,
    paymentMethod: ['cash', 'credit', 'installment', 'loan'].includes(
      item.paymentMethod
    )
      ? item.paymentMethod
      : 'cash',
    downPayment: Math.max(0, Number(item.downPayment) || 0),
    termYears: Math.max(1, Number(item.termYears) || 1),
    annualInterestPct: Math.max(0, Number(item.annualInterestPct) || 0),
    note: String(item.note || ''),
  };
}

export default function App() {
  const [activeStep, setActiveStep] = useState(1);
  const [holdings, setHoldings] = useState(() => {
    const saved = loadJsonStorage(STORAGE_KEY, []);
    return Array.isArray(saved) ? saved.map(normalizeHolding) : [];
  });
  const [usdToTwd, setUsdToTwd] = useState(loadInitialFx);
  const [priceHistory, setPriceHistory] = useState(() =>
    loadJsonStorage(PRICE_HISTORY_STORAGE_KEY, {})
  );
  const [growthConfig, setGrowthConfig] = useState(() => ({
    ...DEFAULT_GROWTH_CONFIG,
    ...loadJsonStorage(GROWTH_CONFIG_STORAGE_KEY, {}),
  }));
  const [cashFlowItems, setCashFlowItems] = useState(() => {
    const saved = loadJsonStorage(CASHFLOW_STORAGE_KEY, []);
    return Array.isArray(saved) ? saved.map(normalizeCashFlowItem) : [];
  });
  const [cashProfile, setCashProfile] = useState(() => ({
    ...DEFAULT_CASH_PROFILE,
    ...loadJsonStorage(CASH_PROFILE_STORAGE_KEY, {}),
  }));
  const [simConfig, setSimConfig] = useState(() => ({
    ...DEFAULT_SIM_CONFIG,
    ...loadJsonStorage(SIM_CONFIG_STORAGE_KEY, {}),
  }));
  const [lifeEvents, setLifeEvents] = useState(() => {
    const saved = loadJsonStorage(LIFE_EVENTS_STORAGE_KEY, []);
    return Array.isArray(saved) ? saved.map(normalizeLifeEvent) : [];
  });

  const [isSyncingPrices, setIsSyncingPrices] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [diskSyncStatus, setDiskSyncStatus] = useState(
    '本機儲存就緒（同步寫入 data/portfolio.json）'
  );
  const hasHydratedFromDisk = useRef(false);

  // Hydrate from disk data/portfolio.json when localStorage keys are empty
  useEffect(() => {
    let active = true;
    fetch('/api/portfolio')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.exists || !json.data) {
          hasHydratedFromDisk.current = true;
          return;
        }
        const localSaved = loadJsonStorage(STORAGE_KEY, []);
        if (localSaved.length === 0 && Array.isArray(json.data.holdings)) {
          setHoldings(json.data.holdings.map(normalizeHolding));
          if (json.data.usdToTwd > 0) setUsdToTwd(Number(json.data.usdToTwd));
          if (json.data.growthConfig) {
            setGrowthConfig((prev) => ({ ...prev, ...json.data.growthConfig }));
          }
          if (json.data.priceHistory) {
            setPriceHistory(json.data.priceHistory);
          }
        }
        const localCashFlow = loadJsonStorage(CASHFLOW_STORAGE_KEY, []);
        if (
          localCashFlow.length === 0 &&
          Array.isArray(json.data.cashFlowItems)
        ) {
          setCashFlowItems(json.data.cashFlowItems.map(normalizeCashFlowItem));
        }
        if (
          !localStorage.getItem(CASH_PROFILE_STORAGE_KEY) &&
          json.data.cashProfile
        ) {
          setCashProfile((prev) => ({ ...prev, ...json.data.cashProfile }));
        }
        if (
          !localStorage.getItem(SIM_CONFIG_STORAGE_KEY) &&
          json.data.simConfig
        ) {
          setSimConfig((prev) => ({ ...prev, ...json.data.simConfig }));
        }
        const localEvents = loadJsonStorage(LIFE_EVENTS_STORAGE_KEY, []);
        if (localEvents.length === 0 && Array.isArray(json.data.lifeEvents)) {
          setLifeEvents(json.data.lifeEvents.map(normalizeLifeEvent));
        }
        hasHydratedFromDisk.current = true;
      })
      .catch(() => {
        hasHydratedFromDisk.current = true;
      });
    return () => {
      active = false;
    };
  }, []);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(holdings));
      localStorage.setItem(FX_STORAGE_KEY, String(usdToTwd));
      localStorage.setItem(
        PRICE_HISTORY_STORAGE_KEY,
        JSON.stringify(priceHistory)
      );
      localStorage.setItem(
        GROWTH_CONFIG_STORAGE_KEY,
        JSON.stringify(growthConfig)
      );
      localStorage.setItem(
        CASHFLOW_STORAGE_KEY,
        JSON.stringify(cashFlowItems)
      );
      localStorage.setItem(
        CASH_PROFILE_STORAGE_KEY,
        JSON.stringify(cashProfile)
      );
      localStorage.setItem(SIM_CONFIG_STORAGE_KEY, JSON.stringify(simConfig));
      localStorage.setItem(LIFE_EVENTS_STORAGE_KEY, JSON.stringify(lifeEvents));
    } catch {
      // ignore storage quota errors
    }
  }, [
    holdings,
    usdToTwd,
    priceHistory,
    growthConfig,
    cashFlowItems,
    cashProfile,
    simConfig,
    lifeEvents,
  ]);

  // Persist to local disk data/portfolio.json
  useEffect(() => {
    if (!hasHydratedFromDisk.current) return;
    const timer = setTimeout(() => {
      const weightedCagr = computeWeightedPortfolioCagr(holdings, usdToTwd);
      const cfSummary = computeCashFlowSummary(cashFlowItems, cashProfile);
      fetch('/api/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usdToTwd,
          holdings,
          growthConfig: {
            ...growthConfig,
            computedWeightedCagr: Number(weightedCagr.toFixed(2)),
          },
          priceHistory,
          cashProfile,
          cashFlowItems,
          cashFlowSummary: {
            monthlyIncome: Math.round(cfSummary.monthlyIncome),
            monthlyLivingExpense: Math.round(cfSummary.monthlyLivingExpense),
            monthlyDcaInvestment: Math.round(cfSummary.monthlyDcaInvestment),
            monthlyExpense: Math.round(cfSummary.monthlyExpense),
            annualNetSavings: Math.round(cfSummary.annualNetSavings),
            annualDcaInvestment: Math.round(cfSummary.annualDcaInvestment),
            annualInvestable: Math.round(cfSummary.annualInvestable),
            savingsRatePct: Number(cfSummary.savingsRatePct.toFixed(2)),
          },
          simConfig,
          lifeEvents,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((res) => {
          if (res?.ok) {
            setDiskSyncStatus(
              `已於 ${new Date(res.updatedAt).toLocaleTimeString(
                'zh-TW'
              )} 同步至本機 data/portfolio.json`
            );
          }
        })
        .catch(() => {
          setDiskSyncStatus(
            '目前僅儲存於瀏覽器 localStorage（未偵測到本機寫入端點）'
          );
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [
    holdings,
    usdToTwd,
    growthConfig,
    priceHistory,
    cashFlowItems,
    cashProfile,
    simConfig,
    lifeEvents,
  ]);

  const totalValueTwd = useMemo(() => {
    return holdings.reduce(
      (sum, h) => sum + computeHoldingMetrics(h, usdToTwd).valueTwd,
      0
    );
  }, [holdings, usdToTwd]);

  const weightedCagr = useMemo(
    () => computeWeightedPortfolioCagr(holdings, usdToTwd),
    [holdings, usdToTwd]
  );

  const effectiveStep1Cagr =
    growthConfig.mode === 'manual_override'
      ? Number(growthConfig.overridePortfolioCagr) || 0
      : weightedCagr;

  const cashFlowSummary = useMemo(
    () => computeCashFlowSummary(cashFlowItems, cashProfile),
    [cashFlowItems, cashProfile]
  );

  // Step 1 handlers
  const handleAddHolding = (payload) => {
    setHoldings((prev) => {
      const existing = prev.find(
        (item) =>
          item.market === payload.market &&
          item.symbol === payload.symbol
      );
      if (existing) {
        const existingShares = Number(existing.shares) || 0;
        const addedShares = Number(payload.shares) || 0;
        const existingCost = Number(existing.avgCost) || 0;
        const boughtCost = Number(payload.avgCost) || 0;
        const totalShares = existingShares + addedShares;
        const avgCost =
          totalShares > 0
            ? (existingShares * existingCost + addedShares * boughtCost) / totalShares
            : boughtCost;
        return prev.map((item) =>
          item.id === existing.id
            ? normalizeHolding({
                ...item,
                shares: totalShares,
                avgCost,
                currentPrice: payload.currentPrice ?? item.currentPrice,
                recordedDate: payload.recordedDate || item.recordedDate,
              })
            : item
        );
      }
      return [
        normalizeHolding({ id: createId(), ...payload }),
        ...prev,
      ];
    });
  };

  const handleUpdateHolding = (id, payload) => {
    setHoldings((prev) =>
      prev.map((item) =>
        item.id === id ? normalizeHolding({ ...item, ...payload }) : item
      )
    );
  };

  const handleDeleteHolding = (id) => {
    setHoldings((prev) => prev.filter((item) => item.id !== id));
  };

  const handleLoadSample = () => {
    const samples = createSampleHoldings().map((item) => ({
      ...item,
      id: createId(),
    }));
    setHoldings(samples);
    setGrowthConfig((prev) => ({
      ...prev,
      mentorName: prev.mentorName || '投資老師示範設定',
      overallNote:
        prev.overallNote ||
        '老師建議核心 ETF 長期持有並股息再投入，科技權值股依產業週期設定較高預期年化。',
    }));
  };

  const handleClearAll = () => {
    setHoldings([]);
    setSyncMessage('');
  };

  const handleSyncPrices = async () => {
    if (holdings.length === 0) return;
    setIsSyncingPrices(true);
    setSyncMessage('');

    try {
      const earliestDate = holdings
        .map((h) => h.recordedDate)
        .filter(Boolean)
        .sort()[0];

      const res = await fetch('/api/prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startDate: earliestDate,
          items: holdings.map((h) => ({ market: h.market, symbol: h.symbol })),
        }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const { results = {}, errors = {} } = await res.json();

      setPriceHistory((prev) => {
        const next = { ...prev };
        Object.entries(results).forEach(([key, payload]) => {
          next[key] = {
            ...(prev[key] || {}),
            ...(payload.pricesByDate || {}),
          };
        });
        return next;
      });

      setHoldings((prev) =>
        prev.map((h) => {
          const key = `${h.market}:${h.symbol}`;
          const datesMap = results[key]?.pricesByDate;
          if (!datesMap) return h;
          const sortedDates = Object.keys(datesMap).sort();
          if (sortedDates.length === 0) return h;
          const latestDate = sortedDates[sortedDates.length - 1];
          return {
            ...h,
            currentPrice: datesMap[latestDate],
          };
        })
      );

      const okCount = Object.keys(results).length;
      const errKeys = Object.keys(errors);
      if (errKeys.length > 0) {
        setSyncMessage(
          `已同步 ${okCount} 檔標的收盤價；${errKeys.join(
            ', '
          )} 無法自動取得（可於下方表格手動輸入收盤價）。`
        );
      } else {
        setSyncMessage(`已成功同步 ${okCount} 檔標的之營業日歷史收盤價。`);
      }
    } catch (err) {
      setSyncMessage(
        `同步失敗：${err.message}（您仍可直接於下方表格手動調整每日收盤價）`
      );
    } finally {
      setIsSyncingPrices(false);
    }
  };

  const handleSetManualPrice = (market, symbol, dateStr, price) => {
    const key = `${market}:${symbol}`;
    setPriceHistory((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [dateStr]: price,
      },
    }));
  };

  const handleUpdateHoldingGrowth = (id, patch) => {
    setHoldings((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleUpdateGrowthConfig = (patch) => {
    setGrowthConfig((prev) => ({ ...prev, ...patch }));
  };

  // Step 2 handlers
  const handleAddCashFlow = (payload) => {
    setCashFlowItems((prev) => [
      normalizeCashFlowItem({ id: createId(), ...payload }),
      ...prev,
    ]);
  };

  const handleUpdateCashFlow = (id, payload) => {
    setCashFlowItems((prev) =>
      prev.map((item) =>
        item.id === id ? normalizeCashFlowItem({ ...item, ...payload }) : item
      )
    );
  };

  const handleDeleteCashFlow = (id) => {
    setCashFlowItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUpdateCashProfile = (patch) => {
    setCashProfile((prev) => ({ ...prev, ...patch }));
  };

  const handleLoadSampleCashFlow = () => {
    setCashFlowItems(
      SAMPLE_CASHFLOW_ITEMS.map((item) =>
        normalizeCashFlowItem({ ...item, id: createId() })
      )
    );
  };

  const handleClearCashFlow = () => {
    setCashFlowItems([]);
  };

  // Step 3 handlers
  const handleUpdateSimConfig = (patch) => {
    setSimConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleAddLifeEvent = (payload) => {
    setLifeEvents((prev) => [
      normalizeLifeEvent({ id: createId(), ...payload }),
      ...prev,
    ]);
  };

  const handleUpdateLifeEvent = (id, payload) => {
    setLifeEvents((prev) =>
      prev.map((item) =>
        item.id === id ? normalizeLifeEvent({ ...item, ...payload }) : item
      )
    );
  };

  const handleDeleteLifeEvent = (id) => {
    setLifeEvents((prev) => prev.filter((item) => item.id !== id));
  };

  const handleLoadSampleEvents = () => {
    setLifeEvents(
      SAMPLE_LIFE_EVENTS.map((item) =>
        normalizeLifeEvent({ ...item, id: createId() })
      )
    );
  };

  const handleClearEvents = () => {
    setLifeEvents([]);
  };

  const handleExportJson = () => {
    const data = {
      app: 'WealthPath',
      exportedAt: new Date().toISOString(),
      usdToTwd,
      holdings,
      growthConfig,
      priceHistory,
      cashProfile,
      cashFlowItems,
      simConfig,
      lifeEvents,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wealthpath-portfolio-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const list = Array.isArray(parsed) ? parsed : parsed?.holdings;
        if (!Array.isArray(list)) {
          alert('匯入失敗：檔案格式不正確。');
          return;
        }
        const normalized = list
          .filter((item) => item && item.symbol && Number(item.shares) > 0)
          .map(normalizeHolding);
        setHoldings(normalized);
        if (parsed?.usdToTwd && Number(parsed.usdToTwd) > 0) {
          setUsdToTwd(Number(parsed.usdToTwd));
        }
        if (parsed?.growthConfig) {
          setGrowthConfig((prev) => ({ ...prev, ...parsed.growthConfig }));
        }
        if (parsed?.priceHistory) {
          setPriceHistory(parsed.priceHistory);
        }
        if (Array.isArray(parsed?.cashFlowItems)) {
          setCashFlowItems(parsed.cashFlowItems.map(normalizeCashFlowItem));
        }
        if (parsed?.cashProfile) {
          setCashProfile((prev) => ({ ...prev, ...parsed.cashProfile }));
        }
        if (parsed?.simConfig) {
          setSimConfig((prev) => ({ ...prev, ...parsed.simConfig }));
        }
        if (Array.isArray(parsed?.lifeEvents)) {
          setLifeEvents(parsed.lifeEvents.map(normalizeLifeEvent));
        }
      } catch {
        alert('匯入失敗：無法解析 JSON 檔案。');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="app-shell">
      <StepperHeader
        activeStep={activeStep}
        onSelectStep={setActiveStep}
        usdToTwd={usdToTwd}
        onChangeUsdToTwd={setUsdToTwd}
        holdingsCount={holdings.length}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
      />

      <main className="main-container">
        {activeStep === 1 && (
          <HoldingsStep
            holdings={holdings}
            usdToTwd={usdToTwd}
            priceHistory={priceHistory}
            growthConfig={growthConfig}
            isSyncingPrices={isSyncingPrices}
            syncMessage={syncMessage}
            diskSyncStatus={diskSyncStatus}
            onAddHolding={handleAddHolding}
            onUpdateHolding={handleUpdateHolding}
            onDeleteHolding={handleDeleteHolding}
            onLoadSample={handleLoadSample}
            onClearAll={handleClearAll}
            onSyncPrices={handleSyncPrices}
            onSetManualPrice={handleSetManualPrice}
            onUpdateHoldingGrowth={handleUpdateHoldingGrowth}
            onUpdateGrowthConfig={handleUpdateGrowthConfig}
            onNextStep={() => setActiveStep(2)}
          />
        )}

        {activeStep === 2 && (
          <CashFlowStep
            cashFlowItems={cashFlowItems}
            cashProfile={cashProfile}
            holdings={holdings}
            usdToTwd={usdToTwd}
            holdingsValueTwd={totalValueTwd}
            onAddCashFlow={handleAddCashFlow}
            onUpdateCashFlow={handleUpdateCashFlow}
            onDeleteCashFlow={handleDeleteCashFlow}
            onUpdateCashProfile={handleUpdateCashProfile}
            onLoadSampleCashFlow={handleLoadSampleCashFlow}
            onClearCashFlow={handleClearCashFlow}
            onPrevStep={() => setActiveStep(1)}
            onNextStep={() => setActiveStep(3)}
          />
        )}

        {activeStep === 3 && (
          <SimulationStep
            simConfig={simConfig}
            lifeEvents={lifeEvents}
            holdings={holdings}
            usdToTwd={usdToTwd}
            effectiveStep1Cagr={effectiveStep1Cagr}
            scenarioSpread={growthConfig.scenarioSpread}
            mentorName={growthConfig.mentorName}
            annualInvestable={cashFlowSummary.annualInvestable}
            annualExpenseFromStep2={cashFlowSummary.annualLivingExpense}
            onUpdateSimConfig={handleUpdateSimConfig}
            onAddLifeEvent={handleAddLifeEvent}
            onUpdateLifeEvent={handleUpdateLifeEvent}
            onDeleteLifeEvent={handleDeleteLifeEvent}
            onLoadSampleEvents={handleLoadSampleEvents}
            onClearEvents={handleClearEvents}
            onPrevStep={() => setActiveStep(2)}
            onNextStep={() => setActiveStep(4)}
          />
        )}

        {activeStep === 4 && (
          <AssetAgeChartStep
            holdingsCount={holdings.length}
            startHoldingsTwd={totalValueTwd}
            cashProfile={cashProfile}
            cashFlowItems={cashFlowItems}
            cashFlowSummary={cashFlowSummary}
            effectiveStep1Cagr={effectiveStep1Cagr}
            scenarioSpread={growthConfig.scenarioSpread}
            simConfig={simConfig}
            lifeEvents={lifeEvents}
            onBackToSimulation={() => setActiveStep(3)}
            onBackToHoldings={() => setActiveStep(1)}
            onBackToCashFlow={() => setActiveStep(2)}
          />
        )}
      </main>
    </div>
  );
}
