import React from 'react';
import { motion } from 'framer-motion';

/**
 * Agent 단계 파이프라인 UI
 * @param {{ id: string, label: string, desc?: string, icon?: string }[]} steps
 * @param {string} activeId - 현재 진행 중 단계
 * @param {string[]} doneIds - 완료된 단계
 * @param {Record<string, string>} [logs] - 단계별 상세 로그
 * @param {string} [title]
 */
export default function AgentPipeline({
  steps = [],
  activeId = null,
  doneIds = [],
  logs = {},
  title = '🤖 Agent 작업 파이프라인',
}) {
  return (
    <div className="agent-pipeline glass-card">
      <div className="agent-pipeline-header">
        <h3>{title}</h3>
        {activeId && (
          <span className="agent-live">
            <span className="agent-pulse" /> 실행 중
          </span>
        )}
      </div>

      <div className="agent-steps">
        {steps.map((step, i) => {
          const done = doneIds.includes(step.id);
          const active = activeId === step.id;
          const pending = !done && !active;
          return (
            <motion.div
              key={step.id}
              className={`agent-step ${done ? 'done' : ''} ${active ? 'active' : ''} ${pending ? 'pending' : ''}`}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.06 }}
            >
              <div className="agent-step-rail">
                <div className="agent-step-dot">
                  {done ? '✓' : active ? (step.icon || '◉') : i + 1}
                </div>
                {i < steps.length - 1 && <div className="agent-step-line" />}
              </div>
              <div className="agent-step-body">
                <div className="agent-step-title">
                  {step.icon && <span className="agent-step-icon">{step.icon}</span>}
                  {step.label}
                  {active && <span className="agent-badge">진행</span>}
                  {done && <span className="agent-badge done">완료</span>}
                </div>
                {step.desc && <p className="agent-step-desc">{step.desc}</p>}
                {(active || done) && logs[step.id] && (
                  <pre className="agent-step-log">{logs[step.id]}</pre>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      <style>{`
        .agent-pipeline { padding: 20px 22px; }
        .agent-pipeline-header {
          display: flex; justify-content: space-between; align-items: center;
          margin-bottom: 16px; gap: 12px;
        }
        .agent-pipeline-header h3 { font-size: 1.05rem; margin: 0; }
        .agent-live {
          display: inline-flex; align-items: center; gap: 8px;
          font-size: 0.8rem; color: var(--accent-gold-light);
          padding: 4px 10px; border-radius: 999px;
          background: rgba(212,165,116,0.12); border: 1px solid rgba(212,165,116,0.25);
        }
        .agent-pulse {
          width: 8px; height: 8px; border-radius: 50%;
          background: var(--accent-gold);
          box-shadow: 0 0 0 0 rgba(212,165,116,0.6);
          animation: agentPulse 1.4s infinite;
        }
        @keyframes agentPulse {
          0% { box-shadow: 0 0 0 0 rgba(212,165,116,0.55); }
          70% { box-shadow: 0 0 0 10px rgba(212,165,116,0); }
          100% { box-shadow: 0 0 0 0 rgba(212,165,116,0); }
        }
        .agent-steps { display: flex; flex-direction: column; }
        .agent-step { display: flex; gap: 12px; min-height: 56px; }
        .agent-step-rail { display: flex; flex-direction: column; align-items: center; width: 28px; flex-shrink: 0; }
        .agent-step-dot {
          width: 28px; height: 28px; border-radius: 50%;
          display: flex; align-items: center; justify-content: center;
          font-size: 0.75rem; font-weight: 700;
          border: 1px solid var(--glass-border);
          background: rgba(255,255,255,0.04);
          color: var(--text-dim);
        }
        .agent-step.active .agent-step-dot {
          border-color: var(--accent-gold);
          color: var(--accent-gold-light);
          background: rgba(212,165,116,0.15);
          box-shadow: 0 0 16px rgba(212,165,116,0.25);
        }
        .agent-step.done .agent-step-dot {
          border-color: rgba(102,187,106,0.6);
          background: rgba(102,187,106,0.15);
          color: #81c784;
        }
        .agent-step-line {
          flex: 1; width: 2px; min-height: 18px;
          background: linear-gradient(180deg, rgba(255,255,255,0.12), rgba(255,255,255,0.04));
          margin: 4px 0;
        }
        .agent-step.done .agent-step-line { background: rgba(102,187,106,0.35); }
        .agent-step-body { flex: 1; padding-bottom: 14px; min-width: 0; }
        .agent-step-title {
          display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
          font-weight: 600; font-size: 0.92rem; color: var(--text-primary);
        }
        .agent-step.pending .agent-step-title { color: var(--text-dim); }
        .agent-step-icon { font-size: 0.95rem; }
        .agent-badge {
          font-size: 0.7rem; font-weight: 600;
          padding: 2px 8px; border-radius: 999px;
          background: rgba(212,165,116,0.15); color: var(--accent-gold-light);
        }
        .agent-badge.done { background: rgba(102,187,106,0.15); color: #81c784; }
        .agent-step-desc {
          margin: 4px 0 0; font-size: 0.8rem; color: var(--text-secondary); line-height: 1.45;
        }
        .agent-step-log {
          margin-top: 8px; padding: 10px 12px; border-radius: 8px;
          background: rgba(0,0,0,0.22); border: 1px solid var(--glass-border);
          font-family: var(--font-mono); font-size: 0.78rem; line-height: 1.55;
          color: var(--text-secondary); white-space: pre-wrap; max-height: 140px; overflow: auto;
        }
      `}</style>
    </div>
  );
}

/** 단계 진행 헬퍼: 순차 done 처리 */
export function advancePipeline(steps, currentIndex) {
  if (currentIndex == null || currentIndex < 0) {
    return { doneIds: [], activeId: null };
  }
  const doneIds = steps.slice(0, currentIndex).map((s) => s.id);
  const activeId = steps[currentIndex]?.id || null;
  return { doneIds, activeId };
}
