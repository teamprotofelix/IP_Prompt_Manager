import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';
import LoginPage from './components/auth/LoginPage';
import RegisterPage from './components/auth/RegisterPage';
import AdminPanel from './components/auth/AdminPanel';
import HomePage from './pages/HomePage';
import DashboardPage from './pages/DashboardPage';
import WorkspacePage from './pages/WorkspacePage';
import RAGEnhancerPage from './pages/RAGEnhancerPage';
import ManagerPage from './pages/ManagerPage';
import ExperimentPage from './pages/ExperimentPage';
import OptiPromptPage from './pages/OptiPromptPage';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './components/common/Toast';

function ProtectedRoute({ children, requireAdmin = false }) {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div className="navbar-loader" style={{ width: 40, height: 40 }} /></div>;
  if (!user) return <Navigate to="/login" />;
  if (requireAdmin && user.role !== 'admin') return <Navigate to="/dashboard" />;
  return children;
}

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <div className="app-root">
            <Navbar />
            <main className="main-content">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
                <Route path="/workspace" element={<ProtectedRoute><WorkspacePage /></ProtectedRoute>} />
                <Route path="/ragenhancer" element={<ProtectedRoute><RAGEnhancerPage /></ProtectedRoute>} />
                <Route path="/manager" element={<ProtectedRoute><ManagerPage /></ProtectedRoute>} />
                <Route path="/experiment" element={<ProtectedRoute><ExperimentPage /></ProtectedRoute>} />
                <Route path="/optimizer" element={<ProtectedRoute><OptiPromptPage /></ProtectedRoute>} />
                <Route path="/admin" element={<ProtectedRoute requireAdmin><AdminPanel /></ProtectedRoute>} />
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
            </main>
            <Footer />
          </div>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
