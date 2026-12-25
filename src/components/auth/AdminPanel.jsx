import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useToast } from '../common/Toast';
import { adminApi } from '../../lib/api';

export default function AdminPanel() {
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { loadUsers(); }, []);

  async function loadUsers() {
    try {
      const data = await adminApi.listUsers();
      setUsers(data.users || []);
    } catch (err) { toast.error('사용자 목록을 불러오지 못했습니다.'); }
    finally { setLoading(false); }
  }

  async function handleAction(id, action) {
    try {
      if (action === 'approve') await adminApi.approveUser(id);
      else if (action === 'reject') await adminApi.rejectUser(id);
      else if (action === 'delete') await adminApi.deleteUser(id);
      else if (action === 'toggleRole') {
        const user = users.find(u => u.id === id);
        await adminApi.changeRole(id, user.role === 'admin' ? 'user' : 'admin');
      }
      toast.success('처리되었습니다.');
      loadUsers();
    } catch (err) {
      toast.error(err.message || '처리에 실패했습니다.');
    }
  }

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '100px 24px 60px' }}>
      <motion.h1 className="section-title" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
        👑 관리자 패널
      </motion.h1>

      <div className="glass-card" style={{ padding: '24px', marginTop: '32px', overflowX: 'auto' }}>
        {loading ? (
          <p style={{ textAlign: 'center', color: 'var(--text-dim)', padding: '40px' }}>로딩 중...</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--glass-border)' }}>
                <th style={thStyle}>ID</th>
                <th style={thStyle}>사용자명</th>
                <th style={thStyle}>이메일</th>
                <th style={thStyle}>역할</th>
                <th style={thStyle}>상태</th>
                <th style={thStyle}>가입일</th>
                <th style={thStyle}>관리</th>
              </tr>
            </thead>
            <tbody>
              {users.map(user => (
                <tr key={user.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                  <td style={tdStyle}>{user.id}</td>
                  <td style={tdStyle}><strong>{user.username}</strong></td>
                  <td style={tdStyle}>{user.email}</td>
                  <td style={tdStyle}>
                    <span style={{
                      padding: '2px 8px', borderRadius: '4px', fontSize: '0.8rem',
                      background: user.role === 'admin' ? 'rgba(212,165,116,0.2)' : 'rgba(255,255,255,0.05)',
                      color: user.role === 'admin' ? 'var(--accent-gold-light)' : 'var(--text-secondary)',
                    }}>{user.role}</span>
                  </td>
                  <td style={tdStyle}>
                    <span style={{
                      padding: '2px 8px', borderRadius: '4px', fontSize: '0.8rem',
                      background: user.status === 'active' ? 'rgba(102,187,106,0.2)' : user.status === 'pending' ? 'rgba(255,167,38,0.2)' : 'rgba(239,83,80,0.2)',
                      color: user.status === 'active' ? 'var(--color-success)' : user.status === 'pending' ? 'var(--color-warning)' : 'var(--color-error)',
                    }}>{user.status}</span>
                  </td>
                  <td style={tdStyle}>{new Date(user.created_at).toLocaleDateString()}</td>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      {user.status === 'pending' && (
                        <>
                          <button className="btn btn-primary" style={{ padding: '4px 10px', fontSize: '0.75rem' }} onClick={() => handleAction(user.id, 'approve')}>승인</button>
                          <button className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: '0.75rem', color: 'var(--color-error)' }} onClick={() => handleAction(user.id, 'reject')}>거부</button>
                        </>
                      )}
                      <button className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: '0.75rem' }} onClick={() => handleAction(user.id, 'toggleRole')}>
                        {user.role === 'admin' ? '강등' : '승격'}
                      </button>
                      <button className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: '0.75rem', color: 'var(--color-error)' }} onClick={() => {
                        if (confirm(`'${user.username}' 사용자를 삭제하시겠습니까?`)) handleAction(user.id, 'delete');
                      }}>삭제</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const thStyle = { textAlign: 'left', padding: '12px 16px', color: 'var(--text-dim)', fontSize: '0.8rem', fontWeight: 500, textTransform: 'uppercase' };
const tdStyle = { padding: '12px 16px', color: 'var(--text-secondary)' };
