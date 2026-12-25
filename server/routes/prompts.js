import { Router } from 'express';
import { getDb } from '../config/database.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const VALID_CATEGORIES = ['기재불비', '신규성/진보성', '고객지향성'];

/** @returns {number} */
function toId(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : -1;
}

/**
 * 본인 소유 프롬프트 조회. 관리자는 전체 접근 가능.
 * (목록은 admin에게 타 사용자 시드 프롬프트도 보이는데,
 *  버전 커밋만 소유자 검사하면 "찾을 수 없음"이 발생함)
 */
function findAccessiblePrompt(db, promptId, user) {
  const id = toId(promptId);
  if (id < 0) return null;
  if (user.role === 'admin') {
    return db.prepare('SELECT * FROM prompts WHERE id = ?').get(id);
  }
  return db.prepare('SELECT * FROM prompts WHERE id = ? AND user_id = ?').get(id, user.id);
}

// ===== Folders (must be before /:id routes) =====

router.get('/folders/list', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const folders = db.prepare(
      'SELECT f.*, (SELECT COUNT(*) FROM prompts p WHERE p.folder_id = f.id) as prompt_count FROM folders f WHERE f.user_id = ? ORDER BY f.name'
    ).all(req.user.id);
    res.json({ folders });
  } catch (err) {
    console.error('List folders error:', err);
    res.status(500).json({ error: '폴더 목록 조회 중 오류가 발생했습니다.' });
  }
});

router.post('/folders', requireAuth, (req, res) => {
  try {
    const { name, parent_id, color } = req.body;
    if (!name) return res.status(400).json({ error: '폴더 이름을 입력해주세요.' });

    const db = getDb();
    const result = db.prepare(
      'INSERT INTO folders (user_id, name, parent_id, color) VALUES (?, ?, ?, ?)'
    ).run(req.user.id, name, parent_id || null, color || '#7c5cbf');

    const folder = db.prepare('SELECT * FROM folders WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ folder });
  } catch (err) {
    console.error('Create folder error:', err);
    res.status(500).json({ error: '폴더 생성 중 오류가 발생했습니다.' });
  }
});

// List prompts
router.get('/', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const { folder_id, tag, search, category, scope } = req.query;
    const isAdmin = req.user.role === 'admin';
    // scope=all → 관리자만 전체. 기본은 본인 프롬프트만 (시드 중복·커밋 오류 방지)
    const showAll = isAdmin && scope === 'all';

    let sql = `
      SELECT p.*, f.name as folder_name, u.username as owner_username,
        (SELECT GROUP_CONCAT(t.name) FROM prompt_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.prompt_id = p.id) as tags
      FROM prompts p
      LEFT JOIN folders f ON f.id = p.folder_id
      LEFT JOIN users u ON u.id = p.user_id
      WHERE ${showAll ? '1=1' : 'p.user_id = ?'}
    `;
    const params = showAll ? [] : [req.user.id];

    if (folder_id) {
      sql += ' AND p.folder_id = ?';
      params.push(folder_id);
    }

    if (category) {
      sql += ' AND p.category = ?';
      params.push(category);
    }

    if (tag) {
      sql += ' AND p.id IN (SELECT pt.prompt_id FROM prompt_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.name = ?)';
      params.push(tag);
    }

    if (search) {
      sql += ' AND (p.title LIKE ? OR p.description LIKE ? OR p.content LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s);
    }

    sql += ' ORDER BY p.updated_at DESC';
    const prompts = db.prepare(sql).all(...params);

    res.json({ prompts });
  } catch (err) {
    console.error('List prompts error:', err);
    res.status(500).json({ error: '프롬프트 목록 조회 중 오류가 발생했습니다.' });
  }
});

