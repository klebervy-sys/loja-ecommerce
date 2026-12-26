# Loja de testes: Node.js + Express + Supabase PostgreSQL

Telas em HTML, CSS e JavaScript para **cliente** e **administrador**, sobre o seu modelo
(`database/schema.sql` é uma cópia sem alterações do seu script).

## Como rodar (Node.js 18 ou superior)

1. Crie um projeto no Supabase (de preferência um novo, só para testes).
2. `npm install`
3. Copie `.env.example` para `.env` e preencha `DATABASE_URL` (botão **Connect** > Session pooler) e `ADMIN_SENHA`.
4. `npm run db:setup` cria tabelas e triggers. **O script apaga as tabelas de mesmo nome**;
   se já existirem, é preciso confirmar com `npm run db:setup -- --apagar`.
5. No SQL Editor do Supabase, rode `database/seguranca_supabase_opcional.sql` (recomendado).
6. `npm run db:seed` (opcional): produtos, estoque e o cliente `cliente@teste.com`.
7. `npm start` e abra http://localhost:3000

Cada aba do navegador tem sua própria sessão: abra uma como cliente e outra como administrador.

## Publicar no Render (apenas para testes)

Web Service a partir do repositório no GitHub. Build: `npm install`. Start: `npm start`.
Variáveis: `DATABASE_URL`, `ADMIN_SENHA`, `SESSION_SECRET` e `SITE_SENHA`.
O site pede `SITE_SENHA` ao abrir (o usuário pode ser qualquer um).

## Perfis

| Cliente (entra com o e-mail) | Administrador (entra com `ADMIN_SENHA`) |
|---|---|
| Cadastro e perfil | Resumo (faturamento, status, estoque baixo) |
| Endereços | Produtos: criar, editar, ativar/inativar, excluir |
| Catálogo, busca e carrinho | Estoque: entrada, saída, transferência Matriz/Filial |
| Pedido, pagamento simulado, cancelamento | Histórico de movimentações |
| Meus pedidos | Pedidos (status) e clientes |

## Roteiro de teste

1. Admin: crie um produto. Em Estoque aparecem Matriz e Filial zerados (trigger).
2. Dê entrada na **Filial**. Na loja ele segue esgotado, pois a venda sai só da Matriz.
3. Transfira para a Matriz. O produto fica disponível.
4. Cliente: compre. Confira o total do pedido e a baixa em Movimentações (triggers).
5. Cancele um pedido pendente. O estoque volta com uma movimentação de entrada.
6. Admin: Marcar pago > Enviar > Entregar.
7. Tente excluir um produto ou cliente com pedidos: o banco bloqueia (RESTRICT).

## Regras que estão no backend (não no banco)

- Fluxo: pendente > pago > enviado > entregue; cancelamento só de pendente ou pago.
- O cliente só cancela pedido pendente.
- Cancelar devolve o estoque à Matriz (suas triggers só tratam a baixa).
- O preço do item é lido do banco na hora da compra.
- O endereço de entrega precisa ser do próprio cliente.
- Endereço já usado em pedido não pode ser editado.

Alterações feitas direto no SQL Editor não passam por essas regras.

## Limitações: é um ambiente de testes

- O cliente entra **só com o e-mail**, porque o modelo não tem senha. Por isso, localmente o servidor aceita só `localhost` e, publicado, exige `SITE_SENHA`.
- A senha de administrador é única e não há limite de tentativas.
- A conexão é criptografada, mas o certificado só é validado se `DB_CA_CERT` for definido.

## Sugestões para um e-commerce real (não implementadas)

**Segurança**
- Autenticação (ex.: Supabase Auth) e perfis de acesso; HTTPS e limite de tentativas de login.

**Modelo de dados**
- `endereco_id` obrigatório e garantia de que pertence ao cliente do pedido.
- Copiar o endereço para o pedido, preservando o histórico.
- Separar produto e variação (SKU por tamanho e cor) e criar categorias e várias imagens.
- Tabela de locais de estoque no lugar do texto 'Matriz'/'Filial'.
- Ligar a movimentação ao pedido e registrar motivo e responsável.
- `TIMESTAMPTZ` no lugar de `TIMESTAMP`.
- Índices nas chaves estrangeiras (o PostgreSQL não os cria sozinho).

**Triggers**
- Recalcular o total também em UPDATE e DELETE de itens.
- Tratar o estorno de estoque no banco quando o pedido for cancelado.
- Na saída, baixar com um único `UPDATE ... WHERE quantidade >= x`. Hoje, em disputa simultânea,
  quem barra a venda a mais pode ser o `CHECK`, com uma mensagem menos clara.

**Negócio**
- Gateway de pagamento, frete, reserva de estoque com prazo, cupons, histórico de status,
  e-mails de confirmação, devoluções, paginação, backups e LGPD.

## Teste automático (opcional)

Apaga e recria as tabelas. Use um banco **descartável**:

    TEST_DATABASE_URL=postgresql://... npm test

No PowerShell: `$env:TEST_DATABASE_URL="postgresql://..."; npm test`
