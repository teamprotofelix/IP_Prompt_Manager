import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../common/Toast';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ username: '', email: '', password: '', adminKey: '' });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await register(form);
      if (result.autoLogin) {
        toast.success('관리자 계정이 생성되었습니다!');
        navigate('/dashboard');
      } else {
        toast.info(result.message || '관리자 승인 후 로그인이 가능합니다.');
        navigate('/login');
      }
    } catch (err) {
      toast.error(err.message || '회원가입에 실패했습니다.');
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
        <h1 className="auth-title gradient-text">회원가입</h1>
        <p className="auth-subtitle">AI 프롬프트 엔지니어링의 시작</p>

        <form onSubmit={handleSubmit}>
          <label className="form-label">사용자명</label>
          <input
            className="form-input"
            type="text"
            value={form.username}
            onChange={e => setForm({ ...form, username: e.target.value })}
            placeholder="사용자명 (3자 이상)"
            required
            minLength={3}
            autoFocus
          />

          <label className="form-label" style={{ marginTop: '16px' }}>이메일</label>
          <input
            className="form-input"
            type="email"
            value={form.email}
            onChange={e => setForm({ ...form, email: e.target.value })}
            placeholder="이메일 주소"
            required
          />

          <label className="form-label" style={{ marginTop: '16px' }}>비밀번호</label>
          <input
            className="form-input"
            type="password"
            value={form.password}
            onChange={e => setForm({ ...form, password: e.target.value })}
            placeholder="비밀번호 (6자 이상)"
            required
            minLength={6}
          />

          <label className="form-label" style={{ marginTop: '16px' }}>관리자 설정 키 (선택사항)</label>
          <input
            className="form-input"
            type="text"
            value={form.adminKey}
            onChange={e => setForm({ ...form, adminKey: e.target.value })}
            placeholder="관리자 키가 있으면 입력하세요"
          />

          <button
            className="btn btn-primary"
            type="submit"
            disabled={loading}
            style={{ width: '100%', marginTop: '24px' }}
          >
            {loading ? '가입 중...' : '회원가입'}
          </button>
        </form>

        <p className="auth-link">
          이미 계정이 있으신가요? <Link to="/login">로그인</Link>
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
