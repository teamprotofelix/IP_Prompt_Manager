/**
 * Database — SQLite via sql.js (WASM, no native compilation needed)
 * Provides a better-sqlite3-compatible wrapper API
 */

import initSqlJs from 'sql.js';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'prompts.db');

let db = null;
let dbWrapper = null;

// ===== SQL.js Wrapper with better-sqlite3-like API =====
class SqlJsWrapper {
  constructor(sqlDb, filePath) {
    this._db = sqlDb;
    this._filePath = filePath;
    this._autoSave = true;
  }

  // Save to disk
  save() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const data = this._db.export();
    fs.writeFileSync(this._filePath, Buffer.from(data));
  }

  // Enable WAL-like pragmas
  pragma(pragma) {
    this._db.run('PRAGMA ' + pragma);
    return this;
  }

  // Execute multi-statement SQL (for schema creation)
  exec(sql) {
    this._db.run(sql);
    if (this._autoSave) this.save();
    return this;
  }

  // Prepare a statement (returns a chainable object)
  prepare(sql) {
    const stmt = this._db.prepare(sql);
    const self = this;

    return {
      _stmt: stmt,
      _sql: sql,

      // Run (INSERT/UPDATE/DELETE) with params — returns { changes, lastInsertRowid }
      run(...params) {
        if (params.length === 1 && typeof params[0] === 'object' && !Array.isArray(params[0])) {
          stmt.bind(params[0]);
        } else if (params.length > 0) {
          stmt.bind(params);
        }
        stmt.step();

        // IMPORTANT: sql.js export()/save() resets last_insert_rowid() and changes() to 0.
        // Capture both BEFORE free+save.
        let lastInsertRowid = 0;
        let changes = 0;
        try {
          const info = self._db.exec('SELECT last_insert_rowid() AS lid, changes() AS chg');
          if (info[0]?.values?.[0]) {
            lastInsertRowid = Number(info[0].values[0][0]) || 0;
            changes = Number(info[0].values[0][1]) || 0;
          }
        } catch (_) {
          /* ignore */
        }

        stmt.free();
        if (self._autoSave) self.save();

        return { lastInsertRowid, changes };
      },

      // Get single row as object
      get(...params) {
        if (params.length === 1 && typeof params[0] === 'object' && !Array.isArray(params[0])) {
          stmt.bind(params[0]);
        } else if (params.length > 0) {
          stmt.bind(params);
        }
        if (stmt.step()) {
          const row = stmt.getAsObject();
          stmt.free();
          return row;
        }
        stmt.free();
        return undefined;
      },

      // Get all rows as array of objects
      all(...params) {
        if (params.length === 1 && typeof params[0] === 'object' && !Array.isArray(params[0])) {
          stmt.bind(params[0]);
        } else if (params.length > 0) {
          stmt.bind(params);
        }

        const rows = [];
        while (stmt.step()) {
          rows.push(stmt.getAsObject());
        }
        stmt.free();
        return rows;
      },

      // Get raw results (for special cases)
      raw(...params) {
        if (params.length === 1 && typeof params[0] === 'object' && !Array.isArray(params[0])) {
          stmt.bind(params[0]);
        } else if (params.length > 0) {
          stmt.bind(params);
        }

        const columns = stmt.getColumnNames();
        const values = [];
        while (stmt.step()) {
          values.push(stmt.get());
        }
        stmt.free();
        return { columns, values };
      },
    };
  }

  // Manual save trigger
  manuallySave() {
    this._autoSave = false;
    return {
      run: () => {
        this._autoSave = true;
        this.save();
      },
    };
  }

  // Transaction helper
  transaction(fn) {
    this._autoSave = false;
    try {
      this._db.run('BEGIN');
      const result = fn();
      this._db.run('COMMIT');
      this.save();
      this._autoSave = true;
      return result;
    } catch (err) {
      this._db.run('ROLLBACK');
      this.save();
      this._autoSave = true;
      throw err;
    }
  }
}

