-- Customer identity papers and follower; expiry date on order members.
ALTER TABLE "Customer" ADD COLUMN "identityNumber" TEXT,
ADD COLUMN "identityIssuedDate" TIMESTAMP(3),
ADD COLUMN "identityIssuedPlace" TEXT,
ADD COLUMN "passportNumber" TEXT,
ADD COLUMN "passportIssuedDate" TIMESTAMP(3),
ADD COLUMN "passportExpiryDate" TIMESTAMP(3),
ADD COLUMN "follower" TEXT;

ALTER TABLE "OrderMember" ADD COLUMN "expiryDate" TIMESTAMP(3);
