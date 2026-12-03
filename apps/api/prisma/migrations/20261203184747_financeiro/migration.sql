-- AlterTable
ALTER TABLE "Propriedade" ADD COLUMN     "amortizacaoAnos" INTEGER;

-- AlterTable
ALTER TABLE "Safra" ADD COLUMN     "colheitaConcluidaEm" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Despesa" (
    "id" TEXT NOT NULL,
    "propriedadeId" TEXT NOT NULL,
    "safraId" TEXT NOT NULL,
    "talhaoId" TEXT,
    "descricao" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "natureza" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "apropriacao" TEXT NOT NULL,
    "comportamento" TEXT NOT NULL,
    "criterio" TEXT NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "data" DATE NOT NULL,
    "vencimento" DATE,
    "pagamento" DATE,
    "quantidade" DECIMAL(13,4),
    "unidade" TEXT,
    "fornecedor" TEXT,
    "formaPagamento" TEXT,
    "observacoes" TEXT,
    "canceladaEm" TIMESTAMP(3),
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Despesa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateioDespesa" (
    "despesaId" TEXT NOT NULL,
    "talhaoId" TEXT NOT NULL,
    "percentual" DECIMAL(7,4) NOT NULL,

    CONSTRAINT "RateioDespesa_pkey" PRIMARY KEY ("despesaId","talhaoId")
);

-- CreateTable
CREATE TABLE "Colheita" (
    "id" TEXT NOT NULL,
    "safraId" TEXT NOT NULL,
    "talhaoId" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "quantidade" DECIMAL(13,4) NOT NULL,
    "unidade" TEXT NOT NULL,
    "rendimento" DECIMAL(13,4),
    "sacas" DECIMAL(13,4) NOT NULL,
    "observacoes" TEXT,
    "canceladaEm" TIMESTAMP(3),
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Colheita_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Venda" (
    "id" TEXT NOT NULL,
    "propriedadeId" TEXT NOT NULL,
    "safraId" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "comprador" TEXT NOT NULL,
    "sacas" DECIMAL(13,4) NOT NULL,
    "tipoCafe" TEXT,
    "precoSaca" DECIMAL(14,2) NOT NULL,
    "descontos" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "impostos" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "forma" TEXT NOT NULL,
    "recebimentoPrevisto" DATE,
    "recebidoEm" DATE,
    "observacoes" TEXT,
    "canceladaEm" TIMESTAMP(3),
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Venda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Anexo" (
    "id" TEXT NOT NULL,
    "propriedadeId" TEXT NOT NULL,
    "despesaId" TEXT,
    "vendaId" TEXT,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Anexo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Despesa_safraId_idx" ON "Despesa"("safraId");

-- CreateIndex
CREATE INDEX "Despesa_propriedadeId_idx" ON "Despesa"("propriedadeId");

-- CreateIndex
CREATE INDEX "Colheita_safraId_idx" ON "Colheita"("safraId");

-- CreateIndex
CREATE INDEX "Venda_safraId_idx" ON "Venda"("safraId");

-- CreateIndex
CREATE INDEX "Venda_propriedadeId_idx" ON "Venda"("propriedadeId");

-- AddForeignKey
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "Safra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_talhaoId_fkey" FOREIGN KEY ("talhaoId") REFERENCES "Talhao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateioDespesa" ADD CONSTRAINT "RateioDespesa_despesaId_fkey" FOREIGN KEY ("despesaId") REFERENCES "Despesa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateioDespesa" ADD CONSTRAINT "RateioDespesa_talhaoId_fkey" FOREIGN KEY ("talhaoId") REFERENCES "Talhao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Colheita" ADD CONSTRAINT "Colheita_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "Safra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Colheita" ADD CONSTRAINT "Colheita_talhaoId_fkey" FOREIGN KEY ("talhaoId") REFERENCES "Talhao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venda" ADD CONSTRAINT "Venda_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venda" ADD CONSTRAINT "Venda_safraId_fkey" FOREIGN KEY ("safraId") REFERENCES "Safra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Anexo" ADD CONSTRAINT "Anexo_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Anexo" ADD CONSTRAINT "Anexo_despesaId_fkey" FOREIGN KEY ("despesaId") REFERENCES "Despesa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Anexo" ADD CONSTRAINT "Anexo_vendaId_fkey" FOREIGN KEY ("vendaId") REFERENCES "Venda"("id") ON DELETE CASCADE ON UPDATE CASCADE;
