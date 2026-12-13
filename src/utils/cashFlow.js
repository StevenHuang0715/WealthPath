import { computeHoldingMetrics } from './holdings';

export const CASHFLOW_STORAGE_KEY = 'wealthpath.cashFlowItems.v1';
export const CASH_PROFILE_STORAGE_KEY = 'wealthpath.cashProfile.v1';

export const INCOME_CATEGORIES = [
  '薪資收入',
  '獎金／分紅',
  '被動／股利',
  '兼職／其他',
];

export const DCA_EXPENSE_CATEGORY = '定期定額投資';

export const EXPENSE_CATEGORIES = [
  '居住／房貸',
  '飲食生活',
  '交通通訊',
  '貸款／分期',
  '保險醫療',
  '家庭／孝親',
  '娛樂旅遊',
  DCA_EXPENSE_CATEGORY,
  '其他支出',
];

export const FREQUENCIES = {
  monthly: { code: 'monthly', label: '每月', short: '月' },
  annual: { code: 'annual', label: '每年', short: '年' },
};

export const QUICK_CASHFLOW_TEMPLATES = [
  { type: 'income', title: '每月薪資', category: '薪資收入', frequency: 'monthly', amount: 65000, endMonth: '' },
  { type: 'income', title: '年終獎金', category: '獎金／分紅', frequency: 'annual', amount: 130000, endMonth: '' },
  { type: 'expense', title: '定期定額買股', category: DCA_EXPENSE_CATEGORY, frequency: 'monthly', amount: 15000, endMonth: '' },
  { type: 'expense', title: '機車貸款', category: '貸款／分期', frequency: 'monthly', amount: 3500, endMonth: addMonthsToYm(getCurrentYearMonth(), 24) },
  { type: 'expense', title: '房租／房貸', category: '居住／房貸', frequency: 'monthly', amount: 18000, endMonth: '' },
  { type: 'expense', title: '餐飲與日常開銷', category: '飲食生活', frequency: 'monthly', amount: 15000, endMonth: '' },
];

export const SAMPLE_CASHFLOW_ITEMS = [
  {
    id: 'cf-sample-1',
    type: 'income',
    title: '本業月薪（稅後）',
    category: '薪資收入',
    frequency: 'monthly',
    amount: 72000,
    endMonth: '',
    note: '固定每月入帳',
  },
  {
    id: 'cf-sample-2',
    type: 'income',
    title: '年終與績效獎金',
    category: '獎金／分紅',
    frequency: 'annual',
    amount: 180000,
    endMonth: '',
    note: '約 2.5 個月薪資',
  },
  {
    id: 'cf-sample-3',
    type: 'expense',
    title: '每月定期定額存股',
    category: DCA_EXPENSE_CATEGORY,
    frequency: 'monthly',
    amount: 15000,
    endMonth: '',
    note: '依目前持股比例自動分配買入',
  },
  {
    id: 'cf-sample-4',
    type: 'expense',
    title: '機車貸款（24期）',
    category: '貸款／分期',
    frequency: 'monthly',
    amount: 3500,
    endMonth: addMonthsToYm(getCurrentYearMonth(), 24),
    note: '期滿後停止支出',
  },
  {
    id: 'cf-sample-5',
    type: 'expense',
    title: '房租與水電管理費',
    category: '居住／房貸',
    frequency: 'monthly',
    amount: 20000,
    endMonth: '',
    note: '',
  },
  {
    id: 'cf-sample-6',
    type: 'expense',
    title: '伙食與日常消費',
    category: '飲食生活',
    frequency: 'monthly',
    amount: 16000,
    endMonth: '',
    note: '',
  },
];

export const DEFAULT_CASH_PROFILE = {
  cashBalanceTwd: 300000,
  debtBalanceTwd: 0,
  investRatioPct: 80,
};

