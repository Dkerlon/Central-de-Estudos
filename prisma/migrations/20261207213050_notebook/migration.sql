-- CreateTable
CREATE TABLE "NotebookPage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "attemptId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "paper" TEXT NOT NULL DEFAULT 'BLANK',
    "data" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "NotebookPage_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Attempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "questionId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "elapsedMs" INTEGER NOT NULL DEFAULT 0,
    "runningSince" DATETIME,
    "lastBeatAt" DATETIME,
    "selectedOption" TEXT,
    "outcome" TEXT,
    "isCorrect" BOOLEAN,
    "errorReason" TEXT,
    "errorNote" TEXT NOT NULL DEFAULT '',
    "difficultyNotes" TEXT NOT NULL DEFAULT '',
    "solutionHtml" TEXT NOT NULL DEFAULT '',
    "solveMode" TEXT NOT NULL DEFAULT 'NOTEBOOK',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Attempt_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Attempt" ("createdAt", "difficultyNotes", "elapsedMs", "errorNote", "errorReason", "finishedAt", "id", "isCorrect", "lastBeatAt", "number", "outcome", "questionId", "runningSince", "selectedOption", "solutionHtml", "startedAt", "status", "updatedAt") SELECT "createdAt", "difficultyNotes", "elapsedMs", "errorNote", "errorReason", "finishedAt", "id", "isCorrect", "lastBeatAt", "number", "outcome", "questionId", "runningSince", "selectedOption", "solutionHtml", "startedAt", "status", "updatedAt" FROM "Attempt";
DROP TABLE "Attempt";
ALTER TABLE "new_Attempt" RENAME TO "Attempt";
CREATE INDEX "Attempt_questionId_idx" ON "Attempt"("questionId");
CREATE INDEX "Attempt_finishedAt_idx" ON "Attempt"("finishedAt");
CREATE UNIQUE INDEX "Attempt_questionId_number_key" ON "Attempt"("questionId", "number");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "NotebookPage_attemptId_idx" ON "NotebookPage"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "NotebookPage_attemptId_position_key" ON "NotebookPage"("attemptId", "position");

-- Resoluções já escritas no editor de texto continuam abrindo nesse modo (nada é perdido nem escondido).
UPDATE "Attempt" SET "solveMode" = 'TEXT' WHERE TRIM("solutionHtml") NOT IN ('', '<p></p>');
