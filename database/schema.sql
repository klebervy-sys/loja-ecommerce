-- =====================================================
-- 1. LIMPEZA DO BANCO PARA NOVOS TESTES
-- =====================================================

DROP TABLE IF EXISTS movimentacao_estoque CASCADE;
DROP TABLE IF EXISTS itens_pedido CASCADE;
DROP TABLE IF EXISTS pedido CASCADE;
DROP TABLE IF EXISTS estoque CASCADE;
DROP TABLE IF EXISTS endereco CASCADE;
DROP TABLE IF EXISTS produto CASCADE;
DROP TABLE IF EXISTS cliente CASCADE;


-- =====================================================
-- 2. CLIENTE
-- Tabela independente
-- =====================================================

CREATE TABLE cliente (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    telefone VARCHAR(20),
    email VARCHAR(150) NOT NULL UNIQUE
);

CREATE TABLE endereco (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cliente_id BIGINT NOT NULL,
    cep VARCHAR(10) NOT NULL,
    logradouro VARCHAR(150) NOT NULL,
    numero VARCHAR(20) NOT NULL,
    complemento VARCHAR(100),
    bairro VARCHAR(100) NOT NULL,
    cidade VARCHAR(100) NOT NULL,
    estado VARCHAR(50) NOT NULL,

    FOREIGN KEY (cliente_id)
        REFERENCES cliente(id)
        ON DELETE RESTRICT
);

-- =====================================================
-- 3. PRODUTO
-- Tabela independente
-- =====================================================

CREATE TABLE produto (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    descricao TEXT,
    tamanho VARCHAR(30),
    cor VARCHAR(50),
    imagem_url TEXT,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    valor_unitario NUMERIC(10,2) NOT NULL
        CHECK (valor_unitario >= 0)
);

-- =====================================================
-- 5. ESTOQUE
-- Relacionamento: PRODUTO 1:N ESTOQUE
-- =====================================================

CREATE TABLE estoque (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    produto_id BIGINT NOT NULL,
    local VARCHAR(100) NOT NULL,
    quantidade INTEGER NOT NULL DEFAULT 0
        CHECK (quantidade >= 0),

    FOREIGN KEY (produto_id)
        REFERENCES produto(id)
        ON DELETE RESTRICT,

    UNIQUE (produto_id, local)
);

CREATE TABLE movimentacao_estoque (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    estoque_id BIGINT NOT NULL,
    tipo VARCHAR(10) NOT NULL,
    quantidade INTEGER NOT NULL
        CHECK (quantidade > 0),
    data_movimentacao TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (estoque_id)
        REFERENCES estoque(id)
        ON DELETE RESTRICT,

    CHECK (tipo IN ('entrada', 'saida'))
);


-- =====================================================
-- 6. PEDIDO
-- Relacionamento: CLIENTE 1:N PEDIDO
-- Relacionamento: ENDERECO 1:N PEDIDO
-- =====================================================

CREATE TABLE pedido (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cliente_id BIGINT NOT NULL,
    endereco_id BIGINT,
    data_pedido TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(30) NOT NULL DEFAULT 'pendente',
    valor_total NUMERIC(10,2) NOT NULL DEFAULT 0
        CHECK (valor_total >= 0),

    FOREIGN KEY (cliente_id)
        REFERENCES cliente(id)
        ON DELETE RESTRICT,

    FOREIGN KEY (endereco_id)
        REFERENCES endereco(id)
        ON DELETE RESTRICT,

    CHECK (
        status IN (
            'pendente',
            'pago',
            'enviado',
            'entregue',
            'cancelado'
        )
    )
);


-- =====================================================
-- 7. ITENS_PEDIDO
-- Relacionamento: PEDIDO 1:N ITENS_PEDIDO
-- Relacionamento: PRODUTO 1:N ITENS_PEDIDO
-- =====================================================

