// Sessão simples: token assinado (HMAC). O modelo não tem senha nem perfil, então:
//  - cliente entra apenas com o e-mail cadastrado (SOMENTE PARA TESTES);
//  - administrador entra com a senha ADMIN_SENHA do arquivo .env.
const crypto = require('crypto');
const { ErroHttp } = require('./util');

const segredo = () => process.env.SESSION_SECRET || (segredo.gerado ||= crypto.randomBytes(32).toString('hex'));
const assinar = (dados) => crypto.createHmac('sha256', segredo()).update(dados).digest('base64url');

function criarToken(perfil, clienteId) {
  const dados = Buffer.from(JSON.stringify({ perfil, clienteId, exp: Date.now() + 8 * 3600e3 })).toString('base64url');
  return `${dados}.${assinar(dados)}`;
}

function iguais(a, b) {
  const h = (v) => crypto.createHash('sha256').update(String(v)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

const exigir = (perfil) => (req, res, next) => {
  const [dados, assinatura] = String(req.headers['x-sessao'] || '').split('.');
  if (!dados || !assinatura || !iguais(assinatura, assinar(dados))) return next(new ErroHttp(401, 'Faça login para continuar.'));
  const sessao = JSON.parse(Buffer.from(dados, 'base64url').toString());
  if (sessao.exp < Date.now()) return next(new ErroHttp(401, 'Sessão expirada.'));
  if (sessao.perfil !== perfil) return next(new ErroHttp(403, 'Seu perfil não tem acesso a esta área.'));
  req.sessao = sessao;
  next();
};

module.exports = { criarToken, iguais, exigir };
