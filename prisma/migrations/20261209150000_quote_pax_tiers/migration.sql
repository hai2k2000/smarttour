-- Quote pax ranges: price one tour quote at several group sizes.
ALTER TABLE "TourQuote" ADD COLUMN "paxTiers" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
