function ligar(id, url, destino) {
  $(id).onsubmit = (ev) => {
    ev.preventDefault();
    tentar(async () => {
      const { token } = await api(url, 'POST', dadosForm(ev.target));
      sessao.gravar(token);
      location.href = destino;
    });
  };
}
ligar('#login', '/login/cliente', '/cliente.html');
ligar('#cadastro', '/cadastro', '/cliente.html');
ligar('#admin', '/login/admin', '/admin.html');
