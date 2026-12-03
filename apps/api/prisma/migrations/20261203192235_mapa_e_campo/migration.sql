-- CreateTable
CREATE TABLE "AreaMapa" (
    "id" TEXT NOT NULL,
    "propriedadeId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "talhaoId" TEXT,
    "geometria" JSONB NOT NULL,
    "areaHa" DECIMAL(13,4),
    "comprimentoM" DECIMAL(13,2),
    "atualizadaEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AreaMapa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Foto" (
    "id" TEXT NOT NULL,
    "atividadeId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Foto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperacaoSincronizada" (
    "usuarioId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperacaoSincronizada_pkey" PRIMARY KEY ("usuarioId","id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AreaMapa_talhaoId_key" ON "AreaMapa"("talhaoId");

-- CreateIndex
CREATE INDEX "AreaMapa_propriedadeId_idx" ON "AreaMapa"("propriedadeId");

-- CreateIndex
CREATE INDEX "Foto_atividadeId_idx" ON "Foto"("atividadeId");

-- AddForeignKey
ALTER TABLE "AreaMapa" ADD CONSTRAINT "AreaMapa_propriedadeId_fkey" FOREIGN KEY ("propriedadeId") REFERENCES "Propriedade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AreaMapa" ADD CONSTRAINT "AreaMapa_talhaoId_fkey" FOREIGN KEY ("talhaoId") REFERENCES "Talhao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Foto" ADD CONSTRAINT "Foto_atividadeId_fkey" FOREIGN KEY ("atividadeId") REFERENCES "Atividade"("id") ON DELETE CASCADE ON UPDATE CASCADE;