export function getCurrentYearMonth(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function addMonthsToYm(ym, monthsToAdd) {
  const [y, m] = String(ym).split('-').map(Number);
  if (!y || !m) return '';
  const dt = new Date(y, m - 1 + monthsToAdd, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function diffMonthsBetweenYm(fromYm, toYm) {
  const [y1, m1] = String(fromYm).split('-').map(Number);
  const [y2, m2] = String(toYm).split('-').map(Number);
  if (!y1 || !m1 || !y2 || !m2) return 0;
  return (y2 - y1) * 12 + (m2 - m1);
}

export function isDcaInvestmentItem(item) {
  if (!item || item.type !== 'expense') return false;
  const cat = String(item.category || '').trim();
  const title = String(item.title || '').trim();
  return (
    cat === DCA_EXPENSE_CATEGORY ||
    cat === '投資' ||
    cat.includes('投資') ||
    title === '投資'
  );
}

export function isItemActiveInMonth(item, targetYm) {
  if (!item?.endMonth) return true;
  return String(item.endMonth) >= String(targetYm);
}

export function toAnnualAmount(item) {
  const amt = Number(item.amount) || 0;
  return item.frequency === 'annual' ? amt : amt * 12;
}

export function toMonthlyEquivalent(item) {
  return toAnnualAmount(item) / 12;
}

/**
 * 計算依目前持股權重分配的定期定額投資明細
 */
export function computeDcaAllocationBreakdown(holdings, usdToTwd, monthlyDcaTwd, annualDcaTwd) {
  if (!Array.isArray(holdings) || holdings.length === 0) return [];
  const enriched = holdings.map((h) => ({
    ...h,
    valueTwd: computeHoldingMetrics(h, usdToTwd).valueTwd,
  }));
  const totalValueTwd = enriched.reduce((sum, h) => sum + h.valueTwd, 0);
  if (totalValueTwd <= 0) return [];

  return enriched
    .map((h) => {
      const weight = h.valueTwd / totalValueTwd;
      return {
        id: h.id,
        symbol: h.symbol,
        name: h.name,
        market: h.market,
        weightPct: weight * 100,
        monthlyDcaTwd: monthlyDcaTwd * weight,
        annualDcaTwd: annualDcaTwd * weight,
      };
    })
    .sort((a, b) => b.weightPct - a.weightPct);
}

export function computeCashFlowSummary(
  items,
  cashProfile,
  currentYm = getCurrentYearMonth()
) {
  let annualIncome = 0;
  let annualLivingExpense = 0;
  let annualDcaInvestment = 0;
  let annualExpiringExpense = 0;
  const expenseByCategory = {};
  const incomeByCategory = {};

  (items || []).forEach((item) => {
    if (!isItemActiveInMonth(item, currentYm)) {
      return;
    }

    const annual = toAnnualAmount(item);
    if (item.type === 'income') {
      annualIncome += annual;
      incomeByCategory[item.category] =
        (incomeByCategory[item.category] || 0) + annual;
    } else if (isDcaInvestmentItem(item)) {
      annualDcaInvestment += annual;
      expenseByCategory[item.category] =
        (expenseByCategory[item.category] || 0) + annual;
    } else {
      annualLivingExpense += annual;
      if (item.endMonth) {
        annualExpiringExpense += annual;
      }
      expenseByCategory[item.category] =
        (expenseByCategory[item.category] || 0) + annual;
    }
  });

  const annualExpense = annualLivingExpense + annualDcaInvestment;
  const annualRemainingCashSurplus = annualIncome - annualExpense;

  const monthlyIncome = annualIncome / 12;
  const monthlyLivingExpense = annualLivingExpense / 12;
  const monthlyDcaInvestment = annualDcaInvestment / 12;
  const monthlyExpense = annualExpense / 12;
  const monthlyNetSavings = annualRemainingCashSurplus / 12;

  // 實質儲蓄率：未消費金額（含定期定額投資 + 結餘現金）佔總收入比例
  const annualTotalWealthAdded = annualIncome - annualLivingExpense;
  const savingsRatePct =
    annualIncome > 0 ? (annualTotalWealthAdded / annualIncome) * 100 : 0;

  const investRatio = Math.min(
    100,
    Math.max(0, Number(cashProfile?.investRatioPct ?? 80))
  );
  const annualInvestableFromSurplus =
    annualRemainingCashSurplus > 0
      ? annualRemainingCashSurplus * (investRatio / 100)
      : 0;

  // 每年總投入股市金額 = 定期定額投資 + 結餘再投入股市部分
  const annualInvestable = annualDcaInvestment + annualInvestableFromSurplus;
  const monthlyInvestable = annualInvestable / 12;
  const annualCashRetained =
    annualRemainingCashSurplus - annualInvestableFromSurplus;

  return {
    annualIncome,
    annualLivingExpense,
    annualDcaInvestment,
    annualExpense,
    annualExpiringExpense,
    annualNetSavings: annualRemainingCashSurplus,
    annualRemainingCashSurplus,
    monthlyIncome,
    monthlyLivingExpense,
    monthlyDcaInvestment,
    monthlyExpense,
    monthlyNetSavings,
    savingsRatePct,
    annualInvestableFromSurplus,
    annualInvestable,
    monthlyInvestable,
    annualCashRetained,
    expenseByCategory,
    incomeByCategory,
  };
}

/**
 * 計算特定模擬年份 (calendarYear) 中各類收支的真實有效年額（考慮 endMonth 到期日）
 */
export function computeCashFlowForCalendarYear(
  items,
  cashProfile,
  calendarYear,
  currentYm = getCurrentYearMonth()
) {
  let incomeOngoing = 0;
  let incomeExpiring = 0;
  let livingOngoing = 0;
  let livingExpiring = 0;
  let dcaOngoing = 0;
  let dcaExpiring = 0;

  (items || []).forEach((item) => {
    const amt = Number(item.amount) || 0;
    if (amt <= 0) return;

    let activeAnnual = 0;
    const hasEnd = Boolean(item.endMonth);

    if (!hasEnd) {
      activeAnnual = item.frequency === 'annual' ? amt : amt * 12;
    } else if (item.frequency === 'annual') {
      const endYear = Number(String(item.endMonth).slice(0, 4)) || 0;
      const curYear = Number(String(currentYm).slice(0, 4)) || calendarYear;
      if (calendarYear >= curYear && calendarYear <= endYear) {
        activeAnnual = amt;
      }
    } else {
      // Monthly item: count how many months in calendarYear are >= currentYm and <= endMonth
      let activeMonths = 0;
      for (let m = 1; m <= 12; m += 1) {
        const ym = `${calendarYear}-${String(m).padStart(2, '0')}`;
        if (ym >= currentYm && ym <= item.endMonth) {
          activeMonths += 1;
        }
      }
      activeAnnual = amt * activeMonths;
    }

    if (activeAnnual <= 0) return;

    if (item.type === 'income') {
      if (hasEnd) incomeExpiring += activeAnnual;
      else incomeOngoing += activeAnnual;
    } else if (isDcaInvestmentItem(item)) {
      if (hasEnd) dcaExpiring += activeAnnual;
      else dcaOngoing += activeAnnual;
    } else {
      if (hasEnd) livingExpiring += activeAnnual;
      else livingOngoing += activeAnnual;
    }
  });

  const investRatio = Math.min(
    100,
    Math.max(0, Number(cashProfile?.investRatioPct ?? 80))
  );

  return {
    incomeOngoing,
    incomeExpiring,
    livingOngoing,
    livingExpiring,
    dcaOngoing,
    dcaExpiring,
    investRatio,
  };
}
