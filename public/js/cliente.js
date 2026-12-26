if (!sessao.ler()) location.href = '/';

let carrinho = {};   // { produto_id: { produto, quantidade } }
let chave;           // carrinho separado por cliente

function salvar() {
  sessionStorage.setItem(chave, JSON.stringify(carrinho));
  $('#qtd').textContent = Object.values(carrinho).reduce((s, i) => s + i.quantidade, 0);
}

const CAMPOS = [['cep', 'CEP', 10], ['logradouro', 'Logradouro', 150], ['numero', 'Número', 20],
  ['complemento', 'Complemento', 100], ['bairro', 'Bairro', 100], ['cidade', 'Cidade', 100], ['estado', 'Estado', 50]];

const telas = {
  async loja(main) {
    const produtos = await api('/produtos');
    main.innerHTML = `<h2>Produtos</h2>
      <input id="busca" placeholder="Buscar por nome, cor ou tamanho" style="margin-bottom:14px">
      <div class="grade">${produtos.map((p) => `
        <article class="cartao" data-texto="${esc(`${p.nome} ${p.cor || ''} ${p.tamanho || ''}`.toLowerCase())}">
          ${p.imagem_url ? `<img src="${esc(p.imagem_url)}" alt="${esc(p.nome)}">` : ''}
          <h3>${esc(p.nome)}</h3><span class="suave">${esc(variacao(p))}</span>
          <span class="suave">${esc(p.descricao)}</span>
          <span class="preco">${moeda(p.valor_unitario)}</span>
          <span class="suave">${p.disponivel ? `${p.disponivel} disponíveis` : 'Esgotado'}</span>
          <div class="acoes"><button class="primario" data-add="${p.id}" ${p.disponivel ? '' : 'disabled'}>Adicionar ao carrinho</button></div>
        </article>`).join('') || '<p>Nenhum produto ativo.</p>'}</div>`;
    $('#busca').oninput = (ev) => main.querySelectorAll('[data-texto]').forEach((el) => {
      el.hidden = !el.dataset.texto.includes(ev.target.value.toLowerCase());
    });
    main.querySelectorAll('[data-add]').forEach((b) => {
      b.onclick = () => {
        const p = produtos.find((x) => x.id === Number(b.dataset.add));
        const atual = carrinho[p.id]?.quantidade || 0;
        if (atual >= p.disponivel) return avisar('Você já colocou todo o estoque disponível no carrinho.', true);
        carrinho[p.id] = { produto: p, quantidade: atual + 1 };
        salvar();
        avisar('Adicionado ao carrinho.');
      };
    });
  },

  async carrinho(main) {
    const [produtos, enderecos] = await Promise.all([api('/produtos'), api('/cliente/enderecos')]);
    // Atualiza preço e disponibilidade com o que está no banco agora.
    for (const id of Object.keys(carrinho)) {
      const p = produtos.find((x) => x.id === Number(id));
      if (p) carrinho[id].produto = p; else delete carrinho[id];
    }
    salvar();
    const itens = Object.values(carrinho);
    if (!itens.length) { main.innerHTML = '<h2>Carrinho</h2><p>Seu carrinho está vazio.</p>'; return; }
    const total = itens.reduce((s, i) => s + i.quantidade * i.produto.valor_unitario, 0);
    main.innerHTML = `<h2>Carrinho</h2><div class="cartao rolagem"><table>
        <tr><th>Produto</th><th>Preço</th><th>Qtd.</th><th>Subtotal</th><th></th></tr>
        ${itens.map(({ produto: p, quantidade }) => `<tr>
          <td>${esc(p.nome)}<br><span class="suave">${esc(variacao(p))} · ${p.disponivel} disponíveis</span></td>
          <td>${moeda(p.valor_unitario)}</td>
          <td><input type="number" min="1" value="${quantidade}" data-qtd="${p.id}" style="width:80px"></td>
          <td>${moeda(quantidade * p.valor_unitario)}</td>
          <td><button class="perigo" data-remover="${p.id}">Remover</button></td></tr>`).join('')}
      </table><p class="preco">Total: ${moeda(total)}</p></div>
      <div class="cartao">${enderecos.length
        ? `<label>Endereço de entrega <select id="endereco">${enderecos.map((e) =>
            `<option value="${e.id}">${esc(`${e.logradouro}, ${e.numero} - ${e.bairro}, ${e.cidade}/${e.estado}`)}</option>`).join('')}</select></label>
           <p><button class="primario" id="finalizar">Finalizar pedido</button></p>`
        : '<p>Cadastre um endereço na aba <b>Endereços</b> para finalizar o pedido.</p>'}</div>`;
    main.querySelectorAll('[data-qtd]').forEach((input) => {
      input.onchange = () => {
        carrinho[input.dataset.qtd].quantidade = Math.max(1, Math.floor(Number(input.value)) || 1);
        salvar();
        mostrar('carrinho');
      };
    });
    main.querySelectorAll('[data-remover]').forEach((b) => {
      b.onclick = () => { delete carrinho[b.dataset.remover]; salvar(); mostrar('carrinho'); };
    });
    const botao = $('#finalizar');
    if (botao) botao.onclick = async () => {
      botao.disabled = true;
      await tentar(async () => {
        const pedido = await api('/cliente/pedidos', 'POST', {
          endereco_id: $('#endereco').value,
          itens: Object.values(carrinho).map((i) => ({ produto_id: i.produto.id, quantidade: i.quantidade })),
        });
        carrinho = {};
        salvar();
        avisar(`Pedido #${pedido.id} criado.`);
        await mostrar('pedidos');
      });
      botao.disabled = false;
    };
  },

  async pedidos(main) {
    const lista = await api('/cliente/pedidos');
    main.innerHTML = '<h2>Meus pedidos</h2>' + (lista.map((p) => `<article class="cartao">
      <h3>Pedido #${p.id} <span class="selo ${p.status}">${p.status}</span></h3>
      <p class="suave">${data(p.data_pedido)} · ${esc(`${p.logradouro}, ${p.numero} - ${p.cidade}/${p.estado}`)}</p>
      ${p.itens.map((i) => `<div>${i.quantidade} × ${esc(i.nome)} <span class="suave">${esc(variacao(i))}</span> — ${moeda(i.valor_unitario)}</div>`).join('')}
      <p class="preco">${moeda(p.valor_total)}</p>
      ${p.status === 'pendente' ? `<div class="acoes">
        <button class="primario" data-acao="pagar" data-id="${p.id}">Pagar (simulado)</button>
        <button class="perigo" data-acao="cancelar" data-id="${p.id}">Cancelar pedido</button></div>` : ''}
      </article>`).join('') || '<p>Você ainda não fez pedidos.</p>');
    main.querySelectorAll('[data-acao]').forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        await tentar(async () => {
          await api(`/cliente/pedidos/${b.dataset.id}/${b.dataset.acao}`, 'POST');
          avisar('Pedido atualizado.');
        });
        mostrar('pedidos');
      };
    });
  },

  async enderecos(main) {
    const lista = await api('/cliente/enderecos');
    main.innerHTML = `<h2>Endereços</h2>
      ${lista.map((e) => `<div class="cartao">
        <p>${esc(`${e.logradouro}, ${e.numero} ${e.complemento || ''} - ${e.bairro}, ${e.cidade}/${e.estado} - ${e.cep}`)}</p>
        ${e.em_uso ? '<span class="suave">Usado em pedido (não pode ser alterado).</span>'
          : `<div class="acoes"><button data-editar="${e.id}">Editar</button><button class="perigo" data-excluir="${e.id}">Excluir</button></div>`}
      </div>`).join('')}
      <div class="cartao"><h3 id="titulo">Novo endereço</h3><form id="form" class="form">
        ${CAMPOS.map(([n, rotulo, max]) => `<label>${rotulo}<input name="${n}" maxlength="${max}" ${n === 'complemento' ? '' : 'required'}></label>`).join('')}
        <button class="primario">Salvar</button></form></div>`;
    const form = $('#form');
    let editando = null;
    form.onsubmit = (ev) => {
      ev.preventDefault();
      tentar(async () => {
        await api('/cliente/enderecos' + (editando ? `/${editando}` : ''), editando ? 'PUT' : 'POST', dadosForm(form));
        avisar('Endereço salvo.');
        await mostrar('enderecos');
      });
    };
    main.querySelectorAll('[data-editar]').forEach((b) => {
      b.onclick = () => {
        const e = lista.find((x) => x.id === Number(b.dataset.editar));
        editando = e.id;
        CAMPOS.forEach(([n]) => { form.elements[n].value = e[n] || ''; });
        $('#titulo').textContent = 'Editar endereço';
        form.scrollIntoView();
      };
    });
    main.querySelectorAll('[data-excluir]').forEach((b) => {
      b.onclick = () => tentar(async () => {
        await api(`/cliente/enderecos/${b.dataset.excluir}`, 'DELETE');
        await mostrar('enderecos');
      });
    });
  },

  async perfil(main) {
    const c = await api('/cliente/perfil');
    main.innerHTML = `<h2>Meu perfil</h2><div class="cartao"><form id="form" class="form">
      <label>Nome<input name="nome" value="${esc(c.nome)}" maxlength="100" required></label>
      <label>E-mail<input name="email" type="email" value="${esc(c.email)}" maxlength="150" required></label>
      <label>Telefone<input name="telefone" value="${esc(c.telefone)}" maxlength="20"></label>
      <button class="primario">Salvar</button></form></div>`;
    $('#form').onsubmit = (ev) => {
      ev.preventDefault();
      tentar(async () => { await api('/cliente/perfil', 'PUT', dadosForm(ev.target)); avisar('Perfil atualizado.'); });
    };
  },
};

const mostrar = iniciarAbas(telas);
tentar(async () => {
  const eu = await api('/cliente/perfil');
  chave = `carrinho-${eu.id}`;
  carrinho = JSON.parse(sessionStorage.getItem(chave) || '{}');
  salvar();
  await mostrar('loja');
});
