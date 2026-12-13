import React, { useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  Wallet,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  RotateCcw,
  Check,
  X,
  PieChart,
  Landmark,
  TrendingUp,
  Clock,
} from 'lucide-react';
import {
  DCA_EXPENSE_CATEGORY,
  EXPENSE_CATEGORIES,
  FREQUENCIES,
  INCOME_CATEGORIES,
  QUICK_CASHFLOW_TEMPLATES,
  addMonthsToYm,
  computeCashFlowSummary,
  computeDcaAllocationBreakdown,
  diffMonthsBetweenYm,
  getCurrentYearMonth,
  isDcaInvestmentItem,
  isItemActiveInMonth,
  toAnnualAmount,
  toMonthlyEquivalent,
} from '../utils/cashFlow';
import { PALETTE, formatPercent, formatTwd } from '../utils/holdings';

function createEmptyForm(type = 'expense') {
  return {
    type,
    title: '',
    category: type === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0],
    frequency: 'monthly',
    amount: '',
    hasEndMonth: false,
    endMonth: addMonthsToYm(getCurrentYearMonth(), 24),
    stopAtRetirement: false,
    paymentMethod: 'cash',
    installmentMonths: '12',
    downPaymentTwd: '',
    note: '',
  };
}

export default function CashFlowStep({
  cashFlowItems,
  cashProfile,
  holdings,
  usdToTwd,
  holdingsValueTwd,
  onAddCashFlow,
  onUpdateCashFlow,
  onDeleteCashFlow,
  onUpdateCashProfile,
  onLoadSampleCashFlow,
  onClearCashFlow,
  onPrevStep,
  onNextStep,
}) {
  const [form, setForm] = useState(() => createEmptyForm('expense'));
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const currentYm = getCurrentYearMonth();

  const summary = useMemo(
    () => computeCashFlowSummary(cashFlowItems, cashProfile, currentYm),
    [cashFlowItems, cashProfile, currentYm]
  );

  const dcaAllocation = useMemo(
    () =>
      computeDcaAllocationBreakdown(
        holdings,
        usdToTwd,
        summary.monthlyDcaInvestment,
        summary.annualDcaInvestment
      ),
    [holdings, usdToTwd, summary.monthlyDcaInvestment, summary.annualDcaInvestment]
  );

  const currentNetWorthTwd = useMemo(() => {
    const cash = Number(cashProfile?.cashBalanceTwd) || 0;
    const debt = Number(cashProfile?.debtBalanceTwd) || 0;
    return holdingsValueTwd + cash - debt;
  }, [holdingsValueTwd, cashProfile]);

  const expenseBreakdown = useMemo(() => {
    if (summary.annualExpense <= 0) return [];
    return Object.entries(summary.expenseByCategory)
      .sort((a, b) => b[1] - a[1])
      .map(([category, annual], idx) => ({
        category,
        annual,
        monthly: annual / 12,
        pct: (annual / summary.annualExpense) * 100,
        color:
          category === DCA_EXPENSE_CATEGORY
            ? '#1d4ed8'
            : PALETTE[(idx + 1) % PALETTE.length],
      }));
  }, [summary]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cashFlowItems.filter((item) => {
      if (typeFilter === 'income' && item.type !== 'income') return false;
      if (typeFilter === 'expense' && item.type !== 'expense') return false;
      if (typeFilter === 'dca' && !isDcaInvestmentItem(item)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.note || '').toLowerCase().includes(q)
      );
    });
  }, [cashFlowItems, searchQuery, typeFilter]);

  const liveFormPreview = useMemo(() => {
    const amt = parseFloat(form.amount);
    if (Number.isNaN(amt) || amt <= 0) return null;
    const mock = { frequency: form.frequency, amount: amt };
    return {
      monthly: toMonthlyEquivalent(mock),
      annual: toAnnualAmount(mock),
    };
  }, [form.amount, form.frequency]);

  const remainingMonthsPreview = useMemo(() => {
    if (!form.hasEndMonth || !form.endMonth) return null;
    return diffMonthsBetweenYm(currentYm, form.endMonth) + 1;
  }, [form.hasEndMonth, form.endMonth, currentYm]);

  const isFormDca =
    form.type === 'expense' &&
    isDcaInvestmentItem({
      type: 'expense',
      category: form.category,
      title: form.title,
    });

  const handleTypeSwitch = (nextType) => {
    setForm((prev) => ({
      ...prev,
      type: nextType,
      category:
        nextType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0],
    }));
    setErrors({});
  };

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleQuickFill = (tpl) => {
    setForm({
      type: tpl.type,
      title: tpl.title,
      category: tpl.category,
      frequency: tpl.frequency,
      amount: String(tpl.amount),
      hasEndMonth: Boolean(tpl.endMonth),
      endMonth: tpl.endMonth || addMonthsToYm(currentYm, 24),
      stopAtRetirement: Boolean(tpl.stopAtRetirement),
      paymentMethod: tpl.paymentMethod || 'cash',
      installmentMonths: String(tpl.installmentMonths || 12),
      downPaymentTwd: String(tpl.downPaymentTwd || ''),
      note: '',
    });
    setErrors({});
  };

  const validate = () => {
    const nextErrors = {};
    const amt = parseFloat(form.amount);
    if (!form.title.trim()) {
      nextErrors.title = '請輸入項目名稱（例如 本薪、機車貸款、定期定額）';
    }
    if (Number.isNaN(amt) || amt <= 0) {
      nextErrors.amount = '金額必須大於 0';
    }
    if (form.hasEndMonth && !form.endMonth) {
      nextErrors.endMonth = '請選擇結束年月';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const installmentMonths =
      form.paymentMethod === 'installment'
        ? Math.max(1, parseInt(form.installmentMonths, 10) || 12)
        : 0;
    const computedEndMonth =
      form.paymentMethod === 'installment'
        ? addMonthsToYm(currentYm, installmentMonths - 1)
        : '';

    const payload = {
      type: form.type,
      title: form.title.trim(),
      category: form.category,
      frequency: form.frequency,
      amount: parseFloat(form.amount),
      endMonth: form.hasEndMonth
        ? form.endMonth
        : form.paymentMethod === 'installment'
        ? computedEndMonth
        : '',
      stopAtRetirement: form.type === 'expense' ? Boolean(form.stopAtRetirement) : false,
      paymentMethod: form.type === 'expense' ? form.paymentMethod : 'cash',
      installmentMonths:
        form.type === 'expense' && form.paymentMethod === 'installment'
          ? Math.max(1, parseInt(form.installmentMonths, 10) || 12)
          : 0,
      downPaymentTwd:
        form.type === 'expense' && form.paymentMethod === 'installment'
          ? Math.max(0, parseFloat(form.downPaymentTwd) || 0)
          : 0,
      note: form.note.trim(),
    };

    if (editingId) {
      onUpdateCashFlow(editingId, payload);
      setEditingId(null);
    } else {
      onAddCashFlow(payload);
    }

    setForm((prev) => createEmptyForm(prev.type));
    setErrors({});
  };

  const handleStartEdit = (item) => {
    setEditingId(item.id);
    setForm({
      type: item.type,
      title: item.title,
      category: item.category,
      frequency: item.frequency,
      amount: String(item.amount),
      hasEndMonth: Boolean(item.endMonth),
      endMonth: item.endMonth || addMonthsToYm(currentYm, 24),
      stopAtRetirement: Boolean(item.stopAtRetirement),
      paymentMethod: item.paymentMethod || 'cash',
      installmentMonths: String(item.installmentMonths || 12),
      downPaymentTwd: String(item.downPaymentTwd || ''),
      note: item.note || '',
    });
    setErrors({});
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setForm(createEmptyForm(form.type));
    setErrors({});
  };

  const categoryOptions =
    form.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-title">第二步：收入、支出與定期定額規劃</h2>
          <p className="page-subtitle">
            記錄收支與貸款期限；若支出類別為「{DCA_EXPENSE_CATEGORY}」，系統會自動依當下持股比例投入投資組合。
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onLoadSampleCashFlow}
          >
            <Sparkles size={14} />
            載入範例收支
          </button>
          {cashFlowItems.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                handleCancelEdit();
                onClearCashFlow();
              }}
            >
              <RotateCcw size={14} />
              清空收支
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Grid */}
      <section className="kpi-grid" aria-label="收支與儲蓄統計">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>月均總收入</span>
          </div>
          <div className="kpi-value tabular text-gain">
            {formatTwd(summary.monthlyIncome)}
          </div>
          <div className="kpi-sub tabular">
            年收入合計 {formatTwd(summary.annualIncome)}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>月均消費性支出</span>
          </div>
          <div className="kpi-value tabular">
            {formatTwd(summary.monthlyLivingExpense)}
          </div>
          <div className="kpi-sub tabular">
            不含定期定額 ・ 含定期定額共 {formatTwd(summary.monthlyExpense)}
            {summary.annualExpiringExpense > 0 && (
              <div>
                （含限期支出 {formatTwd(summary.annualExpiringExpense / 12)}/月，到期後停止）
              </div>
            )}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>每月剩餘結餘（扣支出與定投後）</span>
          </div>
          <div
            className={`kpi-value tabular ${
              summary.monthlyNetSavings > 0
                ? 'text-gain'
                : summary.monthlyNetSavings < 0
                ? 'text-loss'
                : ''
            }`}
          >
            {formatTwd(summary.monthlyNetSavings, true)}
          </div>
          <div className="kpi-sub tabular">
            實質儲蓄率 {formatPercent(summary.savingsRatePct)}（含定投）
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>每年總投入投資組合</span>
          </div>
          <div
            className="kpi-value tabular"
            style={{ color: 'var(--accent-primary)' }}
          >
            {formatTwd(summary.annualInvestable)}
          </div>
          <div className="kpi-sub tabular">
            定期定額 {formatTwd(summary.annualDcaInvestment)} ＋ 結餘投入{' '}
            {formatTwd(summary.annualInvestableFromSurplus)}
          </div>
        </div>
      </section>

      {/* Cash Baseline & Net Worth Summary */}
      <section className="card panel-pad" style={{ marginBottom: '20px' }}>
        <div className="allocation-header" style={{ marginBottom: '12px' }}>
          <h3 className="card-title">
            <Landmark size={16} />
            目前現金、負債與淨資產概算
          </h3>
          <div className="net-worth-pill tabular">
            目前總淨資產：<strong>{formatTwd(currentNetWorthTwd)}</strong>
          </div>
        </div>

        <div className="cash-baseline-grid">
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="cash-balance">目前現金與活存備用金 (TWD)</label>
            <input
              id="cash-balance"
              type="number"
              min="0"
              step="1000"
              value={cashProfile.cashBalanceTwd}
              onChange={(e) =>
                onUpdateCashProfile({
                  cashBalanceTwd: Math.max(0, parseFloat(e.target.value) || 0),
                })
              }
            />
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="debt-balance">目前負債／貸款餘額 (TWD，選填)</label>
            <input
              id="debt-balance"
              type="number"
              min="0"
              step="1000"
              value={cashProfile.debtBalanceTwd}
              onChange={(e) =>
                onUpdateCashProfile({
                  debtBalanceTwd: Math.max(0, parseFloat(e.target.value) || 0),
                })
              }
            />
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="invest-ratio">
              剩餘結餘加碼投入股市比例：<strong>{cashProfile.investRatioPct}%</strong>
            </label>
            <div className="ratio-slider-row">
              <input
                id="invest-ratio"
                type="range"
                min="0"
                max="100"
                step="5"
                value={cashProfile.investRatioPct}
                onChange={(e) =>
                  onUpdateCashProfile({
                    investRatioPct: parseInt(e.target.value, 10) || 0,
                  })
                }
              />
              <span className="kpi-sub tabular" style={{ whiteSpace: 'nowrap' }}>
                留存現金 {100 - cashProfile.investRatioPct}%（
                {formatTwd(summary.annualCashRetained)}/年）
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* DCA Proportional Holdings Allocation Preview */}
      {summary.annualDcaInvestment > 0 && (
        <section
          className="card panel-pad"
          style={{ marginBottom: '20px' }}
          aria-label="定期定額依持股比例分配明細"
        >
          <div className="allocation-header" style={{ marginBottom: '10px' }}>
            <h3 className="card-title">
              <TrendingUp size={16} />
              定期定額投資分配試算（依目前持股權重自動投入）
            </h3>
            <span className="net-worth-pill tabular">
              每月定投 <strong>{formatTwd(summary.monthlyDcaInvestment)}</strong>
              （每年 {formatTwd(summary.annualDcaInvestment)}）
            </span>
          </div>

          {dcaAllocation.length === 0 ? (
            <div className="kpi-sub">
              尚未於第一步登錄持股或持股市值為 0；當您登錄持股後，定期定額資金將依當下持股權重自動按比例分配。
            </div>
          ) : (
            <div className="dca-allocation-grid tabular">
              {dcaAllocation.map((row) => (
                <div key={row.id} className="dca-alloc-item">
                  <div className="dca-alloc-top">
                    <strong>{row.symbol}</strong>
                    <span className="cat-pill">{row.weightPct.toFixed(1)}%</span>
                  </div>
                  <div className="dca-alloc-amt">
                    每月 {formatTwd(row.monthlyDcaTwd)}
                  </div>
                  <div className="kpi-sub">
                    每年 {formatTwd(row.annualDcaTwd)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Expense Breakdown Bar */}
      {expenseBreakdown.length > 0 && (
        <section className="card allocation-card" aria-label="支出與定投結構佔比">
          <div className="allocation-header">
            <h3 className="card-title">
              <PieChart size={16} />
              現金流出結構（消費支出＋定期定額，年合計 {formatTwd(summary.annualExpense)}）
            </h3>
            <span className="kpi-sub tabular">
              實質儲蓄率 {formatPercent(summary.savingsRatePct)}
            </span>
          </div>
          <div className="allocation-bar">
            {expenseBreakdown.map((seg) => (
              <div
                key={seg.category}
                className="allocation-segment"
                style={{
                  width: `${Math.max(seg.pct, 1)}%`,
                  backgroundColor: seg.color,
                }}
                title={`${seg.category}: ${seg.pct.toFixed(1)}% (${formatTwd(
                  seg.monthly
                )}/月)`}
              />
            ))}
          </div>
          <div className="allocation-legend">
            {expenseBreakdown.map((seg) => (
              <div key={seg.category} className="legend-item tabular">
                <span
                  className="legend-dot"
                  style={{ backgroundColor: seg.color }}
                />
                <span>{seg.category}</span>
                <strong>
                  {seg.pct.toFixed(1)}% ({formatTwd(seg.monthly)}/月)
                </strong>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Two-Column Workspace */}
      <div className="workspace-grid">
        {/* Left: Add / Edit Cash Flow Form */}
        <section className="card form-card" aria-label="新增或編輯收支項目">
          <div className="form-header">
            <h3 className="card-title">
              {editingId ? <Pencil size={16} /> : <Plus size={16} />}
              {editingId ? '編輯收支項目' : '新增收入或支出'}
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
            <div className="quick-chips" aria-label="常用收支範本">
              {QUICK_CASHFLOW_TEMPLATES.map((tpl) => (
                <button
                  key={`${tpl.type}-${tpl.title}`}
                  type="button"
                  className="chip-btn"
                  onClick={() => handleQuickFill(tpl)}
                >
                  {tpl.type === 'income' ? '+' : '-'} {tpl.title}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="segmented-control" role="group" aria-label="收支類型">
              <button
                type="button"
                className={`seg-btn ${
                  form.type === 'income' ? 'active income-active' : ''
                }`}
                onClick={() => handleTypeSwitch('income')}
              >
                收入 (+)
              </button>
              <button
                type="button"
                className={`seg-btn ${
                  form.type === 'expense' ? 'active expense-active' : ''
                }`}
                onClick={() => handleTypeSwitch('expense')}
              >
                支出 / 投資 (-)
              </button>
            </div>

            <div className="field">
              <label htmlFor="cf-title">項目名稱 *</label>
              <input
                id="cf-title"
                type="text"
                placeholder={
                  form.type === 'income'
                    ? '例如 本業月薪、年終獎金'
                    : '例如 定期定額存股、機車貸款、房租'
                }
                value={form.title}
                onChange={(e) => handleFieldChange('title', e.target.value)}
              />
              {errors.title && (
                <div className="field-error">{errors.title}</div>
              )}
            </div>

            <div className="form-row-2">
              <div className="field">
                <label htmlFor="cf-category">分類</label>
                <select
                  id="cf-category"
                  value={form.category}
                  onChange={(e) => handleFieldChange('category', e.target.value)}
                >
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="cf-frequency">週期頻率</label>
                <select
                  id="cf-frequency"
                  value={form.frequency}
                  onChange={(e) =>
                    handleFieldChange('frequency', e.target.value)
                  }
                >
                  {Object.values(FREQUENCIES).map((f) => (
                    <option key={f.code} value={f.code}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {isFormDca && (
              <div className="info-banner" style={{ marginBottom: '12px', fontSize: '12px' }}>
                <TrendingUp size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  此項目將視為<strong>定期定額投資</strong>，會計入您的投資組合並依當下持股權重自動分配買入！
                </span>
              </div>
            )}

            <div className="field">
              <label htmlFor="cf-amount">
                金額 (TWD / {FREQUENCIES[form.frequency].short}) *
              </label>
              <input
                id="cf-amount"
                type="number"
                step="any"
                min="0"
                placeholder={
                  form.frequency === 'monthly' ? '例如 15000' : '例如 120000'
                }
                value={form.amount}
                onChange={(e) => handleFieldChange('amount', e.target.value)}
              />
              {errors.amount && (
                <div className="field-error">{errors.amount}</div>
              )}
            </div>

            {/* Duration / Expiration Setting */}
            <div className="field">
              <label>期限設定（例如貸款或分期何時結束）</label>
              <div className="segmented-control" style={{ marginBottom: '8px' }}>
                <button
                  type="button"
                  className={`seg-btn ${!form.hasEndMonth ? 'active' : ''}`}
                  onClick={() => handleFieldChange('hasEndMonth', false)}
                >
                  長期持續
                </button>
                <button
                  type="button"
                  className={`seg-btn ${form.hasEndMonth ? 'active' : ''}`}
                  onClick={() => handleFieldChange('hasEndMonth', true)}
                >
                  設定結束年月
                </button>
              </div>

              {form.hasEndMonth && (
                <div>
                  <input
                    id="cf-end-month"
                    type="month"
                    value={form.endMonth}
                    onChange={(e) =>
                      handleFieldChange('endMonth', e.target.value)
                    }
                  />
                  {errors.endMonth && (
                    <div className="field-error">{errors.endMonth}</div>
                  )}
                  <div className="kpi-sub tabular" style={{ marginTop: '4px' }}>
                    {remainingMonthsPreview > 0
                      ? `至 ${form.endMonth} 止（從本月起算約剩 ${remainingMonthsPreview} 個月）`
                      : `結束年月 ${form.endMonth} 已到期`}
                  </div>
                </div>
              )}

              {form.type === 'expense' && (
                <label className="toggle-row" style={{ marginTop: '8px' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(form.stopAtRetirement)}
                    onChange={(e) =>
                      handleFieldChange('stopAtRetirement', e.target.checked)
                    }
                  />
                  <span>這筆支出只到退休時發生（退休後停止）</span>
                </label>
              )}

              {form.type === 'expense' && (
                <div className="field" style={{ marginTop: '12px', marginBottom: 0 }}>
                  <label htmlFor="cf-payment-method">付款方式</label>
                  <select
                    id="cf-payment-method"
                    value={form.paymentMethod}
                    onChange={(e) => handleFieldChange('paymentMethod', e.target.value)}
                  >
                    <option value="cash">現金／存款支付</option>
                    <option value="credit">信用卡一次付清／信用卡支出</option>
                    <option value="installment">信用卡分期／消費分期</option>
                    <option value="loan">貸款／融資</option>
                  </select>

                  {form.paymentMethod === 'installment' && (
                    <div className="form-row-2" style={{ marginTop: '8px' }}>
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label htmlFor="cf-installment-months">分期期數（月）</label>
                        <input
                          id="cf-installment-months"
                          type="number"
                          min="1"
                          max="120"
                          value={form.installmentMonths}
                          onChange={(e) =>
                            handleFieldChange('installmentMonths', e.target.value)
                          }
                        />
                      </div>
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label htmlFor="cf-down-payment">頭期款（TWD）</label>
                        <input
                          id="cf-down-payment"
                          type="number"
                          min="0"
                          step="1000"
                          value={form.downPaymentTwd}
                          onChange={(e) =>
                            handleFieldChange('downPaymentTwd', e.target.value)
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="field">
              <label htmlFor="cf-note">備註（選填）</label>
              <input
                id="cf-note"
                type="text"
                placeholder="補充說明..."
                value={form.note}
                onChange={(e) => handleFieldChange('note', e.target.value)}
              />
            </div>

            <div className="live-preview-box tabular">
              <div className="preview-row">
                <span>折合每月平均</span>
                <strong>
                  {liveFormPreview ? formatTwd(liveFormPreview.monthly) : '—'}
                </strong>
              </div>
              <div className="preview-row">
                <span>折合全年總額</span>
                <strong>
                  {liveFormPreview ? formatTwd(liveFormPreview.annual) : '—'}
                </strong>
              </div>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn btn-primary">
                {editingId ? <Check size={15} /> : <Plus size={15} />}
                {editingId
                  ? '儲存變更'
                  : form.type === 'income'
                  ? '加入收入'
                  : isFormDca
                  ? '加入定期定額投資'
                  : '加入支出'}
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

        {/* Right: Cash Flow Ledger Table */}
        <section className="card table-card" aria-label="收入與支出明細清單">
          <div className="table-toolbar">
            <h3 className="card-title">
              <Wallet size={16} />
              收支明細清單（{filteredItems.length}）
            </h3>

            <div className="toolbar-controls">
              <div className="search-box">
                <Search size={14} />
                <input
                  type="text"
                  placeholder="搜尋項目或分類..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="搜尋收支項目"
                />
              </div>

              <select
                className="filter-select"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="篩選收支類型"
              >
                <option value="ALL">全部項目</option>
                <option value="income">僅收入</option>
                <option value="expense">僅支出／定投</option>
                <option value="dca">僅定期定額投資</option>
              </select>
            </div>
          </div>

          {cashFlowItems.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <Wallet size={24} />
              </div>
              <h3>尚未記錄任何收入或支出</h3>
              <p>
                請從左側新增月薪、定期定額存股、機車貸款等項目，或點擊「載入範例收支」快速預覽。
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onLoadSampleCashFlow}
              >
                <Sparkles size={14} />
                載入範例收支試試看
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="empty-state">
              <h3>找不到符合條件的收支項目</h3>
              <p>請調整搜尋關鍵字或篩選條件。</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="holdings-table">
                <thead>
                  <tr>
                    <th>項目</th>
                    <th>類別</th>
                    <th>期限狀態</th>
                    <th className="num">原輸入金額</th>
                    <th className="num">折合月均</th>
                    <th className="num">折合年額</th>
                    <th className="num">操作</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {filteredItems.map((item) => {
                    const isIncome = item.type === 'income';
                    const isDca = isDcaInvestmentItem(item);
                    const isActive = isItemActiveInMonth(item, currentYm);
                    const monthly = toMonthlyEquivalent(item);
                    const annual = toAnnualAmount(item);
                    const remMonths = item.endMonth
                      ? diffMonthsBetweenYm(currentYm, item.endMonth) + 1
                      : null;

                    return (
                      <tr
                        key={item.id}
                        className={`${editingId === item.id ? 'editing-row' : ''} ${
                          !isActive ? 'expired-row' : ''
                        }`}
                      >
                        <td>
                          <div className="ticker-cell">
                            <div className="ticker-top">
                              <span
                                className={`market-tag ${
                                  isIncome
                                    ? 'cf-income-tag'
                                    : isDca
                                    ? 'cf-dca-tag'
                                    : 'cf-expense-tag'
                                }`}
                              >
                                {isIncome ? '收入' : isDca ? '定投' : '支出'}
                              </span>
                              <span className="ticker-symbol">{item.title}</span>
                            </div>
                            {item.note && (
                              <span className="ticker-name">{item.note}</span>
                            )}
                            {!isIncome &&
                              item.paymentMethod &&
                              item.paymentMethod !== 'cash' && (
                                <span className="ticker-name">
                                  付款：
                                  {item.paymentMethod === 'credit'
                                    ? '信用卡'
                                    : item.paymentMethod === 'installment'
                                    ? `分期${item.installmentMonths || 0}期`
                                    : '貸款／融資'}
                                </span>
                              )}
                          </div>
                        </td>
                        <td>
                          <span className="cat-pill">{item.category}</span>
                        </td>
                        <td>
                          {!item.endMonth ? (
                            <span className="ticker-name">
                              長期持續
                              {item.stopAtRetirement ? '（退休後停止）' : ''}
                            </span>
                          ) : isActive ? (
                            <span className="expiry-badge active">
                              <Clock size={11} />
                              至 {item.endMonth}（剩 {remMonths} 期）
                              {item.stopAtRetirement ? '；退休後停止' : ''}
                            </span>
                          ) : (
                            <span className="expiry-badge expired">
                              已於 {item.endMonth} 到期
                            </span>
                          )}
                        </td>
                        <td className="num">
                          {formatTwd(item.amount)} /{' '}
                          {FREQUENCIES[item.frequency]?.short || '月'}
                        </td>
                        <td
                          className={`num ${
                            isIncome
                              ? 'text-gain'
                              : isDca
                              ? 'text-dca'
                              : 'text-loss'
                          }`}
                        >
                          {isIncome ? '+' : isDca ? '→ ' : '-'}
                          {formatTwd(monthly)}
                        </td>
                        <td className="num">
                          <strong>
                            {isIncome ? '+' : isDca ? '→ ' : '-'}
                            {formatTwd(annual)}
                          </strong>
                        </td>
                        <td className="num">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={() => handleStartEdit(item)}
                              title="編輯項目"
                              aria-label={`編輯 ${item.title}`}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-ghost"
                              onClick={() => {
                                if (editingId === item.id) handleCancelEdit();
                                onDeleteCashFlow(item.id);
                              }}
                              title="刪除項目"
                              aria-label={`刪除 ${item.title}`}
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

      {/* Bottom Step Navigation */}
      <div className="card step-footer-bar">
        <button type="button" className="btn btn-secondary" onClick={onPrevStep}>
          <ArrowLeft size={15} />
          回到第一步：目前持股
        </button>

        <div
          className="tabular"
          style={{ fontSize: '14px', color: 'var(--text-secondary)' }}
        >
          目前淨資產{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {formatTwd(currentNetWorthTwd)}
          </strong>{' '}
          ・ 每年總投入投資組合{' '}
          <strong style={{ color: 'var(--accent-primary)' }}>
            {formatTwd(summary.annualInvestable)}
          </strong>
        </div>

        <button type="button" className="btn btn-primary" onClick={onNextStep}>
          下一步：未來模擬參數與花費
          <ArrowRight size={15} />
        </button>
      </div>
    </div>
  );
}
