// Dados de exemplo (opcional). O estoque entra por movimentacao_estoque, como no sistema.
const { pool, transacao } = require('../src/db');

const produtos = [
  ['Camiseta Básica', 'Algodão penteado, modelagem reta.', 'M', 'Preta', '/img/camiseta.svg', 49.9, 20, 10],
  ['Camiseta Básica', 'Algodão penteado, modelagem reta.', 'G', 'Branca', '/img/camiseta.svg', 49.9, 3, 12],
  ['Moletom Canguru', 'Moletom com capuz e bolso frontal.', 'G', 'Cinza', '/img/moletom.svg', 159.9, 8, 5],
  ['Calça Jeans Reta', 'Jeans tradicional de cinco bolsos.', '42', 'Azul', '/img/calca.svg', 129.9, 10, 4],
  ['Boné Aba Curva', 'Ajuste traseiro.', 'Único', 'Verde', '/img/bone.svg', 39.9, 0, 15],
];

(async () => {
  await transacao(async (q) => {
    if ((await q('SELECT 1 FROM produto LIMIT 1')).length) return console.log('Já há produtos; nada foi inserido.');
    for (const [nome, desc, tam, cor, img, preco, matriz, filial] of produtos) {
      const [p] = await q(
        `INSERT INTO produto (nome, descricao, tamanho, cor, imagem_url, valor_unitario)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [nome, desc, tam, cor, img, preco]);
      for (const [local, qtd] of [['Matriz', matriz], ['Filial', filial]]) {
        if (!qtd) continue;
        await q(`INSERT INTO movimentacao_estoque (estoque_id, tipo, quantidade)
                 SELECT id, 'entrada', $3 FROM estoque WHERE produto_id=$1 AND local=$2`, [p.id, local, qtd]);
      }
    }
    const [c] = await q(
      `INSERT INTO cliente (nome, telefone, email) VALUES ('Cliente Teste', '(85) 90000-0000', 'cliente@teste.com')
       ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`);
    await q(`INSERT INTO endereco (cliente_id, cep, logradouro, numero, bairro, cidade, estado)
             VALUES ($1,'60000-000','Rua de Exemplo','100','Centro','Fortaleza','CE')`, [c.id]);
    console.log('Dados de exemplo inseridos. Cliente de teste: cliente@teste.com');
  });
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
