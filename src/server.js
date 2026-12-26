const path = require('path');
const express = require('express');
const { pool } = require('./db');
const { iguais } = require('./auth');

if (!process.env.ADMIN_SENHA || process.env.ADMIN_SENHA.length < 8) {
  console.error('Defina ADMIN_SENHA (mínimo de 8 caracteres) no arquivo .env.');
  process.exit(1);
}

// Publicado na internet (o Render define RENDER=true): o site inteiro exige uma senha,
// porque o login de cliente pede só o e-mail.
const publicado = Boolean(process.env.RENDER);
const senhaSite = process.env.SITE_SENHA;
if (publicado && (!senhaSite || senhaSite.length < 8)) {
  console.error('Defina SITE_SENHA (mínimo de 8 caracteres) nas variáveis de ambiente.');
  process.exit(1);
}

const app = express();
if (senhaSite) {
  app.use((req, res, next) => {
    const [tipo, valor] = String(req.headers.authorization || '').split(' ');
    const texto = tipo === 'Basic' && valor ? Buffer.from(valor, 'base64').toString() : '';
    const senha = texto.slice(texto.indexOf(':') + 1);
    if (texto && iguais(senha, senhaSite)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Loja de testes", charset="UTF-8"').status(401).send('Acesso restrito.');
  });
}
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => { req.body ||= {}; next(); });
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api', require('./routes/publico'));
app.use('/api/cliente', require('./routes/cliente'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

// Traduz os erros do PostgreSQL em mensagens compreensíveis.
const ERROS_PG = {
  23505: 'Registro duplicado (este e-mail já está cadastrado?).',
  23503: 'Operação bloqueada: existem registros ligados a este item (ON DELETE RESTRICT).',
  23514: 'Valor não permitido pelas regras do banco (ex.: estoque não pode ficar negativo).',
  22001: 'Texto longo demais.',
  22003: 'Número grande demais.',
  '42P01': 'Tabelas não encontradas. Rode "npm run db:setup".',
};
app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ erro: err.message });
  if (err.code === 'P0001') return res.status(409).json({ erro: err.message });
  if (ERROS_PG[err.code]) return res.status(409).json({ erro: ERROS_PG[err.code] });
  console.error(err);
  res.status(500).json({ erro: 'Erro interno. Veja o terminal do servidor.' });
});

const porta = Number(process.env.PORT) || 3000;
// No seu computador só aceita conexões locais; no Render precisa escutar em 0.0.0.0.
pool.query('SELECT 1')
  .then(() => app.listen(porta, publicado ? '0.0.0.0' : '127.0.0.1', () => console.log(`Loja em http://localhost:${porta}`)))
  .catch((e) => { console.error('Não foi possível conectar ao banco:', e.message); process.exit(1); });