// Load existing database or create new one
async function loadOrCreateDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    const SQL = await initSqlJs();
    return new SQL.Database(new Uint8Array(buffer));
  } else {
    const SQL = await initSqlJs();
    return new SQL.Database();
  }
}

// Initialize database
export async function initDatabase() {
  try {
    const sqlDb = await loadOrCreateDb();
    dbWrapper = new SqlJsWrapper(sqlDb, DB_PATH);

    // Create all tables
    dbWrapper.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        username      TEXT UNIQUE NOT NULL,
        email         TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role          TEXT DEFAULT 'user',
        status        TEXT DEFAULT 'pending',
        created_at    TEXT DEFAULT (datetime('now')),
        updated_at    TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);

      CREATE TABLE IF NOT EXISTS prompts (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id       INTEGER NOT NULL,
        title         TEXT NOT NULL,
        content       TEXT NOT NULL,
        description   TEXT DEFAULT '',
        folder_id     INTEGER,
        is_template   INTEGER DEFAULT 0,
        created_at    TEXT DEFAULT (datetime('now')),
        updated_at    TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_prompts_user ON prompts(user_id);
      CREATE INDEX IF NOT EXISTS idx_prompts_folder ON prompts(folder_id);

      CREATE TABLE IF NOT EXISTS prompt_versions (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        prompt_id     INTEGER NOT NULL,
        version_num   INTEGER NOT NULL,
        content       TEXT NOT NULL,
        message       TEXT DEFAULT '',
        tag           TEXT DEFAULT '',
        parent_id     INTEGER,
        created_at    TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (prompt_id) REFERENCES prompts(id) ON DELETE CASCADE,
        FOREIGN KEY (parent_id) REFERENCES prompt_versions(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_prompt_versions_prompt ON prompt_versions(prompt_id);

      CREATE TABLE IF NOT EXISTS folders (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id       INTEGER NOT NULL,
        name          TEXT NOT NULL,
        parent_id     INTEGER,
        color         TEXT DEFAULT '#7c5cbf',
        created_at    TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (parent_id) REFERENCES folders(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS tags (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id       INTEGER NOT NULL,
        name          TEXT NOT NULL,
        color         TEXT DEFAULT '#d4a574',
        UNIQUE(user_id, name),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS prompt_tags (
        prompt_id     INTEGER NOT NULL,
        tag_id        INTEGER NOT NULL,
        PRIMARY KEY (prompt_id, tag_id),
        FOREIGN KEY (prompt_id) REFERENCES prompts(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS rag_documents (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id       INTEGER NOT NULL,
        title         TEXT NOT NULL,
        content       TEXT NOT NULL,
        source        TEXT DEFAULT 'manual',
        chunk_count   INTEGER DEFAULT 0,
        created_at    TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS rag_enhancements (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id       INTEGER NOT NULL,
        prompt_id     INTEGER,
        original_text TEXT NOT NULL,
        enhanced_text TEXT NOT NULL,
        top_k         INTEGER DEFAULT 5,
        similarity_threshold REAL DEFAULT 0.48,
        change_summary TEXT,
        created_at    TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (prompt_id) REFERENCES prompts(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS evaluations (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id        INTEGER NOT NULL,
        prompt_id      INTEGER NOT NULL,
        clarity        INTEGER DEFAULT 3,
        specificity    INTEGER DEFAULT 3,
        context_score  INTEGER DEFAULT 3,
        output_format  INTEGER DEFAULT 3,
        error_handling INTEGER DEFAULT 3,
        total_score    INTEGER DEFAULT 0,
        feedback       TEXT,
        is_learning    INTEGER DEFAULT 0,
        created_at     TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (prompt_id) REFERENCES prompts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_evaluations_prompt ON evaluations(prompt_id);

      CREATE TABLE IF NOT EXISTS experiments (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id       INTEGER NOT NULL,
        title         TEXT NOT NULL,
        description   TEXT,
        input_type    TEXT DEFAULT 'manual',
        status        TEXT DEFAULT 'draft',
        created_at    TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS experiment_variants (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        experiment_id INTEGER NOT NULL,
        label         TEXT NOT NULL,
        prompt_id     INTEGER NOT NULL,
        config_json   TEXT DEFAULT '{}',
        FOREIGN KEY (experiment_id) REFERENCES experiments(id) ON DELETE CASCADE,
        FOREIGN KEY (prompt_id) REFERENCES prompts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS test_cases (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        experiment_id INTEGER NOT NULL,
        input_text    TEXT NOT NULL,
        expected_output TEXT,
        row_index     INTEGER,
        FOREIGN KEY (experiment_id) REFERENCES experiments(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS test_results (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        test_case_id  INTEGER NOT NULL,
        variant_id    INTEGER NOT NULL,
        output_text   TEXT,
        latency_ms    INTEGER,
        token_count   INTEGER,
        cost_estimate REAL,
        user_rating   INTEGER,
        llm_score     REAL,
        error_message TEXT,
        status        TEXT DEFAULT 'pending',
        created_at    TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (test_case_id) REFERENCES test_cases(id) ON DELETE CASCADE,
        FOREIGN KEY (variant_id) REFERENCES experiment_variants(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_test_results_variant ON test_results(variant_id);

      CREATE TABLE IF NOT EXISTS optimization_runs (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id        INTEGER NOT NULL,
        prompt_id      INTEGER NOT NULL,
        iteration      INTEGER DEFAULT 0,
        max_iterations INTEGER DEFAULT 5,
        status         TEXT DEFAULT 'running',
        best_score     REAL,
        improvement    REAL DEFAULT 0,
        created_at     TEXT DEFAULT (datetime('now')),
        updated_at     TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (prompt_id) REFERENCES prompts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS optimization_iterations (
        id               INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id           INTEGER NOT NULL,
        iteration        INTEGER NOT NULL,
        version_id       INTEGER NOT NULL,
        content          TEXT NOT NULL,
        score            REAL,
        improvement_note TEXT,
        is_best          INTEGER DEFAULT 0,
        created_at       TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (run_id) REFERENCES optimization_runs(id) ON DELETE CASCADE,
        FOREIGN KEY (version_id) REFERENCES prompt_versions(id) ON DELETE CASCADE
      );
    `);

    // Migration: category column + index (works for both new and legacy DBs)
    try {
      dbWrapper.exec("ALTER TABLE prompts ADD COLUMN category TEXT DEFAULT ''");
      console.log('✅ Migrated: prompts.category column added');
    } catch (_) {
      /* column already exists — ignore */
    }
    try {
      dbWrapper.exec('CREATE INDEX IF NOT EXISTS idx_prompts_category ON prompts(category)');
    } catch (_) { /* ignore */ }

    // Seed example patent-exam prompts (skip if templates already exist)
    try {
      const { seedAllExamplePrompts } = await import('../data/seed-example-prompts.js');
      const seedResult = seedAllExamplePrompts(dbWrapper, { force: false, allUsers: true });
      if (seedResult.totalInserted > 0) {
        console.log(`✅ Seeded ${seedResult.totalInserted} example prompts (demo + users without templates)`);
      }
    } catch (seedErr) {
      console.warn('⚠️  Example prompt seed skipped:', seedErr.message);
    }

    console.log('✅ Database initialized (sql.js)');
    return dbWrapper;
  } catch (err) {
    console.error('❌ Database initialization failed:', err);
    throw err;
  }
}

// Get database instance (must call after initDatabase)
export function getDb() {
  if (!dbWrapper) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return dbWrapper;
}

// For cleanup
export function closeDatabase() {
  if (dbWrapper) {
    dbWrapper.save();
    dbWrapper = null;
    console.log('Database closed');
  }
}
