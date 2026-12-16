-- CreateTable
CREATE TABLE "Essay" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "textBody" TEXT NOT NULL DEFAULT '',
    "writtenOn" TEXT NOT NULL,
    "minutes" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "c1" INTEGER,
    "c2" INTEGER,
    "c3" INTEGER,
    "c4" INTEGER,
    "c5" INTEGER,
    "totalScore" INTEGER,
    "feedbackJson" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Repertoire" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL DEFAULT 'OTHER',
    "content" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT '',
    "themes" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "WeeklyReport" (
    "weekStart" TEXT NOT NULL PRIMARY KEY,
    "body" TEXT NOT NULL,
    "model" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "Essay_writtenOn_idx" ON "Essay"("writtenOn");

-- CreateIndex
CREATE INDEX "Essay_deletedAt_idx" ON "Essay"("deletedAt");

