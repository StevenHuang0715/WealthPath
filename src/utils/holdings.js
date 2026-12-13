import { addDays, getTodayDateStr } from './tradingDays';

export const MARKETS = {
  TW: { code: 'TW', label: '台股 (TWD)', currency: 'TWD', tag: '台股' },
  US: { code: 'US', label: '美股 (USD)', currency: 'USD', tag: '美股' },
};

export const CATEGORIES = ['ETF', '個股', '債券', '其他'];

export const RETURN_SOURCES = ['投資老師預估', '歷史年化估算', '自訂保守假設'];

export const DEFAULT_CAGR_BY_CATEGORY = {
  ETF: 8,
  個股: 10,
  債券: 4,
  其他: 5,
};

export const QUICK_TICKERS = [
  { symbol: '0050', name: '元大台灣50', market: 'TW', category: 'ETF', price: 192, cagr: 8 },
  { symbol: '2330', name: '台積電', market: 'TW', category: '個股', price: 1050, cagr: 12 },
  { symbol: '0056', name: '元大高股息', market: 'TW', category: 'ETF', price: 37.5, cagr: 6.5 },
  { symbol: 'VOO', name: 'Vanguard S&P 500 ETF', market: 'US', category: 'ETF', price: 545, cagr: 9.5 },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', market: 'US', category: 'ETF', price: 515, cagr: 11 },
  { symbol: 'NVDA', name: 'NVIDIA Corp.', market: 'US', category: '個股', price: 138, cagr: 14 },
];

export function createSampleHoldings() {
  const sampleRecordedDate = addDays(getTodayDateStr(), -16);
  return [
    {
      id: 'sample-1',
      market: 'TW',
      symbol: '0050',
      name: '元大台灣50',
      category: 'ETF',
      shares: 2000,
      avgCost: 158,
      currentPrice: 192,
      recordedDate: sampleRecordedDate,
      expectedCagr: 8,
      returnSource: '投資老師預估',
      mentorNote: '老師預估追蹤大盤長期年化約 8%',
    },
    {
      id: 'sample-2',
      market: 'TW',
      symbol: '2330',
      name: '台積電',
      category: '個股',
      shares: 500,
      avgCost: 820,
      currentPrice: 1050,
      recordedDate: sampleRecordedDate,
      expectedCagr: 12,
      returnSource: '投資老師預估',
      mentorNote: '老師看好先進製程護城河，年化目標 12%',
    },
    {
      id: 'sample-3',
      market: 'US',
      symbol: 'VOO',
      name: 'Vanguard S&P 500 ETF',
      category: 'ETF',
      shares: 18,
      avgCost: 470,
      currentPrice: 545,
      recordedDate: sampleRecordedDate,
      expectedCagr: 9.5,
      returnSource: '投資老師預估',
      mentorNote: '老師建議美股核心配置，預估年化 9.5%',
    },
  ];
}

export const PALETTE = [
  '#1d4ed8',
  '#0f766e',
  '#7c3aed',
  '#d97706',
  '#0284c7',
  '#be185d',
  '#4f46e5',
  '#059669',
];

export const STORAGE_KEY = 'wealthpath.holdings.v1';
export const FX_STORAGE_KEY = 'wealthpath.fx.usdTwd.v1';
export const PRICE_HISTORY_STORAGE_KEY = 'wealthpath.priceHistory.v1';
export const GROWTH_CONFIG_STORAGE_KEY = 'wealthpath.growthConfig.v1';

export function computeHoldingMetrics(holding, usdToTwd) {
  const shares = Number(holding.shares) || 0;
  const avgCost = Number(holding.avgCost) || 0;
  const currentPrice = Number(holding.currentPrice) || 0;
  const fx = holding.market === 'US' ? usdToTwd : 1;

  const costNative = shares * avgCost;
  const valueNative = shares * currentPrice;
  const pnlNative = valueNative - costNative;
  const pnlPct = costNative > 0 ? (pnlNative / costNative) * 100 : 0;

  const costTwd = costNative * fx;
  const valueTwd = valueNative * fx;
  const pnlTwd = pnlNative * fx;

  return {
    costNative,
    valueNative,
    pnlNative,
    pnlPct,
    costTwd,
    valueTwd,
    pnlTwd,
  };
}

export function computeWeightedPortfolioCagr(holdings, usdToTwd) {
  let totalValueTwd = 0;
  let weightedSum = 0;

  holdings.forEach((h) => {
    const val = computeHoldingMetrics(h, usdToTwd).valueTwd;
    const cagr = Number(h.expectedCagr);
    const safeCagr = Number.isNaN(cagr) ? 0 : cagr;
    totalValueTwd += val;
    weightedSum += val * safeCagr;
  });

  if (totalValueTwd <= 0) return 0;
  return weightedSum / totalValueTwd;
}

export function formatTwd(amount, showSign = false) {
  const num = Number(amount) || 0;
  const prefix = showSign && num > 0 ? '+' : num < 0 ? '-' : '';
  const formatted = Math.round(Math.abs(num)).toLocaleString('zh-TW');
  return `${prefix}NT$ ${formatted}`;
}

export function formatNativeCurrency(amount, market, showSign = false) {
  const num = Number(amount) || 0;
  const prefix = showSign && num > 0 ? '+' : num < 0 ? '-' : '';
  const abs = Math.abs(num);
  if (market === 'US') {
    return `${prefix}$${abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${prefix}NT$ ${abs.toLocaleString('zh-TW', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}`;
}

export function formatShares(shares) {
  const num = Number(shares) || 0;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

export function formatPercent(pct, showSign = false) {
  const num = Number(pct) || 0;
  const prefix = showSign && num > 0 ? '+' : '';
  return `${prefix}${num.toFixed(2)}%`;
}