CREATE TABLE itens_pedido (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pedido_id BIGINT NOT NULL,
    produto_id BIGINT NOT NULL,
    quantidade INTEGER NOT NULL
        CHECK (quantidade > 0),
    valor_unitario NUMERIC(10,2) NOT NULL
        CHECK (valor_unitario >= 0),

    FOREIGN KEY (pedido_id)
        REFERENCES pedido(id)
        ON DELETE RESTRICT,

    FOREIGN KEY (produto_id)
        REFERENCES produto(id)
        ON DELETE RESTRICT,

    UNIQUE (pedido_id, produto_id)
);

CREATE OR REPLACE FUNCTION fn_criar_estoque_inicial()
RETURNS TRIGGER
LANGUAGE plpgsql
AS '
BEGIN
    INSERT INTO estoque (produto_id, local, quantidade)
    VALUES 
        (NEW.id, ''Matriz'', 0),
        (NEW.id, ''Filial'', 0);
    RETURN NEW;
END;
';

CREATE TRIGGER trg_after_insert_produto
AFTER INSERT ON produto
FOR EACH ROW
EXECUTE FUNCTION fn_criar_estoque_inicial();

CREATE OR REPLACE FUNCTION fn_atualizar_saldo_estoque()
RETURNS TRIGGER
LANGUAGE plpgsql
AS '
BEGIN
    IF NEW.tipo = ''entrada'' THEN
        UPDATE estoque
        SET quantidade = quantidade + NEW.quantidade
        WHERE id = NEW.estoque_id;

    ELSIF NEW.tipo = ''saida'' THEN
        -- Verifica se há saldo suficiente antes de dar baixa
        IF (SELECT quantidade FROM estoque WHERE id = NEW.estoque_id) < NEW.quantidade THEN
            RAISE EXCEPTION ''Saldo insuficiente no estoque para realizar a saída.'';
        END IF;

        UPDATE estoque
        SET quantidade = quantidade - NEW.quantidade
        WHERE id = NEW.estoque_id;
    END IF;

    RETURN NEW;
END;
';

CREATE TRIGGER trg_after_insert_movimentacao
AFTER INSERT ON movimentacao_estoque
FOR EACH ROW
EXECUTE FUNCTION fn_atualizar_saldo_estoque();


-- 1. Trigger para calcular e atualizar o valor_total do pedido
CREATE OR REPLACE FUNCTION fn_atualizar_total_pedido()
RETURNS TRIGGER
LANGUAGE plpgsql
AS '
BEGIN
    UPDATE pedido
    SET valor_total = (
        SELECT COALESCE(SUM(quantidade * valor_unitario), 0)
        FROM itens_pedido
        WHERE pedido_id = NEW.pedido_id
    )
    WHERE id = NEW.pedido_id;

    RETURN NEW;
END;
';

CREATE TRIGGER trg_after_insert_itens_pedido_total
AFTER INSERT ON itens_pedido
FOR EACH ROW
EXECUTE FUNCTION fn_atualizar_total_pedido();

-- 2. Trigger para dar baixa automática no estoque (ex.: saindo da 'Matriz')
CREATE OR REPLACE FUNCTION fn_baixar_estoque_venda()
RETURNS TRIGGER
LANGUAGE plpgsql
AS '
DECLARE
    v_estoque_id BIGINT;
BEGIN
    SELECT id INTO v_estoque_id
    FROM estoque
    WHERE produto_id = NEW.produto_id
      AND local = ''Matriz'';

    IF v_estoque_id IS NULL THEN
        RAISE EXCEPTION ''Estoque Matriz não encontrado para o produto %'', NEW.produto_id;
    END IF;

    INSERT INTO movimentacao_estoque (estoque_id, tipo, quantidade)
    VALUES (v_estoque_id, ''saida'', NEW.quantidade);

    RETURN NEW;
END;
';

CREATE TRIGGER trg_after_insert_itens_pedido_estoque
AFTER INSERT ON itens_pedido
FOR EACH ROW
EXECUTE FUNCTION fn_baixar_estoque_venda();