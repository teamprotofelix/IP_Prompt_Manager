import { Router } from 'express';
import { getDb } from '../config/database.js';
import { hashPassword, verifyPassword, signToken, verifyToken, setAuthCookie, clearAuthCookie } from '../services/auth-service.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// Register
router.post('/register', async (req, res) => {
  try {
    const { username, email, password, adminKey } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ error: '모든 필드를 입력해주세요.' });
    }

    if (username.length < 3) {
      return res.status(400).json({ error: '사용자명은 3자 이상이어야 합니다.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: '비밀번호는 6자 이상이어야 합니다.' });
    }

    const db = getDb();

    // Check duplicates
    const existing = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
    if (existing) {
      return res.status(409).json({ error: '이미 존재하는 사용자명 또는 이메일입니다.' });
    }

    // Determine role/status (demo seed 계정은 최초 관리자 판정에서 제외)
    const ADMIN_KEY = process.env.ADMIN_SETUP_KEY;
    const isFirstUser =
      db.prepare("SELECT COUNT(*) as cnt FROM users WHERE username != 'demo'").get().cnt === 0;
    const isAdminKey = Boolean(ADMIN_KEY?.trim() && adminKey === ADMIN_KEY);

    const role = (isFirstUser || isAdminKey) ? 'admin' : 'user';
    const status = (isFirstUser || isAdminKey) ? 'active' : 'pending';

    const passwordHash = await hashPassword(password);
    const result = db.prepare(
      'INSERT INTO users (username, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)'
    ).run(username, email, passwordHash, role, status);

    const user = db.prepare('SELECT id, username, email, role, status FROM users WHERE id = ?').get(result.lastInsertRowid);

    // 신규 활성 사용자에게 예시 프롬프트 템플릿 복사
    if (status === 'active') {
      try {
        const { seedPromptsForUser } = await import('../data/seed-example-prompts.js');
        seedPromptsForUser(db, user.id, { force: false });
      } catch (e) {
        console.warn('Seed prompts for new user failed:', e.message);
      }
      const token = signToken(user);
      setAuthCookie(res, token);
    }

    res.status(201).json({
      message: status === 'active'
        ? '관리자 계정이 생성되었습니다.'
        : '회원가입이 완료되었습니다. 관리자 승인 후 로그인 가능합니다.',
      user,
      autoLogin: status === 'active',
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: '회원가입 처리 중 오류가 발생했습니다.' });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: '사용자명과 비밀번호를 입력해주세요.' });
    }

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);

    if (!user) {
      return res.status(401).json({ error: '사용자명 또는 비밀번호가 올바르지 않습니다.' });
    }

    if (user.status === 'pending') {
      return res.status(403).json({ error: '관리자 승인 대기 중입니다.' });
    }

    if (user.status === 'rejected') {
      return res.status(403).json({ error: '승인이 거부된 계정입니다.' });
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: '사용자명 또는 비밀번호가 올바르지 않습니다.' });
    }

    const token = signToken(user);
    setAuthCookie(res, token);

    res.json({
      message: '로그인되었습니다.',
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        status: user.status,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: '로그인 처리 중 오류가 발생했습니다.' });
  }
});

// Logout
router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ message: '로그아웃되었습니다.' });
});

// Get current user
router.get('/me', (req, res) => {
  const token = req.cookies?.token;
  if (!token) {
    return res.json({ user: null });
  }

  try {
    const decoded = verifyToken(token);
    const db = getDb();
    const user = db.prepare('SELECT id, username, email, role, status FROM users WHERE id = ?').get(decoded.id);
    if (!user) {
      return res.json({ user: null });
    }
    res.json({ user });
  } catch (err) {
    res.json({ user: null });
  }
});

// Change password
router.put('/password', requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: '현재 비밀번호와 새 비밀번호를 입력해주세요.' });
    }

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const valid = await verifyPassword(currentPassword, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: '현재 비밀번호가 올바르지 않습니다.' });
    }

    const newHash = await hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ?, updated_at = datetime("now") WHERE id = ?').run(newHash, req.user.id);

    res.json({ message: '비밀번호가 변경되었습니다.' });
  } catch (err) {
    console.error('Password change error:', err);
    res.status(500).json({ error: '비밀번호 변경 중 오류가 발생했습니다.' });
  }
});

export default router;
