-- Sales estimate rows (dự trù) per order. Reference only: not counted in revenue/cost.
CREATE TABLE "OrderBudgetItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "serviceType" TEXT,
    "supplierId" TEXT,
    "serviceId" TEXT,
    "description" TEXT,
    "quantity" DECIMAL(65,30) NOT NULL DEFAULT 1,
    "serviceCount" DECIMAL(65,30) NOT NULL DEFAULT 1,
    "netPrice" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "vat" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "note" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "OrderBudgetItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OrderBudgetItem_orderId_idx" ON "OrderBudgetItem"("orderId");

ALTER TABLE "OrderBudgetItem" ADD CONSTRAINT "OrderBudgetItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderBudgetItem" ADD CONSTRAINT "OrderBudgetItem_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OrderBudgetItem" ADD CONSTRAINT "OrderBudgetItem_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "SupplierService"("id") ON DELETE SET NULL ON UPDATE CASCADE;
