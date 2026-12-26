class ErroHttp extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}

function id(valor) {
  const n = Number(valor);
  if (!Number.isSafeInteger(n) || n <= 0) throw new ErroHttp(400, 'Identificador inválido.');
  return n;
}

function inteiroPositivo(valor, campo = 'Quantidade') {
  const n = Number(valor);
  if (!Number.isInteger(n) || n <= 0 || n > 1000000) throw new ErroHttp(400, `${campo} deve ser um número inteiro maior que zero.`);
  return n;
}

function texto(valor, campo, max, obrigatorio = true) {
  const t = String(valor ?? '').trim();
  if (!t) {
    if (obrigatorio) throw new ErroHttp(400, `Preencha o campo ${campo}.`);
    return null;
  }
  if (max && t.length > max) throw new ErroHttp(400, `O campo ${campo} aceita até ${max} caracteres.`);
  return t;
}

function email(valor) {
  const e = texto(valor, 'e-mail', 150).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new ErroHttp(400, 'E-mail inválido.');
  return e;
}

module.exports = { ErroHttp, id, inteiroPositivo, texto, email };
