import { verifyToken } from '../services/auth-service.js';

/**
 * JWT cookie 기반 인증 (웹 UI 전용)
 * 크롬 익스텐션 / x-api-key 인증은 제거됨
 */

export function requireAuth(req, res, next) {
  const token = req.cookies?.token;
  if (!token) {
    return res.status(401).json({ error: '인증이 필요합니다.' });
  }

  try {
    const decoded = verifyToken(token);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: '유효하지 않은 인증입니다.' });
  }
}

export function requireAdmin(req, res, next) {
  const token = req.cookies?.token;
  if (!token) {
    return res.status(401).json({ error: '인증이 필요합니다.' });
  }

  try {
    const decoded = verifyToken(token);
    if (decoded.role !== 'admin') {
      return res.status(403).json({ error: '관리자 권한이 필요합니다.' });
    }
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: '유효하지 않은 인증입니다.' });
  }
}

export function optionalAuth(req, res, next) {
  const token = req.cookies?.token;
  if (token) {
    try {
      const decoded = verifyToken(token);
      req.user = decoded;
    } catch (err) { /* invalid — continue */ }
  }
  next();
}
