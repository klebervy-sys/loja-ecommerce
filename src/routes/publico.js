const router = require('express').Router();
const { query } = require('../db');
const { criarToken, iguais } = require('../auth');
const v = require('../util');

router.post('/cadastro', async (req, res) => {
  const [cliente] = await query(
    'INSERT INTO cliente (nome, telefone, email) VALUES ($1, $2, $3) RETURNING *',
    [v.texto(req.body.nome, 'nome', 100), v.texto(req.body.telefone, 'telefone', 20, false), v.email(req.body.email)]);
  res.status(201).json({ token: criarToken('cliente', cliente.id), cliente });
});

router.post('/login/cliente', async (req, res) => {
  const [cliente] = await query('SELECT * FROM cliente WHERE lower(email) = $1', [v.email(req.body.email)]);
  if (!cliente) throw new v.ErroHttp(401, 'E-mail não cadastrado.');
  res.json({ token: criarToken('cliente', cliente.id), cliente });
});

router.post('/login/admin', (req, res) => {
  if (!iguais(req.body.senha ?? '', process.env.ADMIN_SENHA)) throw new v.ErroHttp(401, 'Senha incorreta.');
  res.json({ token: criarToken('admin') });
});

// Catálogo: só produtos ativos. A venda sai da Matriz (regra da trigger).
router.get('/produtos', async (req, res) => {
  res.json(await query(
    `SELECT p.*, COALESCE(e.quantidade, 0) AS disponivel
       FROM produto p
       LEFT JOIN estoque e ON e.produto_id = p.id AND e.local = 'Matriz'
      WHERE p.ativo ORDER BY p.nome, p.id`));
});

module.exports = router;
