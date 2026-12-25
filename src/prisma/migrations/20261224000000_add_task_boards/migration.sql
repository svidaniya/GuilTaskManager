-- CreateTable
CREATE TABLE "TaskBoard" (
    "taskId" TEXT NOT NULL PRIMARY KEY,
    "content" JSONB NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TaskBoard_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
