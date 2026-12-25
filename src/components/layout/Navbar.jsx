import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { motion } from 'framer-motion';

export default function Navbar() {
  const { user, loading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navClass = `navbar${scrolled ? ' scrolled' : ''}`;

  return (
    <motion.nav
      className={navClass}
      initial={{ y: -80 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.6, ease: 'easeOut' }}
    >
      <div className="navbar-inner">
        <Link to="/" className="navbar-logo">
          <span className="logo-text gradient-text">특실심사-PM</span>
        </Link>

        <div className={`navbar-links ${menuOpen ? 'open' : ''}`}>
          {!loading && user && (
            <>
              <Link to="/dashboard" onClick={() => setMenuOpen(false)}>대시보드</Link>
              <Link to="/workspace" onClick={() => setMenuOpen(false)}>워크스페이스</Link>
              <Link to="/ragenhancer" onClick={() => setMenuOpen(false)}>RAG 강화</Link>
              <Link to="/manager" onClick={() => setMenuOpen(false)}>프롬프트 평가</Link>
              <Link to="/experiment" onClick={() => setMenuOpen(false)}>실험실</Link>
              <Link to="/optimizer" onClick={() => setMenuOpen(false)}>최적화</Link>
              {user.role === 'admin' && (
                <Link to="/admin" onClick={() => setMenuOpen(false)}>관리자</Link>
              )}
            </>
          )}
        </div>

        <div className="navbar-actions">
          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            title={theme === 'dark' ? '라이트 모드' : '다크 모드'}
            aria-label="테마 전환"
          >
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          {loading ? (
            <div className="navbar-loader"></div>
          ) : user ? (
            <>
              <span className="navbar-user">{user.username}</span>
              <button className="btn btn-ghost" onClick={handleLogout}>로그아웃</button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost">로그인</Link>
              <Link to="/register" className="btn btn-primary">시작하기</Link>
            </>
          )}
          <button
            className="navbar-hamburger"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? '✕' : '☰'}
          </button>
        </div>
      </div>

      <style>{`
        .navbar {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          z-index: 100;
          padding: 16px 0;
          transition: all 0.3s ease;
        }
        .navbar.scrolled {
          background: var(--navbar-scrolled);
          backdrop-filter: blur(20px);
          border-bottom: 1px solid var(--glass-border);
          box-shadow: 0 4px 30px rgba(0,0,0,0.15);
        }
        .navbar-inner {
          max-width: 1300px;
          margin: 0 auto;
          padding: 0 24px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .navbar-logo { text-decoration: none; }
        .logo-text {
          font-family: var(--font-title);
          font-size: 1.25rem;
          font-weight: 700;
        }
        .navbar-links {
          display: flex;
          gap: 4px;
          align-items: center;
        }
        .navbar-links a {
          color: var(--text-secondary);
          text-decoration: none;
          font-size: 0.88rem;
          padding: 8px 12px;
          border-radius: var(--radius-sm);
          transition: all var(--transition);
        }
        .navbar-links a:hover {
          color: var(--text-primary);
          background: var(--glass-hover);
        }
        .navbar-actions {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .theme-toggle {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          border: 1px solid var(--glass-border);
          background: var(--glass-bg);
          cursor: pointer;
          font-size: 1.1rem;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all var(--transition);
        }
        .theme-toggle:hover {
          background: var(--glass-hover);
          border-color: var(--accent-gold);
          transform: scale(1.05);
        }
        .navbar-user {
          color: var(--accent-gold-light);
          font-size: 0.9rem;
          font-weight: 500;
        }
        .navbar-loader {
          width: 24px; height: 24px;
          border: 2px solid var(--glass-border);
          border-top-color: var(--accent-gold);
          border-radius: 50%;
          animation: spin 0.6s linear infinite;
        }
        .navbar-hamburger {
          display: none;
          background: none;
          border: none;
          color: var(--text-primary);
          font-size: 1.5rem;
          cursor: pointer;
          padding: 4px 8px;
        }
        @media (max-width: 1024px) {
          .navbar-links {
            position: fixed;
            top: 0; left: 0; right: 0; bottom: 0;
            background: var(--bg-deep);
            flex-direction: column;
            justify-content: center;
            gap: 4px;
            transform: translateX(100%);
            transition: transform 0.3s ease;
            z-index: 99;
          }
          .navbar-links.open { transform: translateX(0); }
          .navbar-links a { font-size: 1.2rem; padding: 16px 24px; }
          .navbar-hamburger { display: block; z-index: 101; }
        }
      `}</style>
    </motion.nav>
  );
}
