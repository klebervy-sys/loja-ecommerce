const router = require('express').Router();
const { query, transacao } = require('../db');
const { exigir } = require('../auth');
const pedidos = require('../pedidos');
const v = require('../util');

router.use(exigir('cliente'));
const eu = (req) => req.sessao.clienteId;

router.get('/perfil', async (req, res) => {
  const [cliente] = await query('SELECT * FROM cliente WHERE id = $1', [eu(req)]);
  if (!cliente) throw new v.ErroHttp(401, 'Cliente não existe mais.');
  res.json(cliente);
});

router.put('/perfil', async (req, res) => {
  const [cliente] = await query(
    'UPDATE cliente SET nome = $2, telefone = $3, email = $4 WHERE id = $1 RETURNING *',
    [eu(req), v.texto(req.body.nome, 'nome', 100), v.texto(req.body.telefone, 'telefone', 20, false), v.email(req.body.email)]);
  res.json(cliente);
});

const dadosEndereco = (b) => [
  v.texto(b.cep, 'CEP', 10), v.texto(b.logradouro, 'logradouro', 150), v.texto(b.numero, 'número', 20),
  v.texto(b.complemento, 'complemento', 100, false), v.texto(b.bairro, 'bairro', 100),
  v.texto(b.cidade, 'cidade', 100), v.texto(b.estado, 'estado', 50),
];

router.get('/enderecos', async (req, res) => {
  res.json(await query(
    `SELECT e.*, EXISTS (SELECT 1 FROM pedido p WHERE p.endereco_id = e.id) AS em_uso
       FROM endereco e WHERE e.cliente_id = $1 ORDER BY e.id`, [eu(req)]));
});

router.post('/enderecos', async (req, res) => {
  const [e] = await query(
    `INSERT INTO endereco (cliente_id, cep, logradouro, numero, complemento, bairro, cidade, estado)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [eu(req), ...dadosEndereco(req.body)]);
  res.status(201).json(e);
});

// Endereço já usado em pedido não é alterado, para não mudar o histórico.
router.put('/enderecos/:id', async (req, res) => {
  const [e] = await query(
    `UPDATE endereco SET cep=$3, logradouro=$4, numero=$5, complemento=$6, bairro=$7, cidade=$8, estado=$9
      WHERE id=$1 AND cliente_id=$2 AND NOT EXISTS (SELECT 1 FROM pedido WHERE endereco_id=$1) RETURNING *`,
    [v.id(req.params.id), eu(req), ...dadosEndereco(req.body)]);
  if (!e) throw new v.ErroHttp(409, 'Endereço não encontrado ou já usado em um pedido.');
  res.json(e);
});

router.delete('/enderecos/:id', async (req, res) => {
  const [e] = await query('DELETE FROM endereco WHERE id=$1 AND cliente_id=$2 RETURNING id', [v.id(req.params.id), eu(req)]);
  if (!e) throw new v.ErroHttp(404, 'Endereço não encontrado.');
  res.json(e);
});

router.get('/pedidos', async (req, res) => res.json(await pedidos.listar(eu(req))));

router.post('/pedidos', async (req, res) => {
  const enderecoId = v.id(req.body.endereco_id);
  if (!Array.isArray(req.body.itens) || !req.body.itens.length) throw new v.ErroHttp(400, 'O carrinho está vazio.');

  // Junta itens repetidos: a tabela exige UNIQUE (pedido_id, produto_id).
  const soma = new Map();
  for (const item of req.body.itens) {
    const produtoId = v.id(item?.produto_id);
    soma.set(produtoId, (soma.get(produtoId) || 0) + v.inteiroPositivo(item.quantidade));
  }

  const pedido = await transacao(async (q) => {
    const [endereco] = await q('SELECT id FROM endereco WHERE id=$1 AND cliente_id=$2', [enderecoId, eu(req)]);
    if (!endereco) throw new v.ErroHttp(400, 'Endereço de entrega inválido.');
    const [novo] = await q('INSERT INTO pedido (cliente_id, endereco_id) VALUES ($1,$2) RETURNING id', [eu(req), enderecoId]);

    // Ordem fixa por produto evita deadlock entre compras simultâneas.
    for (const [produtoId, quantidade] of [...soma].sort((a, b) => a[0] - b[0])) {
      // O preço vem sempre do banco, nunca do navegador.
      const [produto] = await q('SELECT nome, valor_unitario FROM produto WHERE id=$1 AND ativo FOR SHARE', [produtoId]);
      if (!produto) throw new v.ErroHttp(409, 'Um produto do carrinho não está mais disponível.');
      try {
        // As triggers baixam o estoque e recalculam o total.
        await q('INSERT INTO itens_pedido (pedido_id, produto_id, quantidade, valor_unitario) VALUES ($1,$2,$3,$4)',
          [novo.id, produtoId, quantidade, produto.valor_unitario]);
      } catch (e) {
        if (e.code === 'P0001' || e.code === '23514') throw new v.ErroHttp(409, `Estoque insuficiente para "${produto.nome}".`);
        throw e;
      }
    }
    const [final] = await q('SELECT * FROM pedido WHERE id=$1', [novo.id]);
    return final;
  });
  res.status(201).json(pedido);
});

// Pagamento simulado.
router.post('/pedidos/:id/pagar', async (req, res) => {
  res.json(await pedidos.mudarStatus(v.id(req.params.id), 'pago', (p) => p.cliente_id === eu(req)));
});

// O cliente só cancela enquanto o pedido está pendente.
router.post('/pedidos/:id/cancelar', async (req, res) => {
  res.json(await pedidos.mudarStatus(v.id(req.params.id), 'cancelado', (p) => {
    if (p.cliente_id !== eu(req)) return false;
    if (p.status !== 'pendente') throw new v.ErroHttp(409, 'Só é possível cancelar pedidos pendentes. Fale com a loja.');
    return true;
  }));
});

module.exports = router;
