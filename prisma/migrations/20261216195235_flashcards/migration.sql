-- CreateTable
CREATE TABLE "Deck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '#6366f1',
    "subjectId" TEXT,
    "topicId" TEXT,
    "lessonId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Deck_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Deck_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Deck_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FlashcardTag" (
    "flashcardId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,

    PRIMARY KEY ("flashcardId", "tagId"),
    CONSTRAINT "FlashcardTag_flashcardId_fkey" FOREIGN KEY ("flashcardId") REFERENCES "VocabCard" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FlashcardTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FlashcardSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "scopeLabel" TEXT NOT NULL DEFAULT 'Revisão geral',
    "filterJson" TEXT NOT NULL DEFAULT '{}',
    "deckId" TEXT,
    "limitCount" INTEGER NOT NULL DEFAULT 20,
    "queued" INTEGER NOT NULL DEFAULT 0,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "FlashcardSession_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "Deck" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FlashcardGeneration" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "status" TEXT NOT NULL DEFAULT 'PREPARING',
    "category" TEXT NOT NULL DEFAULT 'THEORY',
    "requested" INTEGER NOT NULL DEFAULT 10,
    "generated" INTEGER NOT NULL DEFAULT 0,
    "instructions" TEXT NOT NULL DEFAULT '',
    "topicsJson" TEXT NOT NULL DEFAULT '[]',
    "lessonIdsJson" TEXT NOT NULL DEFAULT '[]',
    "subjectId" TEXT,
    "topicId" TEXT,
    "deckId" TEXT,
    "model" TEXT NOT NULL DEFAULT '',
    "effort" TEXT NOT NULL DEFAULT '',
    "resultJson" TEXT NOT NULL DEFAULT '[]',
    "warningsJson" TEXT NOT NULL DEFAULT '[]',
    "error" TEXT NOT NULL DEFAULT '',
    "costUsd" REAL NOT NULL DEFAULT 0,
    "savedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "finishedAt" DATETIME
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_VocabCard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "category" TEXT NOT NULL DEFAULT 'VOCAB',
    "front" TEXT NOT NULL,
    "frontKey" TEXT NOT NULL,
    "meaning" TEXT NOT NULL,
    "context" TEXT NOT NULL DEFAULT '',
    "example" TEXT NOT NULL DEFAULT '',
    "synonyms" TEXT NOT NULL DEFAULT '',
    "antonyms" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "level" TEXT,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "generationId" TEXT,
    "subjectId" TEXT,
    "topicId" TEXT,
    "subtopicId" TEXT,
    "lessonId" TEXT,
    "deckId" TEXT,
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
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VocabCard_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "VocabCard_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "VocabCard_subtopicId_fkey" FOREIGN KEY ("subtopicId") REFERENCES "Topic" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "VocabCard_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "VocabCard_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "Deck" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "VocabCard_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "FlashcardGeneration" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_VocabCard" ("antonyms", "createdAt", "difficulty", "dueAt", "dueDate", "easyCount", "example", "front", "frontKey", "hardCount", "id", "intervalDays", "lapses", "lastReviewAt", "lastReviewDate", "meaning", "notes", "reps", "stability", "state", "step", "synonyms", "updatedAt") SELECT "antonyms", "createdAt", "difficulty", "dueAt", "dueDate", "easyCount", "example", "front", "frontKey", "hardCount", "id", "intervalDays", "lapses", "lastReviewAt", "lastReviewDate", "meaning", "notes", "reps", "stability", "state", "step", "synonyms", "updatedAt" FROM "VocabCard";
DROP TABLE "VocabCard";
ALTER TABLE "new_VocabCard" RENAME TO "VocabCard";
CREATE INDEX "VocabCard_category_frontKey_idx" ON "VocabCard"("category", "frontKey");
CREATE INDEX "VocabCard_state_idx" ON "VocabCard"("state");
CREATE INDEX "VocabCard_dueDate_idx" ON "VocabCard"("dueDate");
CREATE INDEX "VocabCard_lessonId_idx" ON "VocabCard"("lessonId");
CREATE INDEX "VocabCard_subjectId_idx" ON "VocabCard"("subjectId");
CREATE INDEX "VocabCard_deckId_idx" ON "VocabCard"("deckId");
CREATE TABLE "new_VocabReview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cardId" TEXT NOT NULL,
    "sessionId" TEXT,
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
    CONSTRAINT "VocabReview_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "VocabCard" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VocabReview_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "FlashcardSession" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_VocabReview" ("cardId", "difficultyAfter", "durationMs", "elapsedDays", "id", "rating", "reviewedAt", "reviewedOn", "scheduledDays", "scheduledMinutes", "stabilityAfter", "stabilityBefore", "stateAfter", "stateBefore") SELECT "cardId", "difficultyAfter", "durationMs", "elapsedDays", "id", "rating", "reviewedAt", "reviewedOn", "scheduledDays", "scheduledMinutes", "stabilityAfter", "stabilityBefore", "stateAfter", "stateBefore" FROM "VocabReview";
DROP TABLE "VocabReview";
ALTER TABLE "new_VocabReview" RENAME TO "VocabReview";
CREATE INDEX "VocabReview_cardId_idx" ON "VocabReview"("cardId");
CREATE INDEX "VocabReview_reviewedOn_idx" ON "VocabReview"("reviewedOn");
CREATE INDEX "VocabReview_sessionId_idx" ON "VocabReview"("sessionId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "FlashcardGeneration_status_idx" ON "FlashcardGeneration"("status");
