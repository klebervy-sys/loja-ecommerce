// Funções compartilhadas pelas três telas.
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const moeda = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const data = (v) => new Date(v).toLocaleString('pt-BR');
const variacao = (p) => [p.tamanho, p.cor].filter(Boolean).join(' · ');
const dadosForm = (form) => Object.fromEntries(new FormData(form));

// sessionStorage: cada aba tem sua sessão, então dá para testar cliente e admin ao mesmo tempo.
const sessao = {
  ler: () => sessionStorage.getItem('token'),
  gravar: (t) => sessionStorage.setItem('token', t),
  sair() { sessionStorage.removeItem('token'); location.href = '/'; },
};

let timer;
function avisar(msg, erro = false) {
  const el = $('#aviso');
  el.textContent = msg;
  el.className = erro ? 'erro' : '';
  el.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { el.hidden = true; }, 4500);
}

async function api(url, metodo = 'GET', corpo) {
  const r = await fetch('/api' + url, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', 'X-Sessao': sessao.ler() || '' },
    body: corpo && JSON.stringify(corpo),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) {
    if ((r.status === 401 || r.status === 403) && !url.startsWith('/login')) sessao.sair();
    throw new Error(json.erro || 'Falha na requisição.');
  }
  return json;
}

// Executa uma ação e mostra o erro na tela se falhar.
async function tentar(fn) {
  try { await fn(); } catch (e) { avisar(e.message, true); }
}

// Troca de abas: cada botão data-aba chama a função que desenha a tela.
let abaAtual;
function iniciarAbas(telas) {
  const mostrar = (nome) => tentar(async () => {
    abaAtual = nome;
    document.querySelectorAll('[data-aba]').forEach((b) => b.classList.toggle('ativo', b.dataset.aba === nome));
    await telas[nome]($('main'));
  });
  document.querySelectorAll('[data-aba]').forEach((b) => { b.onclick = () => mostrar(b.dataset.aba); });
  $('#sair').onclick = () => sessao.sair();
  return mostrar;
}
