if (!sessao.ler()) location.href = '/';

const tabela = (cabecalho, linhas) => `<div class="cartao rolagem"><table>
  <tr>${cabecalho.map((c) => `<th>${c}</th>`).join('')}</tr>
  ${linhas.join('') || `<tr><td colspan="${cabecalho.length}">Nada por aqui ainda.</td></tr>`}</table></div>`;

// Liga um clique a uma ação da API e redesenha a aba.
function acao(seletor, fn) {
  document.querySelectorAll(seletor).forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      await tentar(async () => { await fn(b.dataset); avisar('Feito.'); });
      mostrar(abaAtual);
    };
  });
}

function enviar(seletor, fn) {
  $(seletor).onsubmit = (ev) => {
    ev.preventDefault();
    tentar(async () => {
      await fn(dadosForm(ev.target));
      avisar('Salvo.');
      await mostrar(abaAtual);
    });
  };
}

const telas = {
  async resumo(main) {
    const r = await api('/admin/resumo');
    main.innerHTML = `<h2>Resumo</h2><div class="metricas">
      ${[['Faturamento (pago, enviado, entregue)', moeda(r.faturamento)], ['Pedidos', r.pedidos],
        ['Clientes', r.clientes], ['Produtos ativos', r.produtos_ativos]]
        .map(([t, v]) => `<div class="cartao"><span class="suave">${t}</span><b>${v}</b></div>`).join('')}</div>
      <h3>Pedidos por status</h3>${tabela(['Status', 'Total'], r.porStatus.map((s) => `<tr><td>${s.status}</td><td>${s.total}</td></tr>`))}
      <h3>Estoque baixo na Matriz (até 5)</h3>${tabela(['Produto', 'Quantidade'],
        r.estoqueBaixo.map((e) => `<tr><td>${esc(e.nome)} <span class="suave">${esc(variacao(e))}</span></td><td>${e.quantidade}</td></tr>`))}`;
  },

  async produtos(main) {
    const lista = await api('/admin/produtos');
    main.innerHTML = `<h2>Produtos</h2>
      <div class="cartao"><h3 id="titulo">Novo produto</h3><form id="form" class="form">
        <label>Nome<input name="nome" maxlength="150" required></label>
        <label>Preço (R$)<input name="valor_unitario" type="number" min="0" step="0.01" required></label>
        <label>Tamanho<input name="tamanho" maxlength="30"></label>
        <label>Cor<input name="cor" maxlength="50"></label>
        <label>Imagem (https://... ou /img/...)<input name="imagem_url"></label>
        <label>Descrição<textarea name="descricao" rows="1"></textarea></label>
        <label>Situação<select name="ativo"><option value="true">Ativo</option><option value="false">Inativo</option></select></label>
        <div class="acoes"><button class="primario">Salvar</button><button type="button" id="limpar">Limpar</button></div>
      </form></div>
      ${tabela(['ID', 'Produto', 'Preço', 'Situação', 'Ações'], lista.map((p) => `<tr>
        <td>${p.id}</td><td>${esc(p.nome)}<br><span class="suave">${esc(variacao(p))}</span></td>
        <td>${moeda(p.valor_unitario)}</td><td>${p.ativo ? 'Ativo' : 'Inativo'}</td>
        <td><div class="acoes"><button data-editar="${p.id}">Editar</button><button class="perigo" data-excluir="${p.id}">Excluir</button></div></td></tr>`))}`;
    const form = $('#form');
    let editando = null;
    enviar('#form', (d) => api('/admin/produtos' + (editando ? `/${editando}` : ''),
      editando ? 'PUT' : 'POST', { ...d, ativo: d.ativo === 'true' }));
    $('#limpar').onclick = () => mostrar('produtos');
    main.querySelectorAll('[data-editar]').forEach((b) => {
      b.onclick = () => {
        const p = lista.find((x) => x.id === Number(b.dataset.editar));
        editando = p.id;
        for (const campo of ['nome', 'valor_unitario', 'tamanho', 'cor', 'imagem_url', 'descricao', 'ativo']) {
          form.elements[campo].value = p[campo] ?? '';
        }
        $('#titulo').textContent = `Editar produto #${p.id}`;
        scrollTo(0, 0);
      };
    });
    acao('[data-excluir]', (d) => api(`/admin/produtos/${d.excluir}`, 'DELETE'));
  },

  async estoque(main) {
    const lista = await api('/admin/estoque');
    const nome = (e) => `#${e.produto_id} ${e.nome} ${variacao(e)}`;
    const produtos = lista.filter((e) => e.local === 'Matriz');
    main.innerHTML = `<h2>Estoque</h2>
      <div class="cartao"><h3>Entrada ou saída</h3><form id="mov" class="form">
        <label>Produto e local<select name="estoque_id">${lista.map((e) =>
          `<option value="${e.id}">${esc(nome(e))} — ${esc(e.local)} (${e.quantidade})</option>`).join('')}</select></label>
        <label>Tipo<select name="tipo"><option value="entrada">Entrada</option><option value="saida">Saída</option></select></label>
        <label>Quantidade<input name="quantidade" type="number" min="1" required></label>
        <button class="primario">Registrar</button></form></div>
      <div class="cartao"><h3>Transferir entre locais</h3><form id="transf" class="form">
        <label>Produto<select name="produto_id">${produtos.map((e) => `<option value="${e.produto_id}">${esc(nome(e))}</option>`).join('')}</select></label>
        <label>Origem<select name="origem"><option value="Filial">Filial → Matriz</option><option value="Matriz">Matriz → Filial</option></select></label>
        <label>Quantidade<input name="quantidade" type="number" min="1" required></label>
        <button class="primario">Transferir</button></form></div>
      ${tabela(['Produto', 'Local', 'Quantidade'], lista.map((e) =>
        `<tr><td>${esc(nome(e))}</td><td>${esc(e.local)}</td><td>${e.quantidade}</td></tr>`))}`;
    enviar('#mov', (d) => api('/admin/movimentacoes', 'POST', d));
    enviar('#transf', (d) => api('/admin/transferencias', 'POST', d));
  },

  async movimentacoes(main) {
    const lista = await api('/admin/movimentacoes');
    main.innerHTML = '<h2>Movimentações (últimas 200)</h2>' + tabela(['ID', 'Data', 'Produto', 'Local', 'Tipo', 'Qtd.'],
      lista.map((m) => `<tr><td>${m.id}</td><td>${data(m.data_movimentacao)}</td>
        <td>${esc(m.nome)} <span class="suave">${esc(variacao(m))}</span></td><td>${esc(m.local)}</td>
        <td><span class="selo ${m.tipo}">${m.tipo}</span></td><td>${m.quantidade}</td></tr>`));
  },

  async pedidos(main) {
    const lista = await api('/admin/pedidos');
    main.innerHTML = '<h2>Pedidos</h2>' + tabela(['Pedido', 'Cliente e entrega', 'Itens', 'Total', 'Status'],
      lista.map((p) => `<tr><td>#${p.id}<br><span class="suave">${data(p.data_pedido)}</span></td>
        <td>${esc(p.cliente_nome)}<br><span class="suave">${esc(p.cliente_email)}<br>${esc(`${p.logradouro}, ${p.numero} - ${p.cidade}/${p.estado}`)}</span></td>
        <td>${p.itens.map((i) => `${i.quantidade} × ${esc(i.nome)} ${esc(variacao(i))}`).join('<br>')}</td>
        <td>${moeda(p.valor_total)}</td>
        <td><span class="selo ${p.status}">${p.status}</span><div class="acoes">${p.proximos.map((s) =>
          `<button data-pedido="${p.id}" data-status="${s}" class="${s === 'cancelado' ? 'perigo' : ''}">${
            { pago: 'Marcar pago', enviado: 'Enviar', entregue: 'Entregar', cancelado: 'Cancelar' }[s]}</button>`).join('')}</div></td></tr>`));
    acao('[data-pedido]', (d) => api(`/admin/pedidos/${d.pedido}`, 'PATCH', { status: d.status }));
  },

  async clientes(main) {
    const lista = await api('/admin/clientes');
    main.innerHTML = '<h2>Clientes</h2>' + tabela(['ID', 'Cliente', 'Endereços', 'Pedidos', ''],
      lista.map((c) => `<tr><td>${c.id}</td>
        <td>${esc(c.nome)}<br><span class="suave">${esc(c.email)} ${esc(c.telefone)}</span></td>
        <td class="suave">${esc(c.enderecos || '—')}</td><td>${c.pedidos}</td>
        <td><button class="perigo" data-excluir="${c.id}">Excluir</button></td></tr>`));
    acao('[data-excluir]', (d) => api(`/admin/clientes/${d.excluir}`, 'DELETE'));
  },
};

const mostrar = iniciarAbas(telas);
mostrar('resumo');
