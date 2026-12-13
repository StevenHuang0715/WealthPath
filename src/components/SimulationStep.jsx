import React, { useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Sliders,
  CalendarClock,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  RotateCcw,
  Check,
  X,
  TrendingUp,
  ShieldCheck,
} from 'lucide-react';
import {
  QUICK_LIFE_EVENTS,
  suggestPortfolioVolatilityPct,
} from '../utils/simulation';
import { formatTwd } from '../utils/holdings';

function createEmptyEventForm(defaultAge = 35) {
  return {
    title: '',
    mode: 'once',
    age: String(defaultAge),
    endAge: String(defaultAge + 5),
    amount: '',
    paymentMethod: 'cash',
    downPayment: '',
    termYears: '20',
    annualInterestPct: '2',
    note: '',
  };
}

export default function SimulationStep({
  simConfig,
  lifeEvents,
  holdings,
  usdToTwd,
  effectiveStep1Cagr,
  scenarioSpread,
  mentorName,
  annualInvestable,
  annualExpenseFromStep2,
  onUpdateSimConfig,
  onAddLifeEvent,
  onUpdateLifeEvent,
  onDeleteLifeEvent,
  onLoadSampleEvents,
  onClearEvents,
  onPrevStep,
  onNextStep,
}) {
  const [form, setForm] = useState(() =>
    createEmptyEventForm((Number(simConfig.currentAge) || 30) + 5)
  );
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState({});

  const suggestedVol = useMemo(
    () => suggestPortfolioVolatilityPct(holdings, usdToTwd),
    [holdings, usdToTwd]
  );

  const sortedEvents = useMemo(() => {
    return [...lifeEvents].sort((a, b) => Number(a.age) - Number(b.age));
  }, [lifeEvents]);

  const totalPlannedSpending = useMemo(() => {
    return sortedEvents.reduce((sum, ev) => {
      const years =
        ev.mode === 'range'
          ? Math.max(1, Number(ev.endAge) - Number(ev.age) + 1)
          : 1;
      return sum + (Number(ev.amount) || 0) * years;
    }, 0);
  }, [sortedEvents]);

  const activePreCagr = simConfig.useStep1Cagr
    ? effectiveStep1Cagr
    : simConfig.customCagr;

  const activeRetirementExpense = simConfig.useStep2RetirementExpense
    ? annualExpenseFromStep2
    : simConfig.customRetirementAnnualExpense;

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleQuickFill = (tpl) => {
    const baseAge = Math.max(
      Number(simConfig.currentAge) || 30,
      tpl.age
    );
    setForm({
      title: tpl.title,
      mode: tpl.mode,
      age: String(baseAge),
      endAge: String(
        tpl.mode === 'range' ? baseAge + (tpl.endAge - tpl.age) : baseAge
      ),
      amount: String(tpl.amount),
      paymentMethod: 'cash',
      downPayment: '',
      termYears: '20',
      annualInterestPct: '2',
      note: tpl.note || '',
    });
    setErrors({});
  };

  const validate = () => {
    const nextErrors = {};
    const age = parseInt(form.age, 10);
    const endAge = parseInt(form.endAge, 10);
    const amount = parseFloat(form.amount);

    if (!form.title.trim()) {
      nextErrors.title = '請輸入花費事件名稱';
    }
    if (Number.isNaN(age) || age < 18 || age > 105) {
      nextErrors.age = '請輸入有效年齡 (18～105)';
    }
    if (
      form.mode === 'range' &&
      (Number.isNaN(endAge) || endAge < age || endAge > 105)
    ) {
      nextErrors.endAge = '結束年齡須大於或等於起始年齡';
    }
    if (Number.isNaN(amount) || amount <= 0) {
      nextErrors.amount = '金額必須大於 0';
    }
    if (
      form.paymentMethod !== 'cash' &&
      form.paymentMethod !== 'credit'
    ) {
      const down = parseFloat(form.downPayment) || 0;
      if (down > amount) {
        nextErrors.downPayment = '頭期款不可高於花費總額';
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const age = parseInt(form.age, 10);
    const endAge =
      form.mode === 'range' ? parseInt(form.endAge, 10) : age;

    const payload = {
      title: form.title.trim(),
      mode: form.mode,
      age,
      endAge,
      amount: parseFloat(form.amount),
      paymentMethod: form.paymentMethod,
      downPayment:
        form.paymentMethod === 'cash'
          ? 0
          : Math.max(0, parseFloat(form.downPayment) || 0),
      termYears:
        form.paymentMethod === 'cash'
          ? 0
          : Math.max(1, parseInt(form.termYears, 10) || 1),
      annualInterestPct:
        form.paymentMethod === 'loan'
          ? Math.max(0, parseFloat(form.annualInterestPct) || 0)
          : 0,
      note: form.note.trim(),
    };

    if (editingId) {
      onUpdateLifeEvent(editingId, payload);
      setEditingId(null);
    } else {
      onAddLifeEvent(payload);
    }

    setForm(createEmptyEventForm((Number(simConfig.currentAge) || 30) + 5));
    setErrors({});
  };

  const handleStartEdit = (ev) => {
    setEditingId(ev.id);
    setForm({
      title: ev.title,
      mode: ev.mode || 'once',
      age: String(ev.age),
      endAge: String(ev.endAge ?? ev.age),
      amount: String(ev.amount),
      paymentMethod: ev.paymentMethod || 'cash',
      downPayment: String(ev.downPayment || ''),
      termYears: String(ev.termYears || 20),
      annualInterestPct: String(ev.annualInterestPct || 2),
      note: ev.note || '',
    });
    setErrors({});
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setForm(createEmptyEventForm((Number(simConfig.currentAge) || 30) + 5));
    setErrors({});
  };

  return (
    <div>
      <div className="page-intro">
        <div>
          <h2 className="page-title">第三步：模擬未來股市成長與重大花費</h2>
          <p className="page-subtitle">
            設定您的年齡時間軸、股市報酬假設（自動帶入投資老師的年化預估）以及未來準備的各項大額花費。
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onLoadSampleEvents}
          >
            <Sparkles size={14} />
            載入範例重大花費
          </button>
          {lifeEvents.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                handleCancelEdit();
                onClearEvents();
              }}
            >
              <RotateCcw size={14} />
              清空花費事件
            </button>
          )}
        </div>
      </div>

      {/* Simulation Parameters Card */}
      <section className="card panel-pad" style={{ marginBottom: '20px' }}>
        <div className="allocation-header" style={{ marginBottom: '14px' }}>
          <h3 className="card-title">
            <Sliders size={16} />
            年齡軸、股市報酬率與通膨參數
          </h3>
          <span className="net-worth-pill tabular">
            目前基準年化：<strong>{Number(activePreCagr).toFixed(2)}%</strong>
            （區間 ±{scenarioSpread}%）
          </span>
        </div>

        <div className="sim-params-grid">
          <div className="field">
            <label htmlFor="sim-current-age">目前年齡（歲）</label>
            <input
              id="sim-current-age"
              type="number"
              min="18"
              max="90"
              value={simConfig.currentAge}
              onChange={(e) =>
                onUpdateSimConfig({
                  currentAge: parseInt(e.target.value, 10) || 18,
                })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="sim-retire-age">預計退休年齡（歲）</label>
            <input
              id="sim-retire-age"
              type="number"
              min={simConfig.currentAge}
              max="95"
              value={simConfig.retirementAge}
              onChange={(e) =>
                onUpdateSimConfig({
                  retirementAge: parseInt(e.target.value, 10) || 60,
                })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="sim-target-age">模擬結束年齡（歲）</label>
            <input
              id="sim-target-age"
              type="number"
              min={simConfig.retirementAge}
              max="105"
              value={simConfig.targetAge}
              onChange={(e) =>
                onUpdateSimConfig({
                  targetAge: parseInt(e.target.value, 10) || 85,
                })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="sim-inflation">預估年通膨率 (%)</label>
            <input
              id="sim-inflation"
              type="number"
              step="0.1"
              min="0"
              max="15"
              value={simConfig.inflationRatePct}
              onChange={(e) =>
                onUpdateSimConfig({
                  inflationRatePct: parseFloat(e.target.value) || 0,
                })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="sim-savings-growth">每年儲蓄投入成長率 (%)</label>
            <input
              id="sim-savings-growth"
              type="number"
              step="0.5"
              min="-10"
              max="20"
              value={simConfig.savingsGrowthPct}
              onChange={(e) =>
                onUpdateSimConfig({
                  savingsGrowthPct: parseFloat(e.target.value) || 0,
                })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="sim-cash-interest">現金活存年利率 (%)</label>
            <input
              id="sim-cash-interest"
              type="number"
              step="0.1"
              min="0"
              max="10"
              value={simConfig.cashInterestPct}
              onChange={(e) =>
                onUpdateSimConfig({
                  cashInterestPct: parseFloat(e.target.value) || 0,
                })
              }
            />
          </div>
        </div>

        <div className="mc-config-box" style={{ marginTop: '14px' }}>
          <div className="allocation-header" style={{ marginBottom: '10px' }}>
            <div>
              <div className="sim-source-head" style={{ marginBottom: '2px' }}>
                <ShieldCheck size={15} />
                <strong>CLEC 資產配置與退休防禦</strong>
              </div>
              <p className="panel-desc">
                每年機械化再平衡；退休提領優先使用 00865B 空氣瓶，不足時才賣股票。
              </p>
            </div>
            <label className="toggle-pill">
              <input
                type="checkbox"
                checked={simConfig.clecEnabled !== false}
                onChange={(e) =>
                  onUpdateSimConfig({ clecEnabled: e.target.checked })
                }
              />
              啟用 CLEC
            </label>
          </div>

          {simConfig.clecEnabled !== false && (
            <>
              <div className="sim-params-grid" style={{ marginTop: '10px' }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="clec-mode">配置模式</label>
                  <select
                    id="clec-mode"
                    value={simConfig.clecMode || '433'}
                    onChange={(e) =>
                      onUpdateSimConfig({ clecMode: e.target.value })
                    }
                  >
                    <option value="433">
                      433：00662 40% / 00670L 30% / 00865B 30%
                    </option>
                    <option value="7030">
                      703：00662 70% / 00865B 30%
                    </option>
                  </select>
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="clec-return-baseline">00662 報酬基準</label>
                  <select
                    id="clec-return-baseline"
                    value={simConfig.clecReturnBaseline || 'recent'}
                    onChange={(e) =>
                      onUpdateSimConfig({ clecReturnBaseline: e.target.value })
                    }
                  >
                    <option value="recent">近 10 年：約 18.5%</option>
                    <option value="long">上市以來長期：約 14%</option>
                  </select>
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="clec-withdrawal">退休提領率上限 (%)</label>
                  <input
                    id="clec-withdrawal"
                    type="number"
                    step="0.1"
                    min="1"
                    max="3"
                    value={simConfig.clecWithdrawalRatePct ?? 2}
                    onChange={(e) =>
                      onUpdateSimConfig({
                        clecWithdrawalRatePct: Math.max(
                          1,
                          Math.min(3, parseFloat(e.target.value) || 2)
                        ),
                      })
                    }
                  />
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="clec-profit-sell">
                    00670L 獲利鎖定比例 (%)
                  </label>
                  <input
                    id="clec-profit-sell"
                    type="number"
                    step="5"
                    min="0"
                    max="100"
                    value={simConfig.clecRebalancePct ?? 30}
                    onChange={(e) =>
                      onUpdateSimConfig({
                        clecRebalancePct: Math.max(
                          0,
                          Math.min(100, parseFloat(e.target.value) || 0)
                        ),
                      })
                    }
                  />
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="clec-bear-dip">
                    空頭年逢低加碼比例（占總資產 %）
                  </label>
                  <input
                    id="clec-bear-dip"
                    type="number"
                    step="0.5"
                    min="0"
                    max="5"
                    value={simConfig.clecBearDipPct ?? 2}
                    onChange={(e) =>
                      onUpdateSimConfig({
                        clecBearDipPct: Math.max(
                          0,
                          Math.min(5, parseFloat(e.target.value) || 0)
                        ),
                      })
                    }
                  />
                </div>
              </div>

              <label className="checkbox-row" style={{ marginTop: '10px' }}>
                <input
                  type="checkbox"
                  checked={simConfig.clecStressTest !== false}
                  onChange={(e) =>
                    onUpdateSimConfig({ clecStressTest: e.target.checked })
                  }
                />
                <span>
                  啟用退休第一年極端空頭壓力測試（00662 －50%、00670L －70%、00865B －5%）
                </span>
              </label>
              <label className="checkbox-row" style={{ marginTop: '10px' }}>
                <input
                  type="checkbox"
                  checked={simConfig.clecQqiEnabled === true}
                  onChange={(e) =>
                    onUpdateSimConfig({ clecQqiEnabled: e.target.checked })
                  }
                />
                <span>
                  啟用 QQI 高現金流補充；保守配息估算：10%（資產不足年支出 15 倍時）
                </span>
              </label>
              {simConfig.clecQqiEnabled === true && (
                <div className="field" style={{ maxWidth: '240px', marginTop: '8px', marginBottom: 0 }}>
                  <label htmlFor="clec-qqi-yield">保守配息率觀察值 (%)</label>
                  <input
                    id="clec-qqi-yield"
                    type="number"
                    step="0.5"
                    min="0"
                    max="20"
                    value={simConfig.clecQqiYieldPct ?? 10}
                    onChange={(e) =>
                      onUpdateSimConfig({
                        clecQqiYieldPct: Math.max(
                          0,
                          Math.min(20, parseFloat(e.target.value) || 10)
                        ),
                      })
                    }
                  />
                </div>
              )}
            </>
          )}
        </div>

        {/* Market Return & Retirement Spending Source Cards */}
        <div className="sim-source-grid">
          <div className="sim-source-box">
            <div className="sim-source-head">
              <TrendingUp size={15} />
              <strong>股市預期年化報酬率來源</strong>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={simConfig.useStep1Cagr}
                onChange={(e) =>
                  onUpdateSimConfig({ useStep1Cagr: e.target.checked })
                }
              />
              <span>
                直接沿用第一步（老師／自訂加權）預期年化：
                <strong> {Number(effectiveStep1Cagr).toFixed(2)}%</strong>
                {mentorName ? `（${mentorName}）` : ''}
              </span>
            </label>

            {!simConfig.useStep1Cagr && (
              <div className="field" style={{ marginTop: '8px', marginBottom: 0 }}>
                <label htmlFor="custom-cagr">自訂模擬年化報酬率 (%)</label>
                <input
                  id="custom-cagr"
                  type="number"
                  step="0.5"
                  value={simConfig.customCagr}
                  onChange={(e) =>
                    onUpdateSimConfig({
                      customCagr: parseFloat(e.target.value) || 0,
                    })
                  }
                />
              </div>
            )}

            <label className="checkbox-row" style={{ marginTop: '10px' }}>
              <input
                type="checkbox"
                checked={simConfig.useSeparatePostRetirementCagr}
                onChange={(e) =>
                  onUpdateSimConfig({
                    useSeparatePostRetirementCagr: e.target.checked,
                  })
                }
              />
              <span>退休後轉為較穩健配置，年化改採：</span>
            </label>

            {simConfig.useSeparatePostRetirementCagr && (
              <div className="inline-mini-field">
                <input
                  type="number"
                  step="0.5"
                  value={simConfig.postRetirementCagr}
                  onChange={(e) =>
                    onUpdateSimConfig({
                      postRetirementCagr: parseFloat(e.target.value) || 0,
                    })
                  }
                  aria-label="退休後預期年化報酬率"
                />
                <span>%（{simConfig.retirementAge} 歲起適用）</span>
              </div>
            )}
          </div>

          <div className="sim-source-box">
            <div className="sim-source-head">
              <CalendarClock size={15} />
              <strong>退休前後現金流銜接</strong>
            </div>

            <div className="kpi-sub tabular" style={{ marginBottom: '8px' }}>
              退休前每年投入股市（來自第二步）：
              <strong style={{ color: 'var(--accent-primary)' }}>
                {' '}
                {formatTwd(annualInvestable)} / 年
              </strong>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={simConfig.useStep2RetirementExpense}
                onChange={(e) =>
                  onUpdateSimConfig({
                    useStep2RetirementExpense: e.target.checked,
                  })
                }
              />
              <span>
                退休後每年生活提領沿用第二步年支出：
                <strong> {formatTwd(annualExpenseFromStep2)} / 年</strong>
              </span>
            </label>

            {!simConfig.useStep2RetirementExpense && (
              <div className="field" style={{ marginTop: '8px', marginBottom: 0 }}>
                <label htmlFor="custom-retire-exp">
                  自訂退休後每年生活費（今日幣值 TWD）
                </label>
                <input
                  id="custom-retire-exp"
                  type="number"
                  step="10000"
                  min="0"
                  value={simConfig.customRetirementAnnualExpense}
                  onChange={(e) =>
                    onUpdateSimConfig({
                      customRetirementAnnualExpense:
                        Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                />
              </div>
            )}

            <div className="kpi-sub tabular" style={{ marginTop: '10px' }}>
              目前採用退休提領基準：{' '}
              <strong>{formatTwd(activeRetirementExpense)} / 年</strong>（隨通膨每年調整）
            </div>
          </div>
        </div>

        {/* Monte Carlo Volatility Controls */}
        {simConfig.clecEnabled === false && (
        <div className="mc-config-box">
          <div className="allocation-header" style={{ marginBottom: '10px' }}>
            <div>
              <div className="sim-source-head" style={{ marginBottom: '2px' }}>
                <Sliders size={15} />
                <strong>蒙地卡羅隨機波動模擬（Monte Carlo）</strong>
              </div>
              <p className="panel-desc">
                真實股市不會每年平滑上漲，而是大起大落。開啟後將以老師預期年化作為長期中位數基準，加入年化波動率進行數百次隨機路徑模擬，算出機率扇形區間與計畫成功率。
              </p>
            </div>

            <label className="toggle-pill">
              <input
                type="checkbox"
                checked={simConfig.enableMonteCarlo !== false}
                onChange={(e) =>
                  onUpdateSimConfig({ enableMonteCarlo: e.target.checked })
                }
              />
              啟用蒙地卡羅模擬
            </label>
          </div>

          {simConfig.enableMonteCarlo !== false && (
            <div className="sim-params-grid" style={{ marginTop: '12px' }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="mc-vol">
                  退休前年化波動率 σ (%)
                  <button
                    type="button"
                    className="inline-link-btn"
                    style={{ marginLeft: '8px', color: 'var(--accent-primary)', fontSize: '11px' }}
                    onClick={() =>
                      onUpdateSimConfig({ volatilityPct: suggestedVol })
                    }
                    title="依目前持股類別與槓桿 ETF 權重估算"
                  >
                    套用持股估算 ({suggestedVol}%)
                  </button>
                </label>
                <input
                  id="mc-vol"
                  type="number"
                  step="1"
                  min="0"
                  max="80"
                  value={simConfig.volatilityPct ?? 20}
                  onChange={(e) =>
                    onUpdateSimConfig({
                      volatilityPct: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                />
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="mc-post-vol">退休後年化波動率 σ (%)</label>
                <input
                  id="mc-post-vol"
                  type="number"
                  step="1"
                  min="0"
                  max="60"
                  value={simConfig.postRetirementVolatilityPct ?? 10}
                  onChange={(e) =>
                    onUpdateSimConfig({
                      postRetirementVolatilityPct: Math.max(
                        0,
                        parseFloat(e.target.value) || 0
                      ),
                    })
                  }
                />
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="mc-runs">模擬次數</label>
                <select
                  id="mc-runs"
                  value={simConfig.monteCarloRuns ?? 500}
                  onChange={(e) =>
                    onUpdateSimConfig({
                      monteCarloRuns: parseInt(e.target.value, 10) || 500,
                    })
                  }
                >
                  <option value={300}>300 次模擬</option>
                  <option value={500}>500 次模擬（推薦）</option>
                  <option value={1000}>1,000 次模擬</option>
                </select>
              </div>
            </div>
          )}
        </div>
        )}
        {simConfig.clecEnabled !== false && (
          <div className="info-banner" style={{ marginTop: '14px' }}>
            <ShieldCheck size={15} />
            <span>
              CLEC 模式已啟用；蒙地卡羅已停用，圖表改以機械再平衡、
              固定資產配置及退休第一年極端壓力情境呈現。
            </span>
          </div>
        )}
      </section>

      {/* Planned Major Expenses Workspace */}
      <div className="workspace-grid">
        {/* Left: Add / Edit Planned Expense */}
        <section className="card form-card" aria-label="新增或編輯未來花費事件">
          <div className="form-header">
            <h3 className="card-title">
              {editingId ? <Pencil size={16} /> : <Plus size={16} />}
              {editingId ? '編輯重大花費事件' : '新增準備的花費'}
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
            <div className="quick-chips" aria-label="常見人生花費範本">
              {QUICK_LIFE_EVENTS.map((tpl) => (
                <button
                  key={tpl.title}
                  type="button"
                  className="chip-btn"
                  onClick={() => handleQuickFill(tpl)}
                >
                  + {tpl.title}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="segmented-control" role="group" aria-label="花費型態">
              <button
                type="button"
                className={`seg-btn ${form.mode === 'once' ? 'active' : ''}`}
                onClick={() => handleFieldChange('mode', 'once')}
              >
                單次花費
              </button>
              <button
                type="button"
                className={`seg-btn ${form.mode === 'range' ? 'active' : ''}`}
                onClick={() => handleFieldChange('mode', 'range')}
              >
                多年連續花費
              </button>
            </div>

            <div className="field">
              <label htmlFor="ev-title">花費項目名稱 *</label>
              <input
                id="ev-title"
                type="text"
                placeholder="例如 買房頭期款、換車、子女教育"
                value={form.title}
                onChange={(e) => handleFieldChange('title', e.target.value)}
              />
              {errors.title && (
                <div className="field-error">{errors.title}</div>
              )}
            </div>

            <div className="form-row-2">
              <div className="field">
                <label htmlFor="ev-age">
                  {form.mode === 'range' ? '起始年齡 *' : '發生年齡 *'}
                </label>
                <input
                  id="ev-age"
                  type="number"
                  min="18"
                  max="105"
                  value={form.age}
                  onChange={(e) => handleFieldChange('age', e.target.value)}
                />
                {errors.age && <div className="field-error">{errors.age}</div>}
              </div>

              {form.mode === 'range' && (
                <div className="field">
                  <label htmlFor="ev-end-age">結束年齡 *</label>
                  <input
                    id="ev-end-age"
                    type="number"
                    min="18"
                    max="105"
                    value={form.endAge}
                    onChange={(e) =>
                      handleFieldChange('endAge', e.target.value)
                    }
                  />
                  {errors.endAge && (
                    <div className="field-error">{errors.endAge}</div>
                  )}
                </div>
              )}
            </div>

            <div className="field">
              <label htmlFor="ev-amount">
                {form.mode === 'range'
                  ? '每年花費金額（今日幣值 TWD）*'
                  : '預計花費金額（今日幣值 TWD）*'}
              </label>
              <input
                id="ev-amount"
                type="number"
                step="10000"
                min="0"
                placeholder="例如 2000000"
                value={form.amount}
                onChange={(e) => handleFieldChange('amount', e.target.value)}
              />
              {errors.amount && (
                <div className="field-error">{errors.amount}</div>
              )}
            </div>

            {form.mode === 'once' && (
              <div className="field">
                <label htmlFor="ev-payment-method">付款方式</label>
                <select
                  id="ev-payment-method"
                  value={form.paymentMethod}
                  onChange={(e) =>
                    handleFieldChange('paymentMethod', e.target.value)
                  }
                >
                  <option value="cash">現金一次付清</option>
                  <option value="credit">信用卡一次付清／信用卡支出</option>
                  <option value="installment">分期付款</option>
                  <option value="loan">貸款（本息攤還）</option>
                </select>

                {form.paymentMethod !== 'cash' && (
                  <div className="form-row-2" style={{ marginTop: '8px' }}>
                    {form.paymentMethod !== 'credit' && (
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label htmlFor="ev-down-payment">頭期款（今日幣值 TWD）</label>
                        <input
                          id="ev-down-payment"
                          type="number"
                          min="0"
                          step="10000"
                          value={form.downPayment}
                          onChange={(e) =>
                            handleFieldChange('downPayment', e.target.value)
                          }
                        />
                        {errors.downPayment && (
                          <div className="field-error">{errors.downPayment}</div>
                        )}
                      </div>
                    )}
                    {form.paymentMethod !== 'credit' && (
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label htmlFor="ev-term-years">還款年數</label>
                        <input
                          id="ev-term-years"
                          type="number"
                          min="1"
                          max="50"
                          value={form.termYears}
                          onChange={(e) =>
                            handleFieldChange('termYears', e.target.value)
                          }
                        />
                      </div>
                    )}
                    {form.paymentMethod === 'loan' && (
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label htmlFor="ev-interest">年利率 (%)</label>
                        <input
                          id="ev-interest"
                          type="number"
                          min="0"
                          max="30"
                          step="0.1"
                          value={form.annualInterestPct}
                          onChange={(e) =>
                            handleFieldChange('annualInterestPct', e.target.value)
                          }
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="field">
              <label htmlFor="ev-note">備註（選填）</label>
              <input
                id="ev-note"
                type="text"
                placeholder="例如 含裝潢與仲介費"
                value={form.note}
                onChange={(e) => handleFieldChange('note', e.target.value)}
              />
            </div>

            <div className="form-actions">
              <button type="submit" className="btn btn-primary">
                {editingId ? <Check size={15} /> : <Plus size={15} />}
                {editingId ? '儲存變更' : '加入花費事件'}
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

        {/* Right: Life Events Table */}
        <section className="card table-card" aria-label="未來重大花費清單">
          <div className="table-toolbar">
            <h3 className="card-title">
              <CalendarClock size={16} />
              預計未來花費清單（{sortedEvents.length}）
            </h3>
            <span className="kpi-sub tabular">
              今日幣值總計 <strong>{formatTwd(totalPlannedSpending)}</strong>
            </span>
          </div>

          {sortedEvents.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <CalendarClock size={24} />
              </div>
              <h3>尚未新增未來重大花費</h3>
              <p>
                若未來有買房、換車、結婚、旅遊或教育等大筆支出計畫，可在左側加入；系統會在資產與年齡摺線圖上扣除並標註。
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onLoadSampleEvents}
              >
                <Sparkles size={14} />
                載入範例重大花費
              </button>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="holdings-table">
                <thead>
                  <tr>
                    <th>發生年齡</th>
                    <th>花費項目</th>
                    <th>型態</th>
                    <th className="num">金額（今日幣值）</th>
                    <th className="num">合計總額</th>
                    <th className="num">操作</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {sortedEvents.map((ev) => {
                    const years =
                      ev.mode === 'range'
                        ? Math.max(1, Number(ev.endAge) - Number(ev.age) + 1)
                        : 1;
                    const total = (Number(ev.amount) || 0) * years;
                    return (
                      <tr
                        key={ev.id}
                        className={editingId === ev.id ? 'editing-row' : ''}
                      >
                        <td>
                          <strong>
                            {ev.mode === 'range'
                              ? `${ev.age}～${ev.endAge} 歲`
                              : `${ev.age} 歲`}
                          </strong>
                        </td>
                        <td>
                          <div className="ticker-cell">
                            <span className="ticker-symbol">{ev.title}</span>
                            {ev.note && (
                              <span className="ticker-name">{ev.note}</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="cat-pill">
                            {ev.mode === 'range'
                              ? `連續 ${years} 年`
                              : ev.paymentMethod === 'loan'
                              ? `貸款 ${ev.termYears || 1} 年`
                              : ev.paymentMethod === 'installment'
                              ? `分期 ${ev.termYears || 1} 年`
                              : ev.paymentMethod === 'credit'
                              ? '信用卡支出'
                              : '單次現金'}
                          </span>
                        </td>
                        <td className="num">
                          {formatTwd(ev.amount)}
                          {ev.mode === 'range' ? ' / 年' : ''}
                        </td>
                        <td className="num text-loss">
                          <strong>-{formatTwd(total)}</strong>
                        </td>
                        <td className="num">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={() => handleStartEdit(ev)}
                              title="編輯事件"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-ghost"
                              onClick={() => {
                                if (editingId === ev.id) handleCancelEdit();
                                onDeleteLifeEvent(ev.id);
                              }}
                              title="刪除事件"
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

      {/* Bottom Navigation */}
      <div className="card step-footer-bar">
        <button type="button" className="btn btn-secondary" onClick={onPrevStep}>
          <ArrowLeft size={15} />
          回到第二步：收入與支出
        </button>

        <div
          className="tabular"
          style={{ fontSize: '14px', color: 'var(--text-secondary)' }}
        >
          模擬區間：<strong>{simConfig.currentAge} 歲</strong> → 退休{' '}
          <strong>{simConfig.retirementAge} 歲</strong> →{' '}
          <strong>{simConfig.targetAge} 歲</strong>
        </div>

        <button type="button" className="btn btn-primary" onClick={onNextStep}>
          查看第四步：資產 × 年齡摺線圖
          <ArrowRight size={15} />
        </button>
      </div>
    </div>
  );
}
