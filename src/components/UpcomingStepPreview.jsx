import React from 'react';
import { ArrowLeft, Layers } from 'lucide-react';
import { formatTwd } from '../utils/holdings';

const STEP_DETAILS = {
  3: {
    badge: '第三步（規劃中）',
    title: '未來股市與重大花費模擬',
    summary:
      '直接整合第一步的「投資老師年化報酬率」與第二步的「每年可投入資金」，設定人生各階段的重大花費事件。',
    bullets: [
      '沿用投資老師設定的各股／組合預期年化報酬率與保守／樂觀區間',
      '自動帶入第二步算出的年度新增投資金額與留存現金',
      '加入特定年齡的重大花費事件（如買房頭期款、購車、旅遊、育兒或退休提領）',
    ],
  },
  4: {
    badge: '第四步（規劃中）',
    title: '資產 × 年齡趨勢摺線圖',
    summary:
      '將前三個步驟的所有數據、收支投入與投資老師年化預期視覺化，繪製從現在到未來的資產成長曲線。',
    bullets: [
      '以年齡為橫軸、預估總淨資產為縱軸的互動式摺線圖',
      '同時對比保守／老師基準／樂觀三條市場報酬情境曲線',
      '在圖表上清楚標註重大支出發生的年齡節點',
    ],
  },
};

export default function UpcomingStepPreview({
  stepId,
  holdingsCount,
  totalValueTwd,
  weightedCagr,
  mentorName,
  annualInvestable,
  currentNetWorthTwd,
  onBackToHoldings,
  onBackToCashFlow,
}) {
  const detail = STEP_DETAILS[stepId];
  if (!detail) return null;

  return (
    <div className="card preview-shell">
      <span className="preview-badge">
        <Layers size={13} />
        {detail.badge}
      </span>

      <h2 className="page-title" style={{ marginBottom: '8px' }}>
        {detail.title}
      </h2>
      <p className="page-subtitle">{detail.summary}</p>

      <div className="carryover-box tabular">
        <div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            來自第一步與第二步的起始財務基準
          </div>
          <strong style={{ fontSize: '15px' }}>
            {holdingsCount} 檔持股（{formatTwd(totalValueTwd)}）・ 目前總淨資產{' '}
            {formatTwd(currentNetWorthTwd)}
          </strong>
          <div
            style={{
              fontSize: '13px',
              color: 'var(--text-secondary)',
              marginTop: '4px',
            }}
          >
            加權預期年化 {Number(weightedCagr || 0).toFixed(2)}% ・
            預計每年投入股市 {formatTwd(annualInvestable)}
            {mentorName ? ` ・ 成長來源：${mentorName}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onBackToHoldings}
          >
            編輯持股
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onBackToCashFlow}
          >
            編輯收支
          </button>
        </div>
      </div>

      <ul className="preview-list">
        {detail.bullets.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>

      <button
        type="button"
        className="btn btn-primary"
        onClick={onBackToCashFlow}
      >
        <ArrowLeft size={15} />
        返回第二步：收入與支出
      </button>
    </div>
  );
}
