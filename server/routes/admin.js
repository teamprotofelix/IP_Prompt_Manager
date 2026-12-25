import { Router } from 'express';
import { getDb } from '../config/database.js';
import { requireAdmin } from '../middleware/auth.js';

const router = Router();

// List all users
router.get('/users', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const users = db.prepare(
      'SELECT id, username, email, role, status, created_at, updated_at FROM users ORDER BY created_at DESC'
    ).all();
    res.json({ users });
  } catch (err) {
    console.error('List users error:', err);
    res.status(500).json({ error: '사용자 목록 조회 중 오류가 발생했습니다.' });
  }
});

// Approve user
router.put('/users/:id/approve', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const user = db.prepare('SELECT id, username FROM users WHERE id = ?').get(req.params.id);
    if (!user) {
      return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    }

    db.prepare('UPDATE users SET status = ?, updated_at = datetime("now") WHERE id = ?').run('active', req.params.id);
    res.json({ message: `'${user.username}' 사용자가 승인되었습니다.` });
  } catch (err) {
    console.error('Approve error:', err);
    res.status(500).json({ error: '승인 처리 중 오류가 발생했습니다.' });
  }
});

// Reject user
router.put('/users/:id/reject', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const user = db.prepare('SELECT id, username FROM users WHERE id = ?').get(req.params.id);
    if (!user) {
      return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    }

    db.prepare('UPDATE users SET status = ?, updated_at = datetime("now") WHERE id = ?').run('rejected', req.params.id);
    res.json({ message: `'${user.username}' 사용자가 거부되었습니다.` });
  } catch (err) {
    console.error('Reject error:', err);
    res.status(500).json({ error: '거부 처리 중 오류가 발생했습니다.' });
  }
});

// Change user role
router.put('/users/:id/role', requireAdmin, (req, res) => {
  try {
    const { role } = req.body;
    if (!role || !['user', 'admin'].includes(role)) {
      return res.status(400).json({ error: '유효하지 않은 역할입니다.' });
    }

    const db = getDb();
    const user = db.prepare('SELECT id, username FROM users WHERE id = ?').get(req.params.id);
    if (!user) {
      return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    }

    db.prepare('UPDATE users SET role = ?, updated_at = datetime("now") WHERE id = ?').run(role, req.params.id);
    res.json({ message: `'${user.username}'의 역할이 '${role}'(으)로 변경되었습니다.` });
  } catch (err) {
    console.error('Role change error:', err);
    res.status(500).json({ error: '역할 변경 중 오류가 발생했습니다.' });
  }
});

// Delete user
router.delete('/users/:id', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const user = db.prepare('SELECT id, username FROM users WHERE id = ?').get(req.params.id);
    if (!user) {
      return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    }

    db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
    res.json({ message: `'${user.username}' 사용자가 삭제되었습니다.` });
  } catch (err) {
    console.error('Delete user error:', err);
    res.status(500).json({ error: '사용자 삭제 중 오류가 발생했습니다.' });
  }
});

export default router;