// Create prompt
router.post('/', requireAuth, (req, res) => {
  try {
    const { title, content, description, folder_id, tags, category } = req.body;
    if (!title || !content) {
      return res.status(400).json({ error: '제목과 내용을 입력해주세요.' });
    }

    const cat = category && VALID_CATEGORIES.includes(category) ? category : (category || '');

    const db = getDb();

    const result = db.prepare(
      'INSERT INTO prompts (user_id, title, content, description, category, folder_id) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(req.user.id, title, content, description || '', cat, folder_id || null);

    const promptId = result.lastInsertRowid;

    db.prepare(
      'INSERT INTO prompt_versions (prompt_id, version_num, content, message) VALUES (?, 1, ?, ?)'
    ).run(promptId, content, 'Initial version');

    if (tags && Array.isArray(tags)) {
      const insertTag = db.prepare('INSERT OR IGNORE INTO tags (user_id, name) VALUES (?, ?)');
      const linkTag = db.prepare('INSERT OR IGNORE INTO prompt_tags (prompt_id, tag_id) VALUES (?, ?)');

      for (const tagName of tags) {
        insertTag.run(req.user.id, tagName);
        const tag = db.prepare('SELECT id FROM tags WHERE user_id = ? AND name = ?').get(req.user.id, tagName);
        if (tag) linkTag.run(promptId, tag.id);
      }
    }

    const prompt = db.prepare('SELECT * FROM prompts WHERE id = ?').get(promptId);
    res.status(201).json({ prompt });
  } catch (err) {
    console.error('Create prompt error:', err);
    res.status(500).json({ error: '프롬프트 생성 중 오류가 발생했습니다.' });
  }
});

// Get prompt
router.get('/:id', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const prompt = findAccessiblePrompt(db, req.params.id, req.user);
    if (!prompt) return res.status(404).json({ error: '프롬프트를 찾을 수 없습니다.' });

    const withMeta = db.prepare(
      `SELECT p.*, f.name as folder_name, u.username as owner_username,
        (SELECT GROUP_CONCAT(t.name) FROM prompt_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.prompt_id = p.id) as tags
       FROM prompts p
       LEFT JOIN folders f ON f.id = p.folder_id
       LEFT JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`
    ).get(prompt.id);

    res.json({ prompt: withMeta || prompt });
  } catch (err) {
    console.error('Get prompt error:', err);
    res.status(500).json({ error: '프롬프트 조회 중 오류가 발생했습니다.' });
  }
});

// Update prompt
router.put('/:id', requireAuth, (req, res) => {
  try {
    const { title, content, description, folder_id, category } = req.body;
    const db = getDb();
    const prompt = findAccessiblePrompt(db, req.params.id, req.user);
    if (!prompt) return res.status(404).json({ error: '프롬프트를 찾을 수 없습니다.' });

    const cat =
      category !== undefined
        ? (category === '' || VALID_CATEGORIES.includes(category) ? category : prompt.category)
        : null;

    db.prepare(
      'UPDATE prompts SET title = COALESCE(?, title), content = COALESCE(?, content), description = COALESCE(?, description), category = COALESCE(?, category), folder_id = COALESCE(?, folder_id), updated_at = datetime("now") WHERE id = ?'
    ).run(
      title || null,
      content || null,
      description !== undefined ? description : null,
      cat,
      folder_id !== undefined ? folder_id : null,
      prompt.id
    );

    const updated = db.prepare('SELECT * FROM prompts WHERE id = ?').get(prompt.id);
    res.json({ prompt: updated });
  } catch (err) {
    console.error('Update prompt error:', err);
    res.status(500).json({ error: '프롬프트 수정 중 오류가 발생했습니다.' });
  }
});

// Delete prompt
router.delete('/:id', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const prompt = findAccessiblePrompt(db, req.params.id, req.user);
    if (!prompt) return res.status(404).json({ error: '프롬프트를 찾을 수 없습니다.' });

    db.prepare('DELETE FROM prompt_tags WHERE prompt_id = ?').run(prompt.id);
    db.prepare('DELETE FROM prompt_versions WHERE prompt_id = ?').run(prompt.id);
    db.prepare('DELETE FROM prompts WHERE id = ?').run(prompt.id);
    res.json({ message: '프롬프트가 삭제되었습니다.' });
  } catch (err) {
    console.error('Delete prompt error:', err);
    res.status(500).json({ error: '프롬프트 삭제 중 오류가 발생했습니다.' });
  }
});

