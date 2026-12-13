import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  PieChart,
  Briefcase,
  ArrowRight,
  Sparkles,
  RotateCcw,
  Check,
  X,
  Calendar,
  GraduationCap,
} from 'lucide-react';
import {
  CATEGORIES,
  DEFAULT_CAGR_BY_CATEGORY,
  MARKETS,
  PALETTE,
  QUICK_TICKERS,
  computeHoldingMetrics,
  computeWeightedPortfolioCagr,
  formatNativeCurrency,
  formatPercent,
  formatShares,
  formatTwd,
} from '../utils/holdings';
import { computeDailyValuationSeries, getTodayDateStr } from '../utils/tradingDays';
import DailyValuationPanel from './DailyValuationPanel';
import GrowthAssumptionsPanel from './GrowthAssumptionsPanel';

function createEmptyForm() {
  return {
    market: 'TW',
    symbol: '',
    name: '',
    category: 'ETF',
    shares: '',
    avgCost: '',
    currentPrice: '',
    recordedDate: getTodayDateStr(),
    expectedCagr: String(DEFAULT_CAGR_BY_CATEGORY.ETF),
  };
}

function parseRocTwseDate(dateText) {
  const parts = String(dateText).split('/');
  if (parts.length !== 3) return null;
  const year = Number(parts[0]) + 1911;
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

async function fetchTwseMarketPrice(symbol, targetDate) {
  const date = new Date(`${targetDate}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new Error('交易日期格式錯誤');
  const month = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}01`;
  const url =
    `https://www.twse.com.tw/exchangeReport/STOCK_DAY` +
    `?response=json&date=${month}&stockNo=${encodeURIComponent(symbol)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('證交所連線失敗');
  const json = await response.json();
  if (!Array.isArray(json?.data) || json.data.length === 0) {
    throw new Error('證交所查無該標的');
  }

  const rows = json.data
    .map((row) => ({
      date: parseRocTwseDate(row[0]),
      price: Number(String(row[6] || '').replace(/,/g, '')),
    }))
    .filter((row) => row.date && Number.isFinite(row.price))
    .sort((a, b) => a.date.localeCompare(b.date));

  const exact = rows.find((row) => row.date === targetDate);
  if (exact) return { ...exact, source: '證交所 TWSE' };
  const previous = [...rows].reverse().find((row) => row.date <= targetDate);
  if (previous) return { ...previous, source: '證交所 TWSE（最近交易日）' };
  throw new Error('證交所查無該日收盤價');
}

async function fetchYahooMarketPrice(symbol, market, targetDate) {
  const ticker = market === 'TW' && !symbol.includes('.')
    ? `${symbol}.TW`
    : symbol;
  const targetMs = Date.parse(`${targetDate}T00:00:00Z`);
  if (Number.isNaN(targetMs)) throw new Error('交易日期格式錯誤');
  const period1 = Math.floor((targetMs - 14 * 86400000) / 1000);
  const period2 = Math.floor((targetMs + 14 * 86400000) / 1000);
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}` +
    `?period1=${period1}&period2=${period2}&interval=1d&includePrePost=false`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('Yahoo 公開資料連線失敗');
  const json = await response.json();
  const result = json?.chart?.result?.[0];
  if (!result || !Array.isArray(result.timestamp)) {
    throw new Error('Yahoo 查無該標的');
  }

  const offset = result.meta?.gmtoffset || 0;
  const closes = result.indicators?.quote?.[0]?.close || [];
  const rows = result.timestamp
    .map((timestamp, index) => {
      const date = new Date((timestamp + offset) * 1000);
      const y = date.getUTCFullYear();
      const m = String(date.getUTCMonth() + 1).padStart(2, '0');
      const d = String(date.getUTCDate()).padStart(2, '0');
      const price = closes[index];
      return {
        date: `${y}-${m}-${d}`,
        price: typeof price === 'number' ? price : null,
      };
    })
    .filter((row) => row.date && Number.isFinite(row.price))
    .sort((a, b) => a.date.localeCompare(b.date));

  const exact = rows.find((row) => row.date === targetDate);
  if (exact) return { ...exact, source: ticker };
  const following = rows.find((row) => row.date >= targetDate);
  if (following) return { ...following, source: `${ticker}（最近交易日）` };
  throw new Error('Yahoo 查無該日收盤價');
}

async function fetchPublicMarketPrice(symbol, market, targetDate) {
  if (market === 'TW') {
    try {
      return await fetchTwseMarketPrice(symbol, targetDate);
    } catch (twseError) {
      try {
        return await fetchYahooMarketPrice(symbol, market, targetDate);
      } catch (yahooError) {
        throw new Error(
          `${twseError.message}；${yahooError.message}`
        );
      }
    }
  }
  return fetchYahooMarketPrice(symbol, market, targetDate);
}

export default function HoldingsStep({
  holdings,
  usdToTwd,
  priceHistory,
  growthConfig,
  isSyncingPrices,
  syncMessage,
  diskSyncStatus,
  onAddHolding,
  onUpdateHolding,
  onDeleteHolding,
  onLoadSample,
  onClearAll,
  onSyncPrices,
  onSetManualPrice,
  onUpdateHoldingGrowth,
  onUpdateGrowthConfig,
  onNextStep,
}) {
  const [activeSubTab, setActiveSubTab] = useState('holdings');
  const [form, setForm] = useState(createEmptyForm);
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [marketFilter, setMarketFilter] = useState('ALL');
  const [marketPriceStatus, setMarketPriceStatus] = useState('');

  const enrichedHoldings = useMemo(() => {
    return holdings.map((h) => ({
      ...h,
      metrics: computeHoldingMetrics(h, usdToTwd),
    }));
  }, [holdings, usdToTwd]);

  const summary = useMemo(() => {
    const totals = enrichedHoldings.reduce(
      (acc, item) => {
        acc.totalValueTwd += item.metrics.valueTwd;
        acc.totalCostTwd += item.metrics.costTwd;
        acc.totalPnlTwd += item.metrics.pnlTwd;
        if (item.market === 'TW') acc.twValueTwd += item.metrics.valueTwd;
        if (item.market === 'US') acc.usValueTwd += item.metrics.valueTwd;
        return acc;
      },
      {
        totalValueTwd: 0,
        totalCostTwd: 0,
        totalPnlTwd: 0,
        twValueTwd: 0,
        usValueTwd: 0,
      }
    );

    const totalPnlPct =
      totals.totalCostTwd > 0
        ? (totals.totalPnlTwd / totals.totalCostTwd) * 100
        : 0;

    return { ...totals, totalPnlPct };
  }, [enrichedHoldings]);

  const weightedCagr = useMemo(
    () => computeWeightedPortfolioCagr(holdings, usdToTwd),
    [holdings, usdToTwd]
  );

  const dailySeries = useMemo(
    () => computeDailyValuationSeries(holdings, priceHistory, usdToTwd),
    [holdings, priceHistory, usdToTwd]
  );

  const filteredHoldings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedHoldings.filter((item) => {
      if (marketFilter !== 'ALL' && item.market !== marketFilter) return false;
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [enrichedHoldings, searchQuery, marketFilter]);

  const allocationItems = useMemo(() => {
    if (summary.totalValueTwd <= 0) return [];
    const sorted = [...enrichedHoldings].sort(
      (a, b) => b.metrics.valueTwd - a.metrics.valueTwd
    );
    return sorted.map((item, idx) => ({
      id: item.id,
      label:
        item.name && item.name !== item.symbol
          ? `${item.symbol} ${item.name}`
          : item.symbol,
      valueTwd: item.metrics.valueTwd,
      pct: (item.metrics.valueTwd / summary.totalValueTwd) * 100,
      color: PALETTE[idx % PALETTE.length],
    }));
  }, [enrichedHoldings, summary.totalValueTwd]);

  const liveFormPreview = useMemo(() => {
    const shares = parseFloat(form.shares);
    const avgCost = parseFloat(form.avgCost);
    const parsedPrice = parseFloat(form.currentPrice);
    const currentPrice = Number.isNaN(parsedPrice) ? avgCost : parsedPrice;

    if (
      Number.isNaN(shares) ||
      shares <= 0 ||
      Number.isNaN(avgCost) ||
      avgCost < 0
    ) {
      return null;
    }

    return computeHoldingMetrics(
      {
        market: form.market,
        shares,
        avgCost,
        currentPrice: Number.isNaN(currentPrice) ? 0 : currentPrice,
      },
      usdToTwd
    );
  }, [form, usdToTwd]);

  useEffect(() => {
    const symbol = form.symbol.trim();
    if (!symbol || !form.recordedDate) {
      setForm((prev) =>
        prev.currentPrice
          ? { ...prev, currentPrice: '' }
          : prev
      );
      setMarketPriceStatus('');
      return undefined;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setMarketPriceStatus('查詢公開收盤價中');
      try {
        const result = await fetchPublicMarketPrice(
          symbol,
          form.market,
          form.recordedDate
        );
        if (cancelled) return;
        setForm((prev) => ({
          ...prev,
          currentPrice: String(result.price),
        }));
        setMarketPriceStatus(
          `${result.source}：${result.date}`
        );
      } catch (error) {
        if (!cancelled) {
          setForm((prev) => ({ ...prev, currentPrice: '' }));
          setMarketPriceStatus(
            error instanceof Error
              ? error.message
              : '無法連線查詢公開收盤價'
          );
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.symbol, form.recordedDate, form.market]);

  const handleFieldChange = (field, value) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'category' && !editingId) {
        next.expectedCagr = String(DEFAULT_CAGR_BY_CATEGORY[value] ?? 8);
      }
      return next;
    });
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleQuickFill = (ticker) => {
    setForm({
      market: ticker.market,
      symbol: ticker.symbol,
      name: ticker.name,
      category: ticker.category,
      shares: form.shares || (ticker.market === 'TW' ? '1000' : '10'),
      avgCost: String(ticker.price),
      currentPrice: String(ticker.price),
      recordedDate: form.recordedDate || getTodayDateStr(),
      expectedCagr: String(ticker.cagr ?? 8),
    });
    setErrors({});
  };

  const validate = () => {
    const nextErrors = {};
    const symbol = form.symbol.trim();
    const shares = parseFloat(form.shares);
    const avgCost = parseFloat(form.avgCost);
    if (!symbol) {
      nextErrors.symbol = '請輸入股票代號（例如 2330 或 VOO）';
    }
    if (Number.isNaN(shares) || shares <= 0) {
      nextErrors.shares = '持有股數必須大於 0';
    }
    if (Number.isNaN(avgCost) || avgCost < 0) {
      nextErrors.avgCost = '請輸入有效的平均買入成本';
    }
    if (!form.recordedDate) {
      nextErrors.recordedDate = '請選擇紀錄日期';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const cleanSymbol = form.symbol.trim().toUpperCase();
    const cleanName = form.name.trim() || cleanSymbol;
    const shares = parseFloat(form.shares);
    const avgCost = parseFloat(form.avgCost);
    const currentPrice =
      form.currentPrice.trim() !== '' ? parseFloat(form.currentPrice) : avgCost;
    const expectedCagr = parseFloat(form.expectedCagr);

    const payload = {
      market: form.market,
      symbol: cleanSymbol,
      name: cleanName,
      category: form.category,
      shares,
      avgCost,
      currentPrice,
      recordedDate: form.recordedDate || getTodayDateStr(),
      expectedCagr: Number.isNaN(expectedCagr)
        ? DEFAULT_CAGR_BY_CATEGORY[form.category] ?? 8
        : expectedCagr,
    };

    if (editingId) {
      onUpdateHolding(editingId, payload);
      setEditingId(null);
    } else {
      onAddHolding({
        ...payload,
        returnSource: '投資老師預估',
        mentorNote: '',
      });
    }

    setForm((prev) => ({
      ...createEmptyForm(),
      market: prev.market,
    }));
    setErrors({});
  };

  const handleStartEdit = (item) => {
    setActiveSubTab('holdings');
    setEditingId(item.id);
    setForm({
      market: item.market,
      symbol: item.symbol,
      name: item.name,
      category: item.category,
      shares: String(item.shares),
      avgCost: String(item.avgCost),
      currentPrice: String(item.currentPrice),
      recordedDate: item.recordedDate || getTodayDateStr(),
      expectedCagr: String(item.expectedCagr ?? 8),
    });
    setErrors({});
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setForm(createEmptyForm());
    setErrors({});
  };

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-title">第一步：輸入目前持股、營業日市值與成長預期</h2>
          <p className="page-subtitle">
            記錄持股部位與日期後，系統會自紀錄後的每個營業日起算每日市值，並可填入投資老師預估的年化報酬率。
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onLoadSample}
          >
            <Sparkles size={14} />
            載入範例持股
          </button>
          {holdings.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                handleCancelEdit();
                onClearAll();
              }}
            >
              <RotateCcw size={14} />
              清空清單
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <section className="kpi-grid" aria-label="持股統計總覽">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>持股總市值（約當台幣）</span>
          </div>
          <div className="kpi-value tabular">
            {formatTwd(summary.totalValueTwd)}
          </div>
          <div className="kpi-sub tabular">
            台股 {formatTwd(summary.twValueTwd)} ・ 美股{' '}
            {formatTwd(summary.usValueTwd)}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>總投入成本</span>
          </div>
          <div className="kpi-value tabular">
            {formatTwd(summary.totalCostTwd)}
          </div>
          <div className="kpi-sub">依目前設定匯率 1:{usdToTwd} 換算</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>未實現損益</span>
          </div>
          <div
            className={`kpi-value tabular ${
              summary.totalPnlTwd > 0
                ? 'text-gain'
                : summary.totalPnlTwd < 0
                ? 'text-loss'
                : ''
            }`}
          >
            {formatTwd(summary.totalPnlTwd, true)}
          </div>
          <div
            className={`kpi-sub tabular ${
              summary.totalPnlPct > 0
                ? 'text-gain'
                : summary.totalPnlPct < 0
                ? 'text-loss'
                : ''
            }`}
          >
            總報酬率 {formatPercent(summary.totalPnlPct, true)}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>加權預期年化（老師／自訂）</span>
          </div>
          <div className="kpi-value tabular" style={{ color: 'var(--accent-primary)' }}>
            {holdings.length > 0 ? formatPercent(weightedCagr) : '—'}
          </div>
          <div className="kpi-sub tabular">
            已登錄 {holdings.length} 檔 ・ 追蹤 {dailySeries.rows.length} 個營業日
          </div>
        </div>
      </section>

      {/* Allocation Bar */}
      {allocationItems.length > 0 && (
        <section className="card allocation-card" aria-label="資產配置佔比">
          <div className="allocation-header">
            <h3 className="card-title">
              <PieChart size={16} />
              目前持股權重分佈
            </h3>
            <span className="kpi-sub tabular">
              共 {allocationItems.length} 檔標的
            </span>
          </div>
          <div className="allocation-bar">
            {allocationItems.map((seg) => (
              <div
                key={seg.id}
                className="allocation-segment"
                style={{
                  width: `${Math.max(seg.pct, 1)}%`,
                  backgroundColor: seg.color,
                }}
                title={`${seg.label}: ${seg.pct.toFixed(1)}%`}
              />
            ))}
          </div>
          <div className="allocation-legend">
            {allocationItems.map((seg) => (
              <div key={seg.id} className="legend-item tabular">
                <span
                  className="legend-dot"
                  style={{ backgroundColor: seg.color }}
                />
                <span>{seg.label}</span>
                <strong>{seg.pct.toFixed(1)}%</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sub-Tabs inside Step 1 */}
      <div className="subtabs-bar" role="tablist" aria-label="持股功能切換">
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'holdings'}
          className={`subtab-btn ${activeSubTab === 'holdings' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('holdings')}
        >
          <Briefcase size={15} />
          <span>持股明細與輸入</span>
          <span className="subtab-count tabular">{holdings.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'daily'}
          className={`subtab-btn ${activeSubTab === 'daily' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('daily')}
        >
          <Calendar size={15} />
          <span>營業日每日市值追蹤</span>
          <span className="subtab-count tabular">{dailySeries.rows.length} 天</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'growth'}
          className={`subtab-btn ${activeSubTab === 'growth' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('growth')}
        >
          <GraduationCap size={15} />
          <span>未來成長預期（老師／AI）</span>
          <span className="subtab-count tabular">
            {holdings.length > 0 ? `${weightedCagr.toFixed(1)}%` : '設定'}
          </span>
        </button>
      </div>

      {activeSubTab === 'holdings' && (
        <div className="workspace-grid">
          {/* Left: Add / Edit Form */}
          <section className="card form-card" aria-label="新增或編輯持股表單">
            <div className="form-header">
              <h3 className="card-title">
                {editingId ? <Pencil size={16} /> : <Plus size={16} />}
                {editingId ? '編輯持股明細' : '新增持股'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={handleCancelEdit}
                >
                  <X size={14} />
                  取消
                </button>
              )}
            </div>

            {!editingId && (
              <div className="quick-chips" aria-label="快速帶入常見標的">
                {QUICK_TICKERS.map((t) => (
                  <button
                    key={`${t.market}-${t.symbol}`}
                    type="button"
                    className="chip-btn"
                    onClick={() => handleQuickFill(t)}
                    title={`帶入 ${t.symbol} ${t.name}`}
                  >
                    + {t.symbol}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate>
              <div className="segmented-control" role="group" aria-label="選擇市場">
                {Object.values(MARKETS).map((m) => (
                  <button
                    key={m.code}
                    type="button"
                    className={`seg-btn ${form.market === m.code ? 'active' : ''}`}
                    onClick={() => handleFieldChange('market', m.code)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="holding-symbol">股票代號 *</label>
                  <input
                    id="holding-symbol"
                    type="text"
                    placeholder={form.market === 'TW' ? '例如 2330' : '例如 VOO'}
                    value={form.symbol}
                    onChange={(e) => handleFieldChange('symbol', e.target.value)}
                  />
                  {errors.symbol && (
                    <div className="field-error">{errors.symbol}</div>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="holding-category">資產類別</label>
                  <select
                    id="holding-category"
                    value={form.category}
                    onChange={(e) => handleFieldChange('category', e.target.value)}
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="holding-name">標的名（選填）</label>
                <input
                  id="holding-name"
                  type="text"
                  placeholder={
                    form.market === 'TW'
                      ? '例如 台積電、元大台灣50'
                      : '例如 S&P 500 ETF'
                  }
                  value={form.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                />
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="holding-shares">持有股數 *</label>
                  <input
                    id="holding-shares"
                    type="number"
                    step="any"
                    min="0"
                    placeholder={
                      form.market === 'TW' ? '例如 1000' : '例如 12.5'
                    }
                    value={form.shares}
                    onChange={(e) => handleFieldChange('shares', e.target.value)}
                  />
                  {errors.shares && (
                    <div className="field-error">{errors.shares}</div>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="holding-date">紀錄日期 *</label>
                  <input
                    id="holding-date"
                    type="date"
                    value={form.recordedDate}
                    onChange={(e) =>
                      handleFieldChange('recordedDate', e.target.value)
                    }
                  />
                  {errors.recordedDate && (
                    <div className="field-error">{errors.recordedDate}</div>
                  )}
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="holding-cost">
                    本次買入成交成本 ({MARKETS[form.market].currency}) *
                  </label>
                  <input
                    id="holding-cost"
                    type="number"
                    step="any"
                    min="0"
                    placeholder="買入均價"
                    value={form.avgCost}
                    onChange={(e) => handleFieldChange('avgCost', e.target.value)}
                  />
                  {errors.avgCost && (
                    <div className="field-error">{errors.avgCost}</div>
                  )}
                </div>

                <div className="field">
                  <label>當日公開市場收盤價</label>
                  <div className="live-value" style={{ minHeight: '38px', display: 'flex', alignItems: 'center' }}>
                    {form.currentPrice
                      ? formatNativeCurrency(Number(form.currentPrice), form.market)
                      : '正在查詢證交所／公開資料…'}
                  </div>
                  {marketPriceStatus && (
                    <div className="kpi-sub" style={{ marginTop: '4px' }}>
                      {marketPriceStatus}
                    </div>
                  )}
                </div>
              </div>

              <div className="field">
                <label htmlFor="holding-cagr">
                  老師／預期年化報酬率 (%)
                </label>
                <input
                  id="holding-cagr"
                  type="number"
                  step="0.5"
                  min="-50"
                  max="100"
                  placeholder="例如 8 或 12"
                  value={form.expectedCagr}
                  onChange={(e) =>
                    handleFieldChange('expectedCagr', e.target.value)
                  }
                />
              </div>

              {/* Live Calculation Preview */}
              <div className="live-preview-box tabular">
                <div className="preview-row">
                  <span>預估現值</span>
                  <strong>
                    {liveFormPreview
                      ? formatNativeCurrency(
                          liveFormPreview.valueNative,
                          form.market
                        )
                      : '—'}
                  </strong>
                </div>
                {form.market === 'US' && (
                  <div className="preview-row">
                    <span>約當台幣</span>
                    <strong>
                      {liveFormPreview
                        ? formatTwd(liveFormPreview.valueTwd)
                        : '—'}
                    </strong>
                  </div>
                )}
                <div className="preview-row">
                  <span>預估未實現損益</span>
                  <strong
                    className={
                      liveFormPreview
                        ? liveFormPreview.pnlNative > 0
                          ? 'text-gain'
                          : liveFormPreview.pnlNative < 0
                          ? 'text-loss'
                          : ''
                        : ''
                    }
                  >
                    {liveFormPreview
                      ? `${formatNativeCurrency(
                          liveFormPreview.pnlNative,
                          form.market,
                          true
                        )} (${formatPercent(liveFormPreview.pnlPct, true)})`
                      : '—'}
                  </strong>
                </div>
              </div>

              <div className="form-actions">
                <button type="submit" className="btn btn-primary">
                  {editingId ? <Check size={15} /> : <Plus size={15} />}
                  {editingId ? '儲存變更' : '加入持股'}
                </button>
                {editingId && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleCancelEdit}
                  >
                    取消
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* Right: Holdings List / Table */}
          <section className="card table-card" aria-label="目前持股清單">
            <div className="table-toolbar">
              <h3 className="card-title">
                <Briefcase size={16} />
                持股明細清單（{filteredHoldings.length}）
              </h3>

              <div className="toolbar-controls">
                <div className="search-box">
                  <Search size={14} />
                  <input
                    type="text"
                    placeholder="搜尋代號或名稱..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="搜尋持股"
                  />
                </div>

                <select
                  className="filter-select"
                  value={marketFilter}
                  onChange={(e) => setMarketFilter(e.target.value)}
                  aria-label="篩選市場"
                >
                  <option value="ALL">全部市場</option>
                  <option value="TW">僅台股</option>
                  <option value="US">僅美股</option>
                </select>
              </div>
            </div>

            {holdings.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">
                  <Briefcase size={24} />
                </div>
                <h3>尚未輸入任何持股</h3>
                <p>
                  請從左側表單輸入您的第一筆台股或美股部位，也可以先載入範例資料體驗營業日市值追蹤與老師年化設定。
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onLoadSample}
                >
                  <Sparkles size={14} />
                  載入範例持股試試看
                </button>
              </div>
            ) : filteredHoldings.length === 0 ? (
              <div className="empty-state">
                <h3>找不到符合條件的持股</h3>
                <p>請嘗試調整搜尋關鍵字或市場篩選條件。</p>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="holdings-table">
                  <thead>
                    <tr>
                      <th>標的</th>
                      <th>紀錄日期</th>
                      <th className="num">股數</th>
                      <th className="num">成本 / 現價</th>
                      <th className="num">現值</th>
                      <th className="num">未實現損益</th>
                      <th className="num">預期年化</th>
                      <th className="num">佔比</th>
                      <th className="num">操作</th>
                    </tr>
                  </thead>
                  <tbody className="tabular">
                    {filteredHoldings.map((item) => {
                      const { metrics } = item;
                      const weightPct =
                        summary.totalValueTwd > 0
                          ? (metrics.valueTwd / summary.totalValueTwd) * 100
                          : 0;
                      const isPositive = metrics.pnlNative > 0;
                      const isNegative = metrics.pnlNative < 0;

                      return (
                        <tr
                          key={item.id}
                          className={editingId === item.id ? 'editing-row' : ''}
                        >
                          <td>
                            <div className="ticker-cell">
                              <div className="ticker-top">
                                <span
                                  className={`market-tag ${
                                    item.market === 'TW'
                                      ? 'market-tw'
                                      : 'market-us'
                                  }`}
                                >
                                  {MARKETS[item.market].tag}
                                </span>
                                <span className="ticker-symbol">
                                  {item.symbol}
                                </span>
                                <span className="cat-pill">{item.category}</span>
                              </div>
                              {item.name && item.name !== item.symbol && (
                                <span className="ticker-name">{item.name}</span>
                              )}
                            </div>
                          </td>
                          <td>{item.recordedDate || '—'}</td>
                          <td className="num">{formatShares(item.shares)}</td>
                          <td className="num">
                            <div className="ticker-name">
                              成本 {formatNativeCurrency(item.avgCost, item.market)}
                            </div>
                            <div>
                              現價{' '}
                              {formatNativeCurrency(
                                item.currentPrice,
                                item.market
                              )}
                            </div>
                          </td>
                          <td className="num">
                            <div>
                              <strong>
                                {formatNativeCurrency(
                                  metrics.valueNative,
                                  item.market
                                )}
                              </strong>
                            </div>
                            {item.market === 'US' && (
                              <div className="ticker-name">
                                ≈ {formatTwd(metrics.valueTwd)}
                              </div>
                            )}
                          </td>
                          <td className="num">
                            <div className="pnl-badge">
                              <span
                                className={
                                  isPositive
                                    ? 'text-gain'
                                    : isNegative
                                    ? 'text-loss'
                                    : ''
                                }
                              >
                                {formatNativeCurrency(
                                  metrics.pnlNative,
                                  item.market,
                                  true
                                )}
                              </span>
                              <span
                                className={`pnl-pct ${
                                  isPositive
                                    ? 'gain'
                                    : isNegative
                                    ? 'loss'
                                    : ''
                                }`}
                              >
                                {formatPercent(metrics.pnlPct, true)}
                              </span>
                            </div>
                          </td>
                          <td className="num">
                            <button
                              type="button"
                              className="cagr-pill-btn"
                              onClick={() => setActiveSubTab('growth')}
                              title="點擊前往調整老師預期年化報酬率"
                            >
                              {Number(item.expectedCagr ?? 8).toFixed(1)}%
                            </button>
                          </td>
                          <td className="num">{weightPct.toFixed(1)}%</td>
                          <td className="num">
                            <div className="row-actions">
                              <button
                                type="button"
                                className="btn btn-ghost"
                                onClick={() => handleStartEdit(item)}
                                title="編輯持股"
                                aria-label={`編輯 ${item.symbol}`}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger-ghost"
                                onClick={() => {
                                  if (editingId === item.id) handleCancelEdit();
                                  onDeleteHolding(item.id);
                                }}
                                title="刪除持股"
                                aria-label={`刪除 ${item.symbol}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {activeSubTab === 'daily' && (
        <DailyValuationPanel
          holdings={holdings}
          dailySeries={dailySeries}
          isSyncingPrices={isSyncingPrices}
          syncMessage={syncMessage}
          onSyncPrices={onSyncPrices}
          onSetManualPrice={onSetManualPrice}
        />
      )}

      {activeSubTab === 'growth' && (
        <GrowthAssumptionsPanel
          holdings={holdings}
          usdToTwd={usdToTwd}
          growthConfig={growthConfig}
          onUpdateHoldingGrowth={onUpdateHoldingGrowth}
          onUpdateGrowthConfig={onUpdateGrowthConfig}
          diskSyncStatus={diskSyncStatus}
        />
      )}

      {/* Bottom Step Progression */}
      <div className="card step-footer-bar">
        <div
          className="tabular"
          style={{ fontSize: '14px', color: 'var(--text-secondary)' }}
        >
          已登錄 <strong>{holdings.length}</strong> 檔持股，總市值{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {formatTwd(summary.totalValueTwd)}
          </strong>
          {holdings.length > 0 && (
            <span>
              {' '}
              ・ 加權預期年化{' '}
              <strong style={{ color: 'var(--accent-primary)' }}>
                {weightedCagr.toFixed(2)}%
              </strong>
            </span>
          )}
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={onNextStep}
        >
          預覽下一步：收入與支出設定
          <ArrowRight size={15} />
        </button>
      </div>
    </div>
  );
}
