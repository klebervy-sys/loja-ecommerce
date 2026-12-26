const router = require('express').Router();
const { query, transacao } = require('../db');
const { exigir } = require('../auth');
const pedidos = require('../pedidos');
const v = require('../util');

router.use(exigir('admin'));

router.get('/resumo', async (req, res) => {
  const [totais] = await query(
    `SELECT (SELECT COUNT(*) FROM cliente) AS clientes,
            (SELECT COUNT(*) FROM produto WHERE ativo) AS produtos_ativos,
            (SELECT COUNT(*) FROM pedido) AS pedidos,
            (SELECT COALESCE(SUM(valor_total),0) FROM pedido WHERE status IN ('pago','enviado','entregue')) AS faturamento`);
  const porStatus = await query('SELECT status, COUNT(*) AS total FROM pedido GROUP BY status ORDER BY status');
  const estoqueBaixo = await query(
    `SELECT p.nome, p.tamanho, p.cor, e.local, e.quantidade
       FROM estoque e JOIN produto p ON p.id = e.produto_id
      WHERE p.ativo AND e.local = 'Matriz' AND e.quantidade <= 5 ORDER BY e.quantidade, p.nome`);
  res.json({ ...totais, porStatus, estoqueBaixo });
});

/* ---------- Produtos ---------- */
function dadosProduto(b) {
  const preco = Number(b.valor_unitario);
  if (b.valor_unitario === '' || b.valor_unitario == null || !Number.isFinite(preco) || preco < 0) {
    throw new v.ErroHttp(400, 'Informe um preço válido (zero ou maior).');
  }
  const imagem = v.texto(b.imagem_url, 'imagem', 2000, false);
  if (imagem && !/^(https?:\/\/|\/img\/)/i.test(imagem)) throw new v.ErroHttp(400, 'A imagem deve ser um endereço http(s) ou /img/...');
  return [
    v.texto(b.nome, 'nome', 150), v.texto(b.descricao, 'descrição', 5000, false),
    v.texto(b.tamanho, 'tamanho', 30, false), v.texto(b.cor, 'cor', 50, false),
    imagem, b.ativo !== false, preco,
  ];
}

router.get('/produtos', async (req, res) => res.json(await query('SELECT * FROM produto ORDER BY id')));

// A trigger cria o estoque Matriz e Filial automaticamente.
router.post('/produtos', async (req, res) => {
  const [p] = await query(
    `INSERT INTO produto (nome, descricao, tamanho, cor, imagem_url, ativo, valor_unitario)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, dadosProduto(req.body));
  res.status(201).json(p);
});

router.put('/produtos/:id', async (req, res) => {
  const [p] = await query(
    `UPDATE produto SET nome=$2, descricao=$3, tamanho=$4, cor=$5, imagem_url=$6, ativo=$7, valor_unitario=$8
      WHERE id=$1 RETURNING *`, [v.id(req.params.id), ...dadosProduto(req.body)]);
  if (!p) throw new v.ErroHttp(404, 'Produto não encontrado.');
  res.json(p);
});

// Só exclui produto sem histórico; as chaves RESTRICT barram os demais.
router.delete('/produtos/:id', async (req, res) => {
  const produtoId = v.id(req.params.id);
  await transacao(async (q) => {
    await q('DELETE FROM estoque WHERE produto_id=$1', [produtoId]);
    const [p] = await q('DELETE FROM produto WHERE id=$1 RETURNING id', [produtoId]);
    if (!p) throw new v.ErroHttp(404, 'Produto não encontrado.');
  });
  res.json({ ok: true });
});

/* ---------- Estoque ---------- */
router.get('/estoque', async (req, res) => {
  res.json(await query(
    `SELECT e.*, p.nome, p.tamanho, p.cor, p.ativo
       FROM estoque e JOIN produto p ON p.id = e.produto_id ORDER BY p.nome, p.id, e.local DESC`));
});

router.get('/movimentacoes', async (req, res) => {
  res.json(await query(
    `SELECT m.*, e.local, p.nome, p.tamanho, p.cor
       FROM movimentacao_estoque m
       JOIN estoque e ON e.id = m.estoque_id
       JOIN produto p ON p.id = e.produto_id
      ORDER BY m.id DESC LIMIT 200`));
});

const mover = (q, estoqueId, tipo, quantidade) => q(
  'INSERT INTO movimentacao_estoque (estoque_id, tipo, quantidade) VALUES ($1,$2,$3) RETURNING *',
  [estoqueId, tipo, quantidade]);

router.post('/movimentacoes', async (req, res) => {
  const { tipo } = req.body;
  if (!['entrada', 'saida'].includes(tipo)) throw new v.ErroHttp(400, 'Tipo deve ser entrada ou saida.');
  const [m] = await mover(query, v.id(req.body.estoque_id), tipo, v.inteiroPositivo(req.body.quantidade));
  res.status(201).json(m);
});

// Transferência = saída de um local + entrada no outro, na mesma transação.
router.post('/transferencias', async (req, res) => {
  const produtoId = v.id(req.body.produto_id);
  const quantidade = v.inteiroPositivo(req.body.quantidade);
  const { origem } = req.body;
  if (!['Matriz', 'Filial'].includes(origem)) throw new v.ErroHttp(400, 'Origem deve ser Matriz ou Filial.');
  await transacao(async (q) => {
    const locais = await q('SELECT id, local FROM estoque WHERE produto_id=$1 ORDER BY id FOR UPDATE', [produtoId]);
    const de = locais.find((l) => l.local === origem);
    const para = locais.find((l) => l.local === (origem === 'Matriz' ? 'Filial' : 'Matriz'));
    if (!de || !para) throw new v.ErroHttp(404, 'Estoque do produto não encontrado.');
    await mover(q, de.id, 'saida', quantidade);
    await mover(q, para.id, 'entrada', quantidade);
  });
  res.status(201).json({ ok: true });
});

/* ---------- Pedidos ---------- */
router.get('/pedidos', async (req, res) => res.json(await pedidos.listar()));
router.patch('/pedidos/:id', async (req, res) => {
  res.json(await pedidos.mudarStatus(v.id(req.params.id), req.body.status));
});

/* ---------- Clientes ---------- */
router.get('/clientes', async (req, res) => {
  res.json(await query(
    `SELECT c.*,
            (SELECT COUNT(*) FROM pedido p WHERE p.cliente_id = c.id) AS pedidos,
            (SELECT string_agg(concat_ws(', ', e.logradouro, e.numero, e.bairro, e.cidade || '/' || e.estado), ' | ')
               FROM endereco e WHERE e.cliente_id = c.id) AS enderecos
       FROM cliente c ORDER BY c.id`));
});

router.delete('/clientes/:id', async (req, res) => {
  const [c] = await query('DELETE FROM cliente WHERE id=$1 RETURNING id', [v.id(req.params.id)]);
  if (!c) throw new v.ErroHttp(404, 'Cliente não encontrado.');
  res.json(c);
});

module.exports = router;
