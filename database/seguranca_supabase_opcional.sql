-- RECOMENDADO no Supabase (rode no SQL Editor depois de criar as tabelas).
-- Não cria tabelas, atributos nem funções. Apenas liga o Row Level Security para que a
-- API pública do Supabase (chave anon) não consiga ler nem alterar os dados.
-- O backend Node continua funcionando, pois conecta como dono das tabelas (usuário postgres).
-- Rode de novo sempre que recriar as tabelas.
ALTER TABLE cliente              ENABLE ROW LEVEL SECURITY;
ALTER TABLE endereco             ENABLE ROW LEVEL SECURITY;
ALTER TABLE produto              ENABLE ROW LEVEL SECURITY;
ALTER TABLE estoque              ENABLE ROW LEVEL SECURITY;
ALTER TABLE movimentacao_estoque ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedido               ENABLE ROW LEVEL SECURITY;
ALTER TABLE itens_pedido         ENABLE ROW LEVEL SECURITY;
