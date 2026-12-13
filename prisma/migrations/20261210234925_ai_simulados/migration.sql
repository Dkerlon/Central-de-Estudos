-- CreateTable
CREATE TABLE "Simulado" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "weekStart" TEXT NOT NULL,
    "weekEnd" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'WEEK',
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'GENERATING',
    "error" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "effort" TEXT NOT NULL DEFAULT '',
    "total" INTEGER NOT NULL DEFAULT 0,
    "done" INTEGER NOT NULL DEFAULT 0,
    "lessonCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "SimuladoQuestion" (
    "simuladoId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    PRIMARY KEY ("simuladoId", "questionId"),
    CONSTRAINT "SimuladoQuestion_simuladoId_fkey" FOREIGN KEY ("simuladoId") REFERENCES "Simulado" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SimuladoQuestion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Simulado_weekStart_idx" ON "Simulado"("weekStart");

-- CreateIndex
CREATE INDEX "SimuladoQuestion_questionId_idx" ON "SimuladoQuestion"("questionId");
