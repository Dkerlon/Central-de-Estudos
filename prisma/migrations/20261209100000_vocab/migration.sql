-- CreateTable
CREATE TABLE "VocabCard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "front" TEXT NOT NULL,
    "frontKey" TEXT NOT NULL,
    "meaning" TEXT NOT NULL,
    "example" TEXT NOT NULL DEFAULT '',
    "synonyms" TEXT NOT NULL DEFAULT '',
    "antonyms" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "state" TEXT NOT NULL DEFAULT 'NEW',
    "stability" REAL NOT NULL DEFAULT 0,
    "difficulty" REAL NOT NULL DEFAULT 0,
    "step" INTEGER NOT NULL DEFAULT 0,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "hardCount" INTEGER NOT NULL DEFAULT 0,
    "easyCount" INTEGER NOT NULL DEFAULT 0,
    "intervalDays" INTEGER NOT NULL DEFAULT 0,
    "lastReviewAt" DATETIME,
    "lastReviewDate" TEXT,
    "dueAt" DATETIME,
    "dueDate" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "VocabReview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cardId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "reviewedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedOn" TEXT NOT NULL,
    "stateBefore" TEXT NOT NULL,
    "stateAfter" TEXT NOT NULL,
    "elapsedDays" INTEGER NOT NULL DEFAULT 0,
    "scheduledDays" INTEGER NOT NULL DEFAULT 0,
    "scheduledMinutes" INTEGER NOT NULL DEFAULT 0,
    "stabilityBefore" REAL NOT NULL DEFAULT 0,
    "stabilityAfter" REAL NOT NULL DEFAULT 0,
    "difficultyAfter" REAL NOT NULL DEFAULT 0,
    "durationMs" INTEGER,
    CONSTRAINT "VocabReview_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "VocabCard" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "VocabCard_frontKey_key" ON "VocabCard"("frontKey");

-- CreateIndex
CREATE INDEX "VocabCard_state_idx" ON "VocabCard"("state");

-- CreateIndex
CREATE INDEX "VocabCard_dueDate_idx" ON "VocabCard"("dueDate");

-- CreateIndex
CREATE INDEX "VocabReview_cardId_idx" ON "VocabReview"("cardId");

-- CreateIndex
CREATE INDEX "VocabReview_reviewedOn_idx" ON "VocabReview"("reviewedOn");

