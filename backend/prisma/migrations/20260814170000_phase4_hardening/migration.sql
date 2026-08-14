-- CreateTable
CREATE TABLE "AuditLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "adminId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" INTEGER,
    "detail" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AuditLog_adminId_createdAt_idx" ON "AuditLog"("adminId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");

-- CreateIndex
CREATE INDEX "Dispatch_demandId_status_idx" ON "Dispatch"("demandId", "status");

-- CreateIndex
CREATE INDEX "Dispatch_electricianId_status_idx" ON "Dispatch"("electricianId", "status");

-- CreateIndex
CREATE INDEX "ElectricianProfile_status_certType_idx" ON "ElectricianProfile"("status", "certType");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE INDEX "Order_electricianId_status_idx" ON "Order"("electricianId", "status");

-- CreateIndex
CREATE INDEX "Order_demandId_idx" ON "Order"("demandId");
