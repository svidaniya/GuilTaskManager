-- CreateTable
CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "Workspace_createdAt_idx" ON "Workspace"("createdAt");

-- Seed the immutable default workspace before backfilling existing rows.
INSERT INTO "Workspace" ("id", "name", "icon", "description", "isDefault", "createdAt", "updatedAt")
VALUES ('general', 'Geral', 'LayoutGrid', 'Tarefas sem um contexto específico.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_Task" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "statusName" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "startAt" DATETIME,
    "dueAt" DATETIME,
    "estimatedSeconds" INTEGER,
    "priority" TEXT,
    "completedAt" DATETIME,
    "completeWhenSubtasksComplete" BOOLEAN NOT NULL DEFAULT false,
    "parentTaskId" TEXT,
    "workspaceId" TEXT NOT NULL,
    CONSTRAINT "Task_statusName_fkey" FOREIGN KEY ("statusName") REFERENCES "TaskStatus" ("name") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Task_parentTaskId_fkey" FOREIGN KEY ("parentTaskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Task_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "new_Task" (
    "id",
    "title",
    "statusName",
    "position",
    "createdAt",
    "updatedAt",
    "description",
    "startAt",
    "dueAt",
    "estimatedSeconds",
    "priority",
    "completedAt",
    "completeWhenSubtasksComplete",
    "parentTaskId",
    "workspaceId"
)
SELECT
    "id",
    "title",
    "statusName",
    "position",
    "createdAt",
    "updatedAt",
    "description",
    "startAt",
    "dueAt",
    "estimatedSeconds",
    "priority",
    "completedAt",
    "completeWhenSubtasksComplete",
    "parentTaskId",
    'general'
FROM "Task";

DROP TABLE "Task";
ALTER TABLE "new_Task" RENAME TO "Task";

CREATE TABLE "new_TaskRoutine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "icon" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "startsAt" DATETIME NOT NULL,
    "endsAt" DATETIME,
    "runImmediately" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'active',
    "items" JSONB NOT NULL,
    "pausedItemStates" JSONB NOT NULL,
    "setupPending" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL,
    "workspaceId" TEXT NOT NULL,
    CONSTRAINT "TaskRoutine_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

INSERT INTO "new_TaskRoutine" (
    "id",
    "name",
    "icon",
    "description",
    "startsAt",
    "endsAt",
    "runImmediately",
    "status",
    "items",
    "pausedItemStates",
    "setupPending",
    "updatedAt",
    "workspaceId"
)
SELECT
    "id",
    "name",
    "icon",
    "description",
    "startsAt",
    "endsAt",
    "runImmediately",
    "status",
    "items",
    "pausedItemStates",
    "setupPending",
    "updatedAt",
    'general'
FROM "TaskRoutine";

DROP TABLE "TaskRoutine";
ALTER TABLE "new_TaskRoutine" RENAME TO "TaskRoutine";

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Task_position_createdAt_idx" ON "Task"("position", "createdAt");

-- CreateIndex
CREATE INDEX "Task_parentTaskId_position_createdAt_idx" ON "Task"("parentTaskId", "position", "createdAt");

-- CreateIndex
CREATE INDEX "Task_statusName_idx" ON "Task"("statusName");

-- CreateIndex
CREATE INDEX "Task_workspaceId_parentTaskId_position_createdAt_idx" ON "Task"("workspaceId", "parentTaskId", "position", "createdAt");

-- CreateIndex
CREATE INDEX "TaskRoutine_workspaceId_idx" ON "TaskRoutine"("workspaceId");
