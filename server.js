import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 5174;

// Middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// CORS for local Vite dev server
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

// ===== API Routes =====
import { initDatabase } from './server/config/database.js';
import authRoutes from './server/routes/auth.js';
import adminRoutes from './server/routes/admin.js';
import promptRoutes from './server/routes/prompts.js';
import ragenhancerRoutes from './server/routes/ragenhancer.js';
import managerRoutes from './server/routes/manager.js';
import experimentRoutes from './server/routes/experiment.js';
import optimpromptRoutes from './server/routes/optimprompt.js';

// Initialize database and start server
async function start() {
  await initDatabase();

  // Mount routes
  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/prompts', promptRoutes);
  app.use('/api/ragenhancer', ragenhancerRoutes);
  app.use('/api/evaluations', managerRoutes);
  app.use('/api/experiments', experimentRoutes);
  app.use('/api/optimizations', optimpromptRoutes);

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', app: '특실심사-PromptManager', timestamp: new Date().toISOString() });
  });

  // Public config
  app.get('/api/config', (req, res) => {
    res.json({
      appName: '특실심사-PromptManager',
      defaultModel: 'deepseek-v4-pro',
      models: [
        { id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash (Fast)', tokens: 120000 },
        { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro (Powerful)', tokens: 120000 },
      ],
      maxTokens: { default: 30000, min: 1024, max: 120000 },
      categories: [
        {
          id: '기재불비',
          label: '기재불비',
          description: '출원발명의 기재불비를 검토하는 방법에 관한 프롬프트',
        },
        {
          id: '신규성/진보성',
          label: '신규성/진보성',
          description: '출원발명과 비교대상발명 간의 구성대비 방법에 관한 프롬프트',
        },
        {
          id: '고객지향성',
          label: '고객지향성',
          description: '구성대비 적절성, 출원인이 이해하기 쉬운 의견제출통지서·거절결정서·등록결정서 작성 프롬프트',
        },
      ],
      evaluationCriteria: [
        { key: 'clarity', label: '명확성', description: '심사 목표·요청·판단 기준이 명확한가?' },
        { key: 'specificity', label: '구체성', description: '청구항·구성·비교 포인트가 구체적으로 명시되었는가?' },
        { key: 'context', label: '심사 맥락', description: '특실 심사 기준·법령·실무 맥락이 충분히 포함되었는가?' },
        { key: 'output_format', label: '출력 형식', description: '의견제출통지서 등 원하는 서식·구조가 지정되었는가?' },
        { key: 'error_handling', label: '예외 처리', description: '경계 사례·예외 상황에 대한 지침이 포함되었는가?' },
      ],
    });
  });

  // Root — status page (for direct browser access)
  app.get('/', (req, res) => {
    res.send(`<!DOCTYPE html>
<html lang="ko">
<head><meta charset="UTF-8"><title>특실심사-PromptManager</title>
<style>body{font-family:sans-serif;max-width:700px;margin:60px auto;padding:20px;background:#0a0a1a;color:#f0e6d3}
h1{background:linear-gradient(135deg,#f0c27a,#d4a574);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
.card{background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:16px;padding:24px;margin:16px 0}
code{background:rgba(124,92,191,0.2);padding:2px 8px;border-radius:4px;color:#c4b8a8}
a{color:#d4a574}
.status-ok{color:#66bb6a}</style></head>
<body>
<h1>⚖️ 특실심사-PromptManager API</h1>
<div class="card">
<p class="status-ok">✅ 서버 실행 중 (Port ${PORT})</p>
<p>API 엔드포인트: <a href="/api/health"><code>/api/health</code></a></p>
<p>API 설정: <a href="/api/config"><code>/api/config</code></a></p>
</div>
<div class="card">
<h3>📌 사용 방법</h3>
<p><strong>웹 UI 접속:</strong> <a href="http://localhost:3012">http://localhost:3012</a> (Vite 개발 서버)</p>
<p>특허·실용신안 심사 전용 프롬프트 관리 플랫폼입니다.</p>
</div>
<div class="card">
<h3>📂 카테고리</h3>
<p><code>기재불비</code> · <code>신규성/진보성</code> · <code>고객지향성</code></p>
</div>
<div class="card">
<h3>🔗 API 모듈</h3>
<p><code>/api/auth</code> — 인증 | <code>/api/prompts</code> — 워크스페이스</p>
<p><code>/api/ragenhancer</code> — RAG | <code>/api/evaluations</code> — 평가</p>
<p><code>/api/experiments</code> — 실험 | <code>/api/optimizations</code> — 최적화</p>
</div>
</body></html>`);
  });

  // Static files (production)
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  // 0.0.0.0: 외부 네트워크에서도 API 포트 접근 가능 (방화벽 허용 필요)
  app.listen(PORT, '0.0.0.0', () => {
    console.log('');
    console.log('========================================');
    console.log('  특실심사-PromptManager');
    console.log(`  🌐 웹 UI (Vite):  http://localhost:3012`);
    console.log(`  📡 API (Express): http://localhost:${PORT}`);
    console.log(`  📡 API health:    http://localhost:${PORT}/api/health`);
    console.log('  ※ 브라우저는 UI 주소(3012)로 접속하세요.');
    console.log('  ※ 외부 PC: http://<이_PC_IP>:3012');
    console.log('========================================');
    console.log('');
  });
}

start().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
