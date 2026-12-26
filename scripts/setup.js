// Cria as tabelas, triggers e funções executando database/schema.sql (o seu script original).
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');

(async () => {
  const { rows } = await pool.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = current_schema()
        AND tablename = ANY($1)`,
    [['cliente', 'endereco', 'produto', 'estoque', 'movimentacao_estoque', 'pedido', 'itens_pedido']]);
  if (rows.length && !process.argv.includes('--apagar')) {
    console.error(`Já existem tabelas (${rows.map((r) => r.tablename).join(', ')}).`);
    console.error('O script APAGA todos os dados delas. Para confirmar: npm run db:setup -- --apagar');
    process.exitCode = 1;
  } else {
    await pool.query(fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8'));
    console.log('Banco criado com sucesso.');
  }
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
