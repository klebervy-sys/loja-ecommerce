// Teste de ponta a ponta. APAGA E RECRIA as tabelas: use um banco só para testes.
// Uso: TEST_DATABASE_URL=postgresql://... npm test
const assert = require('assert/strict');
const { spawn, execFileSync } = require('child_process');
const path = require('path');

if (!process.env.TEST_DATABASE_URL) {
  console.error('Defina TEST_DATABASE_URL com um banco DESCARTÁVEL (as tabelas serão apagadas).');
  process.exit(1);
}
const raiz = path.join(__dirname, '..');
const env = { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL, ADMIN_SENHA: 'senha-de-teste', PORT: '3999' };

async function api(url, { metodo = 'GET', corpo, token } = {}) {
  const r = await fetch('http://127.0.0.1:3999/api' + url, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token && { 'X-Sessao': token }) },
    body: corpo && JSON.stringify(corpo),
  });
  return { status: r.status, corpo: await r.json() };
}

(async () => {
  execFileSync('node', ['scripts/setup.js', '--apagar'], { cwd: raiz, env });
  const servidor = spawn('node', ['src/server.js'], { cwd: raiz, env, stdio: ['ignore', 'pipe', 'inherit'] });
  let total = 0;
  const ok = (nome, condicao) => { assert.ok(condicao, nome); total++; console.log('✔', nome); };
  try {
    await new Promise((res, rej) => { servidor.stdout.once('data', res); servidor.once('exit', () => rej(new Error('Servidor não iniciou.'))); });

    const admin = (await api('/login/admin', { metodo: 'POST', corpo: { senha: env.ADMIN_SENHA } })).corpo.token;
    ok('senha de admin errada é recusada', (await api('/login/admin', { metodo: 'POST', corpo: { senha: 'x' } })).status === 401);
    const cadastro = (email) => api('/cadastro', { metodo: 'POST', corpo: { nome: 'Teste', email } });
    const ana = (await cadastro('ana@teste.com')).corpo.token;
    const bia = (await cadastro('bia@teste.com')).corpo.token;
    ok('e-mail duplicado é recusado', (await cadastro('ANA@teste.com')).status === 409);
    ok('cliente não acessa o painel', (await api('/admin/clientes', { token: ana })).status === 403);
    ok('sem login não há acesso', (await api('/cliente/pedidos')).status === 401);

    const produto = (await api('/admin/produtos', { metodo: 'POST', token: admin, corpo: { nome: 'Camisa', valor_unitario: 10.5 } })).corpo;
    const estoque = async () => (await api('/admin/estoque', { token: admin })).corpo.filter((e) => e.produto_id === produto.id);
    const saldo = async (local) => (await estoque()).find((e) => e.local === local).quantidade;
    ok('trigger cria estoque Matriz e Filial', (await estoque()).length === 2);

    const filial = (await estoque()).find((e) => e.local === 'Filial');
    await api('/admin/movimentacoes', { metodo: 'POST', token: admin, corpo: { estoque_id: filial.id, tipo: 'entrada', quantidade: 10 } });
    await api('/admin/transferencias', { metodo: 'POST', token: admin, corpo: { produto_id: produto.id, origem: 'Filial', quantidade: 6 } });
    ok('entrada e transferência atualizam os saldos', await saldo('Matriz') === 6 && await saldo('Filial') === 4);
    const saida = await api('/admin/movimentacoes', { metodo: 'POST', token: admin, corpo: { estoque_id: filial.id, tipo: 'saida', quantidade: 99 } });
    ok('saída acima do saldo é bloqueada', saida.status === 409 && await saldo('Filial') === 4);

    const endereco = (await api('/cliente/enderecos', { metodo: 'POST', token: ana, corpo: { cep: '60000-000', logradouro: 'Rua A', numero: '1', bairro: 'Centro', cidade: 'Fortaleza', estado: 'CE' } })).corpo;
    const comprar = (quantidade, token = ana) => api('/cliente/pedidos', { metodo: 'POST', token, corpo: { endereco_id: endereco.id, itens: [{ produto_id: produto.id, quantidade }] } });
    ok('não usa endereço de outro cliente', (await comprar(1, bia)).status === 400);
    ok('estoque insuficiente desfaz o pedido inteiro', (await comprar(7)).status === 409
      && (await api('/cliente/pedidos', { token: ana })).corpo.length === 0 && await saldo('Matriz') === 6);

    const pedido = (await comprar(2)).corpo;
    ok('trigger calcula o total', pedido.valor_total === 21);
    ok('trigger baixa o estoque da Matriz', await saldo('Matriz') === 4);
    ok('outro cliente não cancela o pedido', (await api(`/cliente/pedidos/${pedido.id}/cancelar`, { metodo: 'POST', token: bia })).status === 404);
    const cancelar = () => api(`/cliente/pedidos/${pedido.id}/cancelar`, { metodo: 'POST', token: ana });
    const duplo = await Promise.all([cancelar(), cancelar()]);
    ok('cancelamento devolve o estoque uma única vez', duplo.filter((r) => r.status === 200).length === 1 && await saldo('Matriz') === 6);

    const outro = (await comprar(1)).corpo;
    const status = (s) => api(`/admin/pedidos/${outro.id}`, { metodo: 'PATCH', token: admin, corpo: { status: s } });
    ok('não pula etapas do pedido', (await status('entregue')).status === 409);
    for (const s of ['pago', 'enviado', 'entregue']) assert.equal((await status(s)).status, 200);
    ok('fluxo pago → enviado → entregue', (await api('/admin/resumo', { token: admin })).corpo.faturamento === 10.5);

    const disputa = await Promise.all([comprar(5), comprar(5)]);
    ok('compras simultâneas não vendem além do estoque', disputa.filter((r) => r.status === 201).length === 1 && await saldo('Matriz') === 0);

    ok('produto com histórico não é excluído', (await api(`/admin/produtos/${produto.id}`, { metodo: 'DELETE', token: admin })).status === 409
      && (await estoque()).length === 2);
    console.log(`\n${total} verificações passaram.`);
  } finally {
    servidor.kill();
  }
})().catch((e) => { console.error('✖', e.message); process.exit(1); });
