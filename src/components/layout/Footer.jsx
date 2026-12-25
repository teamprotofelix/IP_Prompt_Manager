import React from 'react';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <p className="footer-text">
          특실심사-PromptManager v1.0
        </p>
        <p className="footer-sub">
          기재불비 · 신규성/진보성 · 고객지향성 프롬프트 관리 플랫폼
        </p>
      </div>
      <style>{`
        .footer {
          padding: 32px 24px;
          border-top: 1px solid var(--glass-border);
          background: var(--footer-bg);
          backdrop-filter: blur(10px);
        }
        .footer-inner {
          max-width: 1200px;
          margin: 0 auto;
          text-align: center;
        }
        .footer-text {
          color: var(--text-secondary);
          font-size: 0.9rem;
          margin-bottom: 4px;
        }
        .footer-sub {
          color: var(--text-dim);
          font-size: 0.8rem;
        }
      `}</style>
    </footer>
  );
}
