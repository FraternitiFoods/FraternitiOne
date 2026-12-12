-- AlterTable
ALTER TABLE "OfferLetter" ADD COLUMN     "reportingTo" TEXT[] DEFAULT ARRAY[]::TEXT[];
