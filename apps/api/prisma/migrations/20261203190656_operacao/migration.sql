-- AlterTable
ALTER TABLE "Despesa" ADD COLUMN     "atividadeId" TEXT,
ADD COLUMN     "origem" TEXT,
ADD COLUMN     "pagamentoId" TEXT;

-- CreateTable
CREATE TABLE "Funcionario" (
    "id" TEXT NOT NULL,
    "propriedadeId" TEXT NOT NULL,
    "usuarioId" TEXT,
    "nome" TEXT NOT NULL,
    "funcao" TEXT NOT NULL,
    "contratacao" TEXT NOT NULL,
    "dataContratacao" DATE,
    "observacoes" TEXT,
    "arquivadoEm" TIMESTAMP(3),

    CONSTRAINT "Funcionario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Remuneracao" (
    "id" TEXT NOT NULL,
    "funcionarioId" TEXT NOT NULL,
    "modalidade" TEXT NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "maquinaId" TEXT,
    "tipoServico" TEXT,
    "vigenteDe" DATE NOT NULL,

    CONSTRAINT "Remuneracao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Atribuicao" (
    "id" TEXT NOT NULL,
    "talhaoId" TEXT NOT NULL,
    "funcionarioId" TEXT NOT NULL,
    "inicio" DATE NOT NULL,
    "fim" DATE,

    CONSTRAINT "Atribuicao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Maquina" (
    "id" TEXT NOT NULL,
    "propriedadeId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "marca" TEXT,
    "modelo" TEXT,
    "ano" INTEGER,
    "horimetro" DECIMAL(13,4),
    "consumoMedio" DECIMAL(13,4),
    "precoCombustivel" DECIMAL(14,2),
    "manutencaoHora" DECIMAL(14,2),
    "lubrificanteHora" DECIMAL(14,2),
    "pecasHora" DECIMAL(14,2),
    "valorAquisicao" DECIMAL(14,2),
    "valorResidual" DECIMAL(14,2),
    "vidaUtilHoras" INTEGER,
    "ultimaManutencao" DATE,
    "horimetroManutencao" DECIMAL(13,4),
    "intervaloManutencaoHoras" INTEGER,
    "intervaloManutencaoDias" INTEGER,
    "arquivadaEm" TIMESTAMP(3),

    CONSTRAINT "Maquina_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Atividade" (
    "id" TEXT NOT NULL,
    "propriedadeId" TEXT NOT NULL,
    "safraId" TEXT NOT NULL,
    "talhaoId" TEXT,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "tipo" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "horario" TEXT,
    "prazo" DATE NOT NULL,
    "prioridade" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "motivo" TEXT,
    "responsavelId" TEXT,
    "maquinaId" TEXT,
    "custoPrevisto" DECIMAL(14,2),
    "observacoes" TEXT,
    "conclusao" TEXT,
    "concluidaEm" DATE,
    "hectares" DECIMAL(13,4),
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Atividade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProdutoAtividade" (
    "id" TEXT NOT NULL,
    "atividadeId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "quantidade" DECIMAL(13,4),
    "unidade" TEXT,
    "dose" TEXT,
    "carenciaDias" INTEGER,
    "reentradaHoras" INTEGER,

    CONSTRAINT "ProdutoAtividade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Apontamento" (
    "id" TEXT NOT NULL,
    "safraId" TEXT NOT NULL,
    "funcionarioId" TEXT NOT NULL,
    "talhaoId" TEXT,
    "atividadeId" TEXT,
    "maquinaId" TEXT,
    "inicioEm" TIMESTAMP(3) NOT NULL,
    "fimEm" TIMESTAMP(3) NOT NULL,
    "horas" DECIMAL(9,4) NOT NULL,
    "modalidade" TEXT NOT NULL,
    "valorUnitario" DECIMAL(14,2),
    "adicionais" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2),
    "observacoes" TEXT,
    "pagamentoId" TEXT,
    "canceladoEm" TIMESTAMP(3),

    CONSTRAINT "Apontamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pagamento" (
    "id" TEXT NOT NULL,
    "safraId" TEXT NOT NULL,
    "funcionarioId" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "de" DATE NOT NULL,
    "ate" DATE NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "observacoes" TEXT,
    "canceladoEm" TIMESTAMP(3),

    CONSTRAINT "Pagamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsoMaquina" (
    "id" TEXT NOT NULL,
    "safraId" TEXT NOT NULL,
    "maquinaId" TEXT NOT NULL,
    "implementoId" TEXT,
    "funcionarioId" TEXT,
    "talhaoId" TEXT,
    "atividadeId" TEXT,
    "inicioEm" TIMESTAMP(3) NOT NULL,
    "fimEm" TIMESTAMP(3) NOT NULL,
    "horas" DECIMAL(9,4) NOT NULL,
    "horimetroInicial" DECIMAL(13,4),
    "horimetroFinal" DECIMAL(13,4),
    "area" DECIMAL(13,4),
    "combustivel" DECIMAL(13,4),
    "precoLitro" DECIMAL(14,2),
    "observacoes" TEXT,
    "canceladoEm" TIMESTAMP(3),

    CONSTRAINT "UsoMaquina_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Funcionario_propriedadeId_usuarioId_key" ON "Funcionario"("propriedadeId", "usuarioId");

-- CreateIndex
CREATE INDEX "Atividade_safraId_idx" ON "Atividade"("safraId");

-- CreateIndex
CREATE INDEX "Atividade_propriedadeId_data_idx" ON "Atividade"("propriedadeId", "data");

-- CreateIndex
CREATE INDEX "Apontamento_safraId_idx" ON "Apontamento"("safraId");

-- CreateIndex
CREATE INDEX "Apontamento_funcionarioId_inicioEm_idx" ON "Apontamento"("funcionarioId", "inicioEm");

-- CreateIndex
CREATE INDEX "UsoMaquina_safraId_idx" ON "UsoMaquina"("safraId");

-- CreateIndex
CREATE INDEX "UsoMaquina_maquinaId_inicioEm_idx" ON "UsoMaquina"("maquinaId", "inicioEm");

-- AddForeignKey
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_atividadeId_fkey" FOREIGN KEY ("atividadeId") REFERENCES "Atividade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "Pagamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Funcionario" ADD CONSTRAINT "Funcionario_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Funcionario" ADD CONSTRAINT "Funcionario_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remuneracao" ADD CONSTRAINT "Remuneracao_funcionarioId_fkey" FOREIGN KEY ("funcionarioId") REFERENCES "Funcionario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remuneracao" ADD CONSTRAINT "Remuneracao_maquinaId_fkey" FOREIGN KEY ("maquinaId") REFERENCES "Maquina"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Atribuicao" ADD CONSTRAINT "Atribuicao_talhaoId_fkey" FOREIGN KEY ("talhaoId") REFERENCES "Talhao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Atribuicao" ADD CONSTRAINT "Atribuicao_funcionarioId_fkey" FOREIGN KEY ("funcionarioId") REFERENCES "Funcionario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Maquina" ADD CONSTRAINT "Maquina_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Atividade" ADD CONSTRAINT "Atividade_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Atividade" ADD CONSTRAINT "Atividade_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "Safra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Atividade" ADD CONSTRAINT "Atividade_talhaoId_fkey" FOREIGN KEY ("talhaoId") REFERENCES "Talhao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Atividade" ADD CONSTRAINT "Atividade_responsavelId_fkey" FOREIGN KEY ("responsavelId") REFERENCES "Funcionario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Atividade" ADD CONSTRAINT "Atividade_maquinaId_fkey" FOREIGN KEY ("maquinaId") REFERENCES "Maquina"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProdutoAtividade" ADD CONSTRAINT "ProdutoAtividade_atividadeId_fkey" FOREIGN KEY ("atividadeId") REFERENCES "Atividade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Apontamento" ADD CONSTRAINT "Apontamento_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "Safra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Apontamento" ADD CONSTRAINT "Apontamento_funcionarioId_fkey" FOREIGN KEY ("funcionarioId") REFERENCES "Funcionario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Apontamento" ADD CONSTRAINT "Apontamento_talhaoId_fkey" FOREIGN KEY ("talhaoId") REFERENCES "Talhao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Apontamento" ADD CONSTRAINT "Apontamento_atividadeId_fkey" FOREIGN KEY ("atividadeId") REFERENCES "Atividade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Apontamento" ADD CONSTRAINT "Apontamento_maquinaId_fkey" FOREIGN KEY ("maquinaId") REFERENCES "Maquina"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Apontamento" ADD CONSTRAINT "Apontamento_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "Pagamento"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pagamento" ADD CONSTRAINT "Pagamento_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "Safra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pagamento" ADD CONSTRAINT "Pagamento_funcionarioId_fkey" FOREIGN KEY ("funcionarioId") REFERENCES "Funcionario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsoMaquina" ADD CONSTRAINT "UsoMaquina_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "Safra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsoMaquina" ADD CONSTRAINT "UsoMaquina_maquinaId_fkey" FOREIGN KEY ("maquinaId") REFERENCES "Maquina"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsoMaquina" ADD CONSTRAINT "UsoMaquina_implementoId_fkey" FOREIGN KEY ("implementoId") REFERENCES "Maquina"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsoMaquina" ADD CONSTRAINT "UsoMaquina_funcionarioId_fkey" FOREIGN KEY ("funcionarioId") REFERENCES "Funcionario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsoMaquina" ADD CONSTRAINT "UsoMaquina_talhaoId_fkey" FOREIGN KEY ("talhaoId") REFERENCES "Talhao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsoMaquina" ADD CONSTRAINT "UsoMaquina_atividadeId_fkey" FOREIGN KEY ("atividadeId") REFERENCES "Atividade"("id") ON DELETE SET NULL ON UPDATE CASCADE;
