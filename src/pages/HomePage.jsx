import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { CATEGORIES } from '../constants/categories';

export default function HomePage() {
  const { user } = useAuth();

  const modules = [
    { icon: '✏️', title: '프롬프트 워크스페이스', desc: '특실심사 프롬프트를 카테고리별로 작성·버전 관리하세요.', link: '/workspace' },
    { icon: '🚀', title: 'RAG 강화', desc: '심사 지식 문서를 주입해 프롬프트 품질을 한 단계 높이세요.', link: '/ragenhancer' },
    { icon: '📊', title: '프롬프트 평가', desc: '특실 심사 관점 5가지 기준으로 평가하고 개선 피드백을 받으세요.', link: '/manager' },
    { icon: '🧪', title: '실험실 & A/B 테스트', desc: '여러 프롬프트 버전을 비교해 심사에 더 잘 맞는 버전을 찾으세요.', link: '/experiment' },
    { icon: '🔄', title: '자동 최적화', desc: 'AI가 평가→개선을 반복해 특실 심사 적합 프롬프트를 발굴합니다.', link: '/optimizer' },
  ];

  return (
    <div className="home-page">
      <section className="hero">
        <motion.div
          className="hero-content"
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.2, ease: 'easeOut', delay: 0.3 }}
        >
          <p className="hero-badge">특실 심사 전용</p>
          <h1 className="hero-title gradient-text">
            특실심사-PromptManager
          </h1>
          <p className="hero-subtitle">
            특실 심사에 잘 작동하는 프롬프트를 관리·발굴하여<br />
            심사 품질을 체계적으로 향상시키는 플랫폼입니다.
          </p>
          <div className="hero-actions">
            {user ? (
              <Link to="/dashboard" className="btn btn-primary">대시보드로 이동</Link>
            ) : (
              <>
                <Link to="/register" className="btn btn-primary">가입하기</Link>
                <Link to="/login" className="btn btn-secondary">로그인</Link>
              </>
            )}
          </div>
        </motion.div>

        <motion.div
          className="scroll-indicator"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.5 }}
        >
          <span className="scroll-arrow">↓</span>
          <span className="scroll-text">스크롤하여 더 알아보기</span>
        </motion.div>
      </section>

      {/* Categories */}
      <section className="modules-section categories-section">
        <div className="section-inner">
          <motion.h2
            className="section-title"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-100px' }}
            transition={{ duration: 0.8 }}
          >
            3대 심사 카테고리
          </motion.h2>
          <motion.p
            className="section-subtitle"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-100px' }}
            transition={{ duration: 0.8, delay: 0.1 }}
          >
            특실 심사 실무에 맞춘 프롬프트 분류
          </motion.p>

          <div className="modules-grid categories-grid">
            {CATEGORIES.map((cat, i) => (
              <motion.div
                key={cat.id}
                className="module-card glass-card"
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-100px' }}
                transition={{ duration: 0.6, delay: i * 0.1 }}
                whileHover={{ scale: 1.02, y: -4 }}
                style={{ borderTop: `3px solid ${cat.color}` }}
              >
                <span className="module-icon">{cat.icon}</span>
                <h3 className="module-title">{cat.label}</h3>
                <p className="module-desc">{cat.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Modules */}
      <section className="modules-section">
        <div className="section-inner">
          <motion.h2
            className="section-title"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-100px' }}
            transition={{ duration: 0.8 }}
          >
            핵심 모듈
          </motion.h2>
          <motion.p
            className="section-subtitle"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-100px' }}
            transition={{ duration: 0.8, delay: 0.1 }}
          >
            생성 → 강화 → 평가 → 실험 → 최적화 전 과정
          </motion.p>

          <div className="modules-grid">
            {modules.map((mod, i) => (
              <motion.div
                key={mod.title}
                className="module-card glass-card"
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-100px' }}
                transition={{ duration: 0.6, delay: i * 0.1 }}
                whileHover={{ scale: 1.02, y: -4 }}
              >
                <span className="module-icon">{mod.icon}</span>
                <h3 className="module-title">{mod.title}</h3>
                <p className="module-desc">{mod.desc}</p>
                {user && (
                  <Link to={mod.link} className="btn btn-secondary" style={{ marginTop: '16px', fontSize: '0.85rem', padding: '8px 20px' }}>
                    시작하기 →
                  </Link>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      <style>{`
        .hero {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: 120px 24px 80px;
          position: relative;
        }
        .hero-content {
          max-width: 820px;
          z-index: 1;
        }
        .hero-badge {
          display: inline-block;
          padding: 6px 16px;
          border-radius: 999px;
          border: 1px solid var(--glass-border);
          background: var(--glass-bg);
          color: var(--accent-gold-light);
          font-size: 0.85rem;
          font-weight: 500;
          margin-bottom: 1.25rem;
        }
        .hero-title {
          font-family: var(--font-title);
          font-size: clamp(2.4rem, 5.5vw, 4.2rem);
          font-weight: 900;
          margin-bottom: 1.5rem;
          line-height: 1.25;
        }
        .hero-subtitle {
          font-size: clamp(1rem, 1.5vw, 1.2rem);
          color: var(--text-secondary);
          margin-bottom: 2.5rem;
          line-height: 1.8;
        }
        .hero-actions {
          display: flex;
          gap: 16px;
          justify-content: center;
          flex-wrap: wrap;
        }
        .scroll-indicator {
          position: absolute;
          bottom: 40px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
        }
        .scroll-arrow {
          font-size: 1.5rem;
          animation: float 2s ease-in-out infinite;
          color: var(--accent-gold-light);
        }
        .scroll-text {
          font-size: 0.8rem;
          color: var(--text-dim);
        }
        .modules-section {
          min-height: auto;
          padding: 80px 24px 100px;
          display: flex;
          justify-content: center;
        }
        .categories-section {
          padding-bottom: 40px;
        }
        .modules-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
          gap: 24px;
          max-width: 1200px;
        }
        .categories-grid {
          grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
        }
        .module-card {
          padding: 32px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
        }
        .module-icon {
          font-size: 2.5rem;
          margin-bottom: 16px;
        }
        .module-title {
          font-family: var(--font-title);
          font-size: 1.3rem;
          margin-bottom: 8px;
          color: var(--text-primary);
        }
        .module-desc {
          font-size: 0.95rem;
          color: var(--text-secondary);
          line-height: 1.6;
        }
      `}</style>
    </div>
  );
}
