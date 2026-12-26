// Regras de pedido usadas pelo cliente e pelo administrador.
const { query, transacao } = require('./db');
const { ErroHttp } = require('./util');

// Fluxo de status permitido pela aplicação (os valores são os do CHECK da tabela).
const PROXIMOS = {
  pendente: ['pago', 'cancelado'],
  pago: ['enviado', 'cancelado'],
  enviado: ['entregue'],
  entregue: [],
  cancelado: [],
};

async function listar(clienteId = null) {
  const pedidos = await query(
    `SELECT p.*, c.nome AS cliente_nome, c.email AS cliente_email,
            e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.estado, e.cep
       FROM pedido p
       JOIN cliente c ON c.id = p.cliente_id
       LEFT JOIN endereco e ON e.id = p.endereco_id
      WHERE $1::bigint IS NULL OR p.cliente_id = $1
      ORDER BY p.id DESC`, [clienteId]);
  const itens = await query(
    `SELECT i.*, pr.nome, pr.tamanho, pr.cor
       FROM itens_pedido i
       JOIN produto pr ON pr.id = i.produto_id
      WHERE i.pedido_id = ANY($1::bigint[])
      ORDER BY i.id`, [pedidos.map((p) => p.id)]);
  return pedidos.map((p) => ({
    ...p,
    proximos: PROXIMOS[p.status],
    itens: itens.filter((i) => i.pedido_id === p.id),
  }));
}

// Muda o status. Ao cancelar, devolve os itens ao estoque Matriz registrando uma 'entrada'.
// permitido(pedido) deixa o chamador restringir quem pode fazer a mudança.
function mudarStatus(pedidoId, novo, permitido = () => true) {
  return transacao(async (q) => {
    // FOR UPDATE impede que dois cancelamentos simultâneos devolvam o estoque duas vezes.
    const [pedido] = await q('SELECT * FROM pedido WHERE id = $1 FOR UPDATE', [pedidoId]);
    if (!pedido || !permitido(pedido)) throw new ErroHttp(404, 'Pedido não encontrado.');
    if (!PROXIMOS[pedido.status].includes(novo)) {
      throw new ErroHttp(409, `Um pedido "${pedido.status}" não pode passar para "${novo}".`);
    }
    if (novo === 'cancelado') {
      const itens = await q(
        `SELECT i.quantidade, e.id AS estoque_id
           FROM itens_pedido i
           JOIN estoque e ON e.produto_id = i.produto_id AND e.local = 'Matriz'
          WHERE i.pedido_id = $1 ORDER BY i.produto_id`, [pedidoId]);
      for (const i of itens) {
        await q("INSERT INTO movimentacao_estoque (estoque_id, tipo, quantidade) VALUES ($1, 'entrada', $2)",
          [i.estoque_id, i.quantidade]);
      }
    }
    const [atualizado] = await q('UPDATE pedido SET status = $2 WHERE id = $1 RETURNING *', [pedidoId, novo]);
    return atualizado;
  });
}

module.exports = { listar, mudarStatus };
