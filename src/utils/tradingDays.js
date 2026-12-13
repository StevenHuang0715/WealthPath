export function toLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayDateStr() {
  return toLocalDateStr(new Date());
}

export function parseDateStr(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateStr, days) {
  const dt = parseDateStr(dateStr);
  dt.setDate(dt.getDate() + days);
  return toLocalDateStr(dt);
}

export function isBusinessDay(dateStr) {
  const day = parseDateStr(dateStr).getDay();
  return day !== 0 && day !== 6;
}

export function formatDateWithWeekday(dateStr) {
  if (!dateStr) return '—';
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  const dt = parseDateStr(dateStr);
  return `${dateStr} (週${weekdays[dt.getDay()]})`;
}

/**
 * 取得紀錄日之後的第一個營業日（週一～週五）
 */
export function getNextBusinessDayAfter(recordedDate) {
  let cursor = addDays(recordedDate, 1);
  let guard = 0;
  while (!isBusinessDay(cursor) && guard < 14) {
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return cursor;
}

/**
 * 列出所有「紀錄日之後」至 endDateStr 之間的所有營業日（不含週末）
 */
export function getBusinessDaysBetween(earliestRecordedDate, endDateStr = getTodayDateStr()) {
  if (!earliestRecordedDate || earliestRecordedDate >= endDateStr) {
    return [];
  }
  const days = [];
  let cursor = addDays(earliestRecordedDate, 1);
  let guard = 0;
  while (cursor <= endDateStr && guard < 1000) {
    if (isBusinessDay(cursor)) {
      days.push(cursor);
    }
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return days;
}

/**
 * 尋找指定日期或之前最近一筆已知歷史收盤價
 */
function resolvePriceForDate(holding, dateStr, priceHistory) {
  const key = `${holding.market}:${holding.symbol}`;
  const tickerHistory = priceHistory?.[key];

  if (tickerHistory && typeof tickerHistory[dateStr] === 'number') {
    return { price: tickerHistory[dateStr], source: 'market' };
  }

  if (tickerHistory) {
    const pastDates = Object.keys(tickerHistory)
      .filter((d) => d <= dateStr)
      .sort();
    if (pastDates.length > 0) {
      const latestPast = pastDates[pastDates.length - 1];
      return { price: tickerHistory[latestPast], source: 'carried' };
    }
  }

  const fallback = Number(holding.currentPrice) || Number(holding.avgCost) || 0;
  return { price: fallback, source: 'fallback' };
}

/**
 * 計算每一檔持股自紀錄日之後每個營業日的每日市值序列
 */
export function computeDailyValuationSeries(
  holdings,
  priceHistory,
  usdToTwd,
  endDateStr = getTodayDateStr()
) {
  if (!Array.isArray(holdings) || holdings.length === 0) {
    return { earliestDate: null, nextStartDay: null, rows: [] };
  }

  const validDates = holdings
    .map((h) => h.recordedDate)
    .filter(Boolean)
    .sort();

  if (validDates.length === 0) {
    return { earliestDate: null, nextStartDay: null, rows: [] };
  }

  const earliestDate = validDates[0];
  const nextStartDay = getNextBusinessDayAfter(earliestDate);
  const businessDays = getBusinessDaysBetween(earliestDate, endDateStr);

  const rawRows = businessDays.map((dateStr) => {
    const activeHoldings = holdings.filter(
      (h) => h.recordedDate && h.recordedDate < dateStr
    );

    let totalValueTwd = 0;
    let totalCostTwd = 0;
    let marketMatchedCount = 0;

    const breakdown = activeHoldings.map((h) => {
      const fx = h.market === 'US' ? usdToTwd : 1;
      const shares = Number(h.shares) || 0;
      const avgCost = Number(h.avgCost) || 0;
      const { price, source } = resolvePriceForDate(h, dateStr, priceHistory);
      if (source === 'market') marketMatchedCount += 1;

      const valueTwd = shares * price * fx;
      const costTwd = shares * avgCost * fx;

      totalValueTwd += valueTwd;
      totalCostTwd += costTwd;

      return {
        id: h.id,
        symbol: h.symbol,
        market: h.market,
        price,
        source,
        valueTwd,
      };
    });

    const pnlTwd = totalValueTwd - totalCostTwd;
    const pnlPct = totalCostTwd > 0 ? (pnlTwd / totalCostTwd) * 100 : 0;

    return {
      date: dateStr,
      activeCount: activeHoldings.length,
      totalValueTwd,
      totalCostTwd,
      pnlTwd,
      pnlPct,
      marketMatchedCount,
      breakdown,
    };
  });

  const rows = rawRows.map((row, idx) => {
    if (idx === 0) {
      return { ...row, dailyChangeTwd: 0, dailyChangePct: 0 };
    }
    const prev = rawRows[idx - 1];
    const dailyChangeTwd = row.totalValueTwd - prev.totalValueTwd;
    const dailyChangePct =
      prev.totalValueTwd > 0 ? (dailyChangeTwd / prev.totalValueTwd) * 100 : 0;
    return { ...row, dailyChangeTwd, dailyChangePct };
  });

  return { earliestDate, nextStartDay, rows };
}
