-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "antecedenciaDias" INTEGER NOT NULL DEFAULT 7;

-- CreateTable
CREATE TABLE "Cotacao" (
    "id" TEXT NOT NULL,
    "escopo" TEXT NOT NULL,
    "ativo" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "valor" DECIMAL(14,4) NOT NULL,
    "fonte" TEXT NOT NULL,
    "manual" BOOLEAN NOT NULL DEFAULT false,
    "obtidaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cotacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificacaoLida" (
    "usuarioId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "lidaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificacaoLida_pkey" PRIMARY KEY ("usuarioId","chave")
);

-- CreateIndex
CREATE UNIQUE INDEX "Cotacao_escopo_ativo_data_key" ON "Cotacao"("escopo", "ativo", "data");
