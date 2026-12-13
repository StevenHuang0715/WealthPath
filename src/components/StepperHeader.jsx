import React, { useRef } from 'react';
import { TrendingUp, Download, Upload } from 'lucide-react';

export const STEPS = [
  { id: 1, title: '目前持股', desc: '建立台美股部位清單', ready: true },
  { id: 2, title: '收入與支出', desc: '每月現金流與儲蓄率', ready: true },
  { id: 3, title: '未來模擬參數', desc: '股市報酬與重大花費', ready: true },
  { id: 4, title: '資產 × 年齡圖', desc: '長期淨資產趨勢摺線', ready: true },
];

export default function StepperHeader({
  activeStep,
  onSelectStep,
  usdToTwd,
  onChangeUsdToTwd,
  holdingsCount,
  onExportJson,
  onImportJson,
}) {
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onImportJson(file);
    e.target.value = '';
  };

  return (
    <header className="top-header">
      <div className="header-inner">
        <div className="brand-group">
          <div className="brand-logo" aria-hidden="true">
            <TrendingUp size={20} />
          </div>
          <div>
            <h1 className="brand-title">WealthPath</h1>
            <p className="brand-subtitle">個人財務檢視與資產年齡模擬系統</p>
          </div>
        </div>

        <div className="header-tools">
          <label className="fx-pill" title="用於將美股部位換算為新台幣總資產">
            <span>1 USD =</span>
            <input
              className="fx-input"
              type="number"
              min="1"
              step="0.1"
              value={usdToTwd}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (!Number.isNaN(val) && val > 0) {
                  onChangeUsdToTwd(val);
                }
              }}
              aria-label="美元對台幣匯率"
            />
            <span>TWD</span>
          </label>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={onExportJson}
            disabled={holdingsCount === 0}
            title="將目前資料匯出為 JSON 備份"
          >
            <Download size={14} />
            匯出
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileInputRef.current?.click()}
            title="從 JSON 備份檔匯入資料"
          >
            <Upload size={14} />
            匯入
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
        </div>
      </div>

      <nav className="stepper-bar" aria-label="專案流程步驟">
        <div className="stepper-inner">
          {STEPS.map((step) => {
            const isActive = activeStep === step.id;
            return (
              <button
                key={step.id}
                type="button"
                className={`step-btn ${isActive ? 'active' : ''}`}
                onClick={() => onSelectStep(step.id)}
              >
                <span className="step-num">{step.id}</span>
                <span className="step-meta">
                  <div className="step-label">{step.title}</div>
                  <div className="step-desc">{step.desc}</div>
                </span>
                <span className="step-badge">
                  {isActive ? '進行中' : '可用'}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
