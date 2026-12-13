import React, { useMemo, useState } from 'react';
import {
  Calendar,
  RefreshCw,
  TrendingUp,
  Info,
  Edit3,
  Check,
  X,
} from 'lucide-react';
import {
  formatDateWithWeekday,
  getNextBusinessDayAfter,
  getTodayDateStr,
} from '../utils/tradingDays';
import { formatNativeCurrency, formatPercent, formatTwd } from '../utils/holdings';

function MiniAreaChart({ rows }) {
  if (!rows || rows.length < 2) return null;

  const width = 720;
  const height = 160;
  const padX = 16;
  const padY = 18;

  const values = rows.map((r) => r.totalValueTwd);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = maxVal - minVal || 1;

  const points = rows.map((r, i) => {
    const x = padX + (i / (rows.length - 1)) * (width - padX * 2);
    const y =
      height - padY - ((r.totalValueTwd - minVal) / span) * (height - padY * 2);
    return { x, y, row: r };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(
    1
  )} ${(height - padY).toFixed(1)} L ${points[0].x.toFixed(1)} ${(
    height - padY
  ).toFixed(1)} Z`;

  const last = rows[rows.length - 1];
  const first = rows[0];
  const isUp = last.totalValueTwd >= first.totalValueTwd;
  const strokeColor = isUp ? '#059669' : '#e11d48';
  const fillColor = isUp ? 'rgba(5, 150, 105, 0.12)' : 'rgba(225, 29, 72, 0.12)';

  return (
    <div className="mini-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mini-chart-svg"
        role="img"
        aria-label="營業日每日市值趨勢圖"
      >
        <path d={areaPath} fill={fillColor} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {points.map((p) => (
          <circle
            key={p.row.date}
            cx={p.x}
            cy={p.y}
            r="3.2"
            fill="#ffffff"
            stroke={strokeColor}
            strokeWidth="2"
          >
            <title>
              {`${p.row.date}: ${formatTwd(p.row.totalValueTwd)}`}
            </title>
          </circle>
        ))}
      </svg>
      <div className="chart-axis-labels tabular">
        <span>{rows[0].date}</span>
        <span>
          區間低點 {formatTwd(minVal)} ・ 區間高點 {formatTwd(maxVal)}
        </span>
        <span>{rows[rows.length - 1].date}</span>
      </div>
    </div>
  );
}

export default function DailyValuationPanel({
  holdings,
  dailySeries,
  isSyncingPrices,
  syncMessage,
  onSyncPrices,
  onSetManualPrice,
}) {
  const [editingCell, setEditingCell] = useState(null);
  const [editPriceVal, setEditPriceVal] = useState('');

  const today = getTodayDateStr();
  const { earliestDate, nextStartDay, rows } = dailySeries;

  const latestRow = rows.length > 0 ? rows[rows.length - 1] : null;

  const reversedRows = useMemo(() => [...rows].reverse(), [rows]);

  if (holdings.length === 0) {
    return (
      <div className="card empty-state">
        <div className="empty-icon">
          <Calendar size={24} />
        </div>
        <h3>請先在「持股明細」新增至少一筆持股</h3>
        <p>記錄持股與紀錄日期後，系統會從紀錄日之後的每個營業日自動計算每日市值。</p>
      </div>
    );
  }

  return (
    <div className="stack-gap">
      {/* Rule & Sync Header */}
      <section className="card panel-pad">
        <div className="allocation-header" style={{ marginBottom: '10px' }}>
          <div>
            <h3 className="card-title">
              <Calendar size={16} />
              營業日每日市值追蹤（自紀錄日後起算）
            </h3>
            <p className="panel-desc">
              系統依每筆持股的「紀錄日期」，從隔一個營業日（週一～週五，自動跳過週末）開始計算每日收盤市值。
            </p>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={onSyncPrices}
            disabled={isSyncingPrices}
          >
            <RefreshCw size={14} className={isSyncingPrices ? 'spin-icon' : ''} />
            {isSyncingPrices ? '同步收盤價中...' : '同步營業日真實收盤價'}
          </button>
        </div>

        <div className="info-banner">
          <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div className="tabular">
            最早持股紀錄日：<strong>{formatDateWithWeekday(earliestDate)}</strong>
            {' ・ '}
            起算首個營業日：<strong>{formatDateWithWeekday(nextStartDay)}</strong>
            {' ・ '}
            目前統計至：<strong>{formatDateWithWeekday(today)}</strong>
            {syncMessage && (
              <div style={{ marginTop: '4px', color: 'var(--accent-primary)' }}>
                {syncMessage}
              </div>
            )}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="empty-state" style={{ padding: '28px 16px' }}>
            <h3>尚無已到達的紀錄後營業日</h3>
            <p>
              您目前的持股紀錄日為 <strong>{formatDateWithWeekday(earliestDate)}</strong>，
              將於下一個營業日 <strong>{formatDateWithWeekday(nextStartDay)}</strong> 開始產生第一筆每日市值紀錄。
              <br />
              （若您實際買入或想回溯過去幾天的每日市值，可編輯該筆持股的「紀錄日期」為更早的日期。）
            </p>
          </div>
        ) : (
          <>
            <div className="daily-kpi-strip tabular">
              <div>
                <span className="kpi-sub">最近營業日（{latestRow.date}）市值</span>
                <div className="kpi-value" style={{ fontSize: '20px' }}>
                  {formatTwd(latestRow.totalValueTwd)}
                </div>
              </div>
              <div>
                <span className="kpi-sub">單日漲跌</span>
                <div
                  className={`kpi-value ${
                    latestRow.dailyChangeTwd > 0
                      ? 'text-gain'
                      : latestRow.dailyChangeTwd < 0
                      ? 'text-loss'
                      : ''
                  }`}
                  style={{ fontSize: '20px' }}
                >
                  {formatTwd(latestRow.dailyChangeTwd, true)} (
                  {formatPercent(latestRow.dailyChangePct, true)})
                </div>
              </div>
              <div>
                <span className="kpi-sub">已追蹤營業日數</span>
                <div className="kpi-value" style={{ fontSize: '20px' }}>
                  {rows.length} 天
                </div>
              </div>
            </div>

            <MiniAreaChart rows={rows} />
          </>
        )}
      </section>

      {/* Daily Valuation Table */}
      {rows.length > 0 && (
        <section className="card table-card">
          <div className="table-toolbar">
            <h3 className="card-title">
              <TrendingUp size={16} />
              每日營業日市值明細（共 {rows.length} 個營業日）
            </h3>
            <span className="kpi-sub">
              點擊任一標的收盤價旁的鉛筆圖示可手動微調當日價格
            </span>
          </div>

          <div className="table-scroll">
            <table className="holdings-table">
              <thead>
                <tr>
                  <th>營業日</th>
                  <th className="num">計入檔數</th>
                  <th>當日各標的收盤價（點擊可調整）</th>
                  <th className="num">當日總市值</th>
                  <th className="num">日漲跌</th>
                  <th className="num">累計未實現損益</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {reversedRows.map((row) => (
                  <tr key={row.date}>
                    <td>
                      <strong>{formatDateWithWeekday(row.date)}</strong>
                    </td>
                    <td className="num">{row.activeCount} 檔</td>
                    <td>
                      <div className="daily-price-chips">
                        {row.breakdown.map((b) => {
                          const isEditingThis =
                            editingCell &&
                            editingCell.date === row.date &&
                            editingCell.market === b.market &&
                            editingCell.symbol === b.symbol;

                          if (isEditingThis) {
                            return (
                              <span
                                key={`${b.market}-${b.symbol}`}
                                className="inline-price-editor"
                              >
                                <strong>{b.symbol}</strong>
                                <input
                                  type="number"
                                  step="any"
                                  value={editPriceVal}
                                  onChange={(e) => setEditPriceVal(e.target.value)}
                                  aria-label={`修改 ${b.symbol} 於 ${row.date} 的價格`}
                                />
                                <button
                                  type="button"
                                  className="btn btn-ghost"
                                  onClick={() => {
                                    const p = parseFloat(editPriceVal);
                                    if (!Number.isNaN(p) && p >= 0) {
                                      onSetManualPrice(b.market, b.symbol, row.date, p);
                                    }
                                    setEditingCell(null);
                                  }}
                                  title="確定"
                                >
                                  <Check size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost"
                                  onClick={() => setEditingCell(null)}
                                  title="取消"
                                >
                                  <X size={12} />
                                </button>
                              </span>
                            );
                          }

                          return (
                            <span
                              key={`${b.market}-${b.symbol}`}
                              className={`price-chip ${
                                b.source === 'market' ? 'source-market' : 'source-fallback'
                              }`}
                              title={
                                b.source === 'market'
                                  ? '來自市場歷史收盤價'
                                  : b.source === 'carried'
                                  ? '該日休市或無報價，沿用前一已知收盤價'
                                  : '尚未同步收盤價，暫用目前市價／成本估算'
                              }
                            >
                              <span>
                                {b.symbol}: {formatNativeCurrency(b.price, b.market)}
                              </span>
                              <button
                                type="button"
                                className="chip-edit-btn"
                                onClick={() => {
                                  setEditingCell({
                                    date: row.date,
                                    market: b.market,
                                    symbol: b.symbol,
                                  });
                                  setEditPriceVal(String(b.price));
                                }}
                                title="手動修改此日收盤價"
                              >
                                <Edit3 size={11} />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="num">
                      <strong>{formatTwd(row.totalValueTwd)}</strong>
                    </td>
                    <td className="num">
                      <span
                        className={
                          row.dailyChangeTwd > 0
                            ? 'text-gain'
                            : row.dailyChangeTwd < 0
                            ? 'text-loss'
                            : ''
                        }
                      >
                        {formatTwd(row.dailyChangeTwd, true)} (
                        {formatPercent(row.dailyChangePct, true)})
                      </span>
                    </td>
                    <td className="num">
                      <span
                        className={
                          row.pnlTwd > 0
                            ? 'text-gain'
                            : row.pnlTwd < 0
                            ? 'text-loss'
                            : ''
                        }
                      >
                        {formatTwd(row.pnlTwd, true)} (
                        {formatPercent(row.pnlPct, true)})
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