// ===== Version Management =====

// List versions
router.get('/:id/versions', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const prompt = findAccessiblePrompt(db, req.params.id, req.user);
    if (!prompt) return res.status(404).json({ error: '프롬프트를 찾을 수 없습니다.' });

    const versions = db.prepare(
      'SELECT * FROM prompt_versions WHERE prompt_id = ? ORDER BY version_num DESC'
    ).all(prompt.id);

    res.json({ versions });
  } catch (err) {
    console.error('List versions error:', err);
    res.status(500).json({ error: '버전 목록 조회 중 오류가 발생했습니다.' });
  }
});

// Commit new version
router.post('/:id/versions', requireAuth, (req, res) => {
  try {
    const { content, message, tag } = req.body;
    if (!content) return res.status(400).json({ error: '프롬프트 내용을 입력해주세요.' });

    const db = getDb();
    const prompt = findAccessiblePrompt(db, req.params.id, req.user);
    if (!prompt) return res.status(404).json({ error: '프롬프트를 찾을 수 없습니다.' });

    const latest = db.prepare('SELECT MAX(version_num) as v FROM prompt_versions WHERE prompt_id = ?').get(prompt.id);
    const maxV = latest && latest.v != null ? Number(latest.v) : 0;
    const nextVersion = maxV + 1;

    const result = db.prepare(
      'INSERT INTO prompt_versions (prompt_id, version_num, content, message, tag, parent_id) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(prompt.id, nextVersion, content, message || '', tag || '', null);

    db.prepare('UPDATE prompts SET content = ?, updated_at = datetime("now") WHERE id = ?').run(content, prompt.id);

    const version = db.prepare('SELECT * FROM prompt_versions WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ version });
  } catch (err) {
    console.error('Commit version error:', err);
    res.status(500).json({ error: '버전 커밋 중 오류가 발생했습니다.' });
  }
});

// Get specific version
router.get('/:id/versions/:vid', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const prompt = findAccessiblePrompt(db, req.params.id, req.user);
    if (!prompt) return res.status(404).json({ error: '프롬프트를 찾을 수 없습니다.' });

    const version = db.prepare(
      'SELECT * FROM prompt_versions WHERE id = ? AND prompt_id = ?'
    ).get(toId(req.params.vid), prompt.id);

    if (!version) return res.status(404).json({ error: '버전을 찾을 수 없습니다.' });

    res.json({ version });
  } catch (err) {
    console.error('Get version error:', err);
    res.status(500).json({ error: '버전 조회 중 오류가 발생했습니다.' });
  }
});

// Rollback to version
router.post('/:id/rollback/:vid', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const prompt = findAccessiblePrompt(db, req.params.id, req.user);
    if (!prompt) return res.status(404).json({ error: '프롬프트를 찾을 수 없습니다.' });

    const target = db.prepare(
      'SELECT * FROM prompt_versions WHERE id = ? AND prompt_id = ?'
    ).get(toId(req.params.vid), prompt.id);
    if (!target) return res.status(404).json({ error: '버전을 찾을 수 없습니다.' });

    const latest = db.prepare('SELECT MAX(version_num) as v FROM prompt_versions WHERE prompt_id = ?').get(prompt.id);
    const maxV = latest && latest.v != null ? Number(latest.v) : 0;
    const nextVersion = maxV + 1;

    db.prepare(
      'INSERT INTO prompt_versions (prompt_id, version_num, content, message, tag) VALUES (?, ?, ?, ?, ?)'
    ).run(prompt.id, nextVersion, target.content, `Rollback to version ${target.version_num}`, `rollback-v${target.version_num}`);

    db.prepare('UPDATE prompts SET content = ?, updated_at = datetime("now") WHERE id = ?').run(target.content, prompt.id);

    res.json({ message: `버전 ${target.version_num}으로 롤백되었습니다.` });
  } catch (err) {
    console.error('Rollback error:', err);
    res.status(500).json({ error: '롤백 중 오류가 발생했습니다.' });
  }
});

export default router;
