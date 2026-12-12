-- AlterTable
ALTER TABLE "OfferLetter" ADD COLUMN     "sentAt" TIMESTAMP(3),
ADD COLUMN     "sentTo" TEXT,
ADD COLUMN     "sentByName" TEXT;
