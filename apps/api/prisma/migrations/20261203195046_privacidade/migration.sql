-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "avisosPorEmail" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "emailConfirmadoEm" TIMESTAMP(3),
ADD COLUMN     "excluidoEm" TIMESTAMP(3),
ADD COLUMN     "ultimoResumoEm" DATE;

-- CreateTable
CREATE TABLE "TokenEmail" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "usadoEm" TIMESTAMP(3),

    CONSTRAINT "TokenEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TokenEmail_tokenHash_key" ON "TokenEmail"("tokenHash");

-- AddForeignKey
ALTER TABLE "TokenEmail" ADD CONSTRAINT "TokenEmail_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Contas já existentes não precisam confirmar de novo.
UPDATE "Usuario" SET "emailConfirmadoEm" = "criadoEm";
