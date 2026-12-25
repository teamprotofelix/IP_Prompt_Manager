import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../common/Toast';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ username: '', password: '' });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await login(form);
      toast.success('로그인되었습니다!');
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.message || '로그인에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <motion.div
        className="auth-card glass-card"
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
      >
        <h1 className="auth-title gradient-text">로그인</h1>
        <p className="auth-subtitle">PromptManager에 오신 것을 환영합니다</p>

        <form onSubmit={handleSubmit}>
          <label className="form-label">사용자명</label>
          <input
            className="form-input"
            type="text"
            value={form.username}
            onChange={e => setForm({ ...form, username: e.target.value })}
            placeholder="사용자명을 입력하세요"
            required
            autoFocus
          />

          <label className="form-label" style={{ marginTop: '16px' }}>비밀번호</label>
          <input
            className="form-input"
            type="password"
            value={form.password}
            onChange={e => setForm({ ...form, password: e.target.value })}
            placeholder="비밀번호를 입력하세요"
            required
          />

          <button
            className="btn btn-primary"
            type="submit"
            disabled={loading}
            style={{ width: '100%', marginTop: '24px' }}
          >
            {loading ? '로그인 중...' : '로그인'}
          </button>
        </form>

        <p className="auth-link">
          계정이 없으신가요? <Link to="/register">회원가입</Link>
        </p>
      </motion.div>

      <style>{`
        .auth-page {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 100px 24px 60px;
        }
        .auth-card {
          width: 100%;
          max-width: 420px;
          padding: 48px 40px;
        }
        .auth-title {
          font-family: var(--font-title);
          font-size: 2rem;
          text-align: center;
          margin-bottom: 8px;
        }
        .auth-subtitle {
          text-align: center;
          color: var(--text-secondary);
          margin-bottom: 32px;
          font-size: 0.95rem;
        }
        .auth-link {
          text-align: center;
          margin-top: 24px;
          font-size: 0.9rem;
          color: var(--text-dim);
        }
        .auth-link a {
          color: var(--accent-gold-light);
          text-decoration: none;
        }
        .auth-link a:hover { text-decoration: underline; }
      `}</style>
    </div>
  );
}
