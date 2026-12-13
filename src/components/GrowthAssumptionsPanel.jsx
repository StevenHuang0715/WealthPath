import React, { useMemo, useState } from 'react';
import {
  Bot,
  GraduationCap,
  Copy,
  Check,
  TrendingUp,
} from 'lucide-react';
import {
  RETURN_SOURCES,
  computeHoldingMetrics,
  computeWeightedPortfolioCagr,
  formatPercent,
  formatTwd,
} from '../utils/holdings';

const PROJECTION_YEARS = [1, 3, 5, 10, 20];

export default function GrowthAssumptionsPanel({
  holdings,
  usdToTwd,
  growthConfig,
  onUpdateHoldingGrowth,
  onUpdateGrowthConfig,
  diskSyncStatus,
}) {
  const [copiedAiSummary, setCopiedAiSummary] = useState(false);

  const totalCurrentValueTwd = useMemo(() => {
    return holdings.reduce(
      (sum, h) => sum + computeHoldingMetrics(h, usdToTwd).valueTwd,
      0
    );
  }, [holdings, usdToTwd]);

  const weightedCagr = useMemo(
    () => computeWeightedPortfolioCagr(holdings, usdToTwd),
    [holdings, usdToTwd]
  );

  const effectiveCagr =
    growthConfig.mode === 'manual_override'
      ? Number(growthConfig.overridePortfolioCagr) || 0
      : weightedCagr;

  const projectionRows = useMemo(() => {
    const baseRate = effectiveCagr / 100;
    const spread = (Number(growthConfig.scenarioSpread) || 2) / 100;
    const conservativeRate = Math.max(-0.5, baseRate - spread);
    const optimisticRate = baseRate + spread;

    return PROJECTION_YEARS.map((yr) => ({
      year: yr,
      conservative: totalCurrentValueTwd * Math.pow(1 + conservativeRate, yr),
      base: totalCurrentValueTwd * Math.pow(1 + baseRate, yr),
      optimistic: totalCurrentValueTwd * Math.pow(1 + optimisticRate, yr),
    }));
  }, [
    totalCurrentValueTwd,
    effectiveCagr,
    growthConfig.scenarioSpread,
  ]);

  const aiSummaryText = useMemo(() => {
    const lines = [
      '【WealthPath 未來股票成長預期設定（供 AI 模擬參考）】',
      `目前持股總市值：${formatTwd(totalCurrentValueTwd)}（匯率 1 USD = ${usdToTwd} TWD）`,
      `整體採用年化報酬率：${effectiveCagr.toFixed(2)}%（${
        growthConfig.mode === 'manual_override'
          ? '自訂整體覆蓋值'
          : '依各檔持股老師／自訂年化加權計算'
      }）`,
      `情境區間加減幅：±${growthConfig.scenarioSpread}%`,
      `投資老師名稱／來源：${growthConfig.mentorName || '未填寫'}`,
      `老師補充說明與階段假設：${growthConfig.overallNote || '無'}`,
      '',
      '各檔持股預期年化報酬率：',
      ...holdings.map((h) => {
        const val = computeHoldingMetrics(h, usdToTwd).valueTwd;
        return `- ${h.symbol} (${h.name}): 預期年化 ${Number(
          h.expectedCagr || 0
        ).toFixed(2)}% | 來源: ${h.returnSource || '投資老師預估'} | 目前市值: ${formatTwd(
          val
        )} | 備註: ${h.mentorNote || '無'}`;
      }),
    ];
    return lines.join('\n');
  }, [holdings, totalCurrentValueTwd, usdToTwd, effectiveCagr, growthConfig]);

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(aiSummaryText);
      setCopiedAiSummary(true);
      setTimeout(() => setCopiedAiSummary(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="stack-gap">
      {/* Mentor & AI Configuration Header */}
      <section className="card panel-pad">
        <div className="allocation-header" style={{ marginBottom: '10px' }}>
          <div>
            <h3 className="card-title">
              <GraduationCap size={17} />
              未來成長預期設定（投資老師年化報酬率 / AI 讀取區）
            </h3>
            <p className="panel-desc">
              將您的投資老師預估的各股年化報酬率與觀點記錄在這裡；系統會自動同步寫入本機{' '}
              <code>data/portfolio.json</code>，讓後續試算引擎與 AI 都能精準依此模擬未來成長。
            </p>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleCopySummary}
          >
            {copiedAiSummary ? <Check size={14} /> : <Copy size={14} />}
            {copiedAiSummary ? '已複製給 AI 的摘要' : '複製 AI 成長設定摘要'}
          </button>
        </div>

        <div className="info-banner" style={{ marginBottom: '16px' }}>
          <Bot size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>AI 同步狀態：</strong>
            {diskSyncStatus || '已自動同步至瀏覽器與本機設定檔'}
          </div>
        </div>

        {/* Overall Mentor Assumptions */}
        <div className="mentor-grid">
          <div className="field">
            <label htmlFor="mentor-name">投資老師 / 分析來源名稱</label>
            <input
              id="mentor-name"
              type="text"
              placeholder="例如：陳老師、財報課老師、個人估值模型"
              value={growthConfig.mentorName}
              onChange={(e) =>
                onUpdateGrowthConfig({ mentorName: e.target.value })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="growth-mode">組合預期年化採計方式</label>
            <select
              id="growth-mode"
              value={growthConfig.mode}
              onChange={(e) => onUpdateGrowthConfig({ mode: e.target.value })}
            >
              <option value="weighted">
                依各檔持股預期年化加權計算（目前 {weightedCagr.toFixed(2)}%）
              </option>
              <option value="manual_override">
                統一套用老師給的整體年化報酬率
              </option>
            </select>
          </div>

          {growthConfig.mode === 'manual_override' && (
            <div className="field">
              <label htmlFor="override-cagr">整體預期年化報酬率 (%)</label>
              <input
                id="override-cagr"
                type="number"
                step="0.5"
                value={growthConfig.overridePortfolioCagr}
                onChange={(e) =>
                  onUpdateGrowthConfig({
                    overridePortfolioCagr: parseFloat(e.target.value) || 0,
                  })
                }
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="scenario-spread">保守 / 樂觀情境區間 (±%)</label>
            <input
              id="scenario-spread"
              type="number"
              min="0"
              max="20"
              step="0.5"
              value={growthConfig.scenarioSpread}
              onChange={(e) =>
                onUpdateGrowthConfig({
                  scenarioSpread: Math.max(0, parseFloat(e.target.value) || 0),
                })
              }
            />
          </div>
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="overall-mentor-note">
            給 AI 與模擬器的成長說明（例如：老師認為前 5 年成長較快、之後轉穩健，或考量通膨／股息再投入）
          </label>
          <textarea
            id="overall-mentor-note"
            className="mentor-textarea"
            rows={3}
            placeholder="例如：老師預估台積電未來 5 年年化約 12%，大盤 ETF 長期約 8%，股息全部再投入，保守情境預估減 2%。"
            value={growthConfig.overallNote}
            onChange={(e) =>
              onUpdateGrowthConfig({ overallNote: e.target.value })
            }
          />
        </div>
      </section>

      {/* Per-Holding Expected CAGR Editor */}
      <section className="card table-card">
        <div className="table-toolbar">
          <h3 className="card-title">
            <TrendingUp size={16} />
            各檔持股預期年化報酬率設定
          </h3>
          <div className="tabular" style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            加權平均年化報酬率：
            <strong style={{ color: 'var(--accent-primary)', fontSize: '15px' }}>
              {' '}
              {formatPercent(weightedCagr)}
            </strong>
          </div>
        </div>

        {holdings.length === 0 ? (
          <div className="empty-state">
            <h3>尚未有持股可供設定預期年化</h3>
            <p>請先在「持股明細與輸入」新增持股，即可為每檔標的設定老師預估的年化報酬率。</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="holdings-table">
              <thead>
                <tr>
                  <th>標的</th>
                  <th className="num">目前市值</th>
                  <th className="num">權重</th>
                  <th>預期年化報酬率 (%)</th>
                  <th>預估來源</th>
                  <th>老師觀點 / 成長備註</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {holdings.map((h) => {
                  const valTwd = computeHoldingMetrics(h, usdToTwd).valueTwd;
                  const weight =
                    totalCurrentValueTwd > 0
                      ? (valTwd / totalCurrentValueTwd) * 100
                      : 0;
                  return (
                    <tr key={h.id}>
                      <td>
                        <div className="ticker-cell">
                          <span className="ticker-symbol">{h.symbol}</span>
                          {h.name !== h.symbol && (
                            <span className="ticker-name">{h.name}</span>
                          )}
                        </div>
                      </td>
                      <td className="num">{formatTwd(valTwd)}</td>
                      <td className="num">{weight.toFixed(1)}%</td>
                      <td>
                        <div className="cagr-input-wrap">
                          <input
                            type="number"
                            step="0.5"
                            min="-50"
                            max="100"
                            className="cagr-number-input"
                            value={h.expectedCagr ?? 8}
                            onChange={(e) =>
                              onUpdateHoldingGrowth(h.id, {
                                expectedCagr: parseFloat(e.target.value) || 0,
                              })
                            }
                            aria-label={`${h.symbol} 預期年化報酬率`}
                          />
                          <span>%</span>
                        </div>
                      </td>
                      <td>
                        <select
                          className="filter-select"
                          value={h.returnSource || '投資老師預估'}
                          onChange={(e) =>
                            onUpdateHoldingGrowth(h.id, {
                              returnSource: e.target.value,
                            })
                          }
                          aria-label={`${h.symbol} 預估來源`}
                        >
                          {RETURN_SOURCES.map((src) => (
                            <option key={src} value={src}>
                              {src}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="text"
                          className="table-text-input"
                          placeholder="記錄老師預估理由或目標區間..."
                          value={h.mentorNote || ''}
                          onChange={(e) =>
                            onUpdateHoldingGrowth(h.id, {
                              mentorNote: e.target.value,
                            })
                          }
                          aria-label={`${h.symbol} 老師備註`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Compounding Preview */}
      {holdings.length > 0 && (
        <section className="card table-card">
          <div className="table-toolbar">
            <h3 className="card-title">
              現有持股依預期年化複利試算（不含後續新投入與花費）
            </h3>
            <span className="kpi-sub tabular">
              基準年化 {effectiveCagr.toFixed(2)}%（保守{' '}
              {(effectiveCagr - growthConfig.scenarioSpread).toFixed(2)}% ／ 樂觀{' '}
              {(effectiveCagr + growthConfig.scenarioSpread).toFixed(2)}%）
            </span>
          </div>
          <div className="table-scroll">
            <table className="holdings-table">
              <thead>
                <tr>
                  <th>經過年數</th>
                  <th className="num">保守情境</th>
                  <th className="num">老師／基準預期</th>
                  <th className="num">樂觀情境</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {projectionRows.map((row) => (
                  <tr key={row.year}>
                    <td>
                      <strong>{row.year} 年後</strong>
                    </td>
                    <td className="num">{formatTwd(row.conservative)}</td>
                    <td className="num">
                      <strong style={{ color: 'var(--accent-primary)' }}>
                        {formatTwd(row.base)}
                      </strong>
                    </td>
                    <td className="num text-gain">
                      {formatTwd(row.optimistic)}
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
