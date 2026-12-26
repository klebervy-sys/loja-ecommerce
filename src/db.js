const fs = require('fs');
const path = require('path');
const { Pool, types } = require('pg');

// Lê o arquivo .env (sem dependência extra). Variáveis já definidas no ambiente têm prioridade.
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const linha of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
}

if (!process.env.DATABASE_URL) {
  console.error('Defina DATABASE_URL no arquivo .env (copie de .env.example).');
  process.exit(1);
}

types.setTypeParser(20, Number);                                   // BIGINT
types.setTypeParser(1700, Number);                                 // NUMERIC
types.setTypeParser(1114, (v) => v.replace(' ', 'T') + 'Z');       // TIMESTAMP gravado em UTC

const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL);
let ssl = false;
if (!local) {
  ssl = process.env.DB_CA_CERT
    ? { ca: fs.readFileSync(process.env.DB_CA_CERT, 'utf8') }
    : { rejectUnauthorized: false }; // criptografa, mas não valida o certificado (só para testes)
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL, ssl, max: 5,
  ...(local && { options: '-c timezone=UTC' }), // o Supabase já usa UTC por padrão
});
pool.on('error', (e) => console.error('Conexão com o banco perdida:', e.message));

const query = async (sql, params) => (await pool.query(sql, params)).rows;

// Executa várias operações como uma única transação (tudo ou nada).
async function transacao(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const resultado = await fn(async (sql, params) => (await c.query(sql, params)).rows);
    await c.query('COMMIT');
    return resultado;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

module.exports = { pool, query, transacao };
