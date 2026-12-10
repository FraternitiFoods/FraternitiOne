import "server-only";
import { cache } from "react";
import { getTulsiDb } from "./db";

export const getStores = cache(async () =>
  (await getTulsiDb().tulsiStore.findMany({ orderBy: [{ openYear: "asc" }, { city: "asc" }, { area: "asc" }] })),
);

export const getPayouts = cache(async (licenceYear = 5) =>
  getTulsiDb().tulsiPayout.findMany({ where: { licenceYear }, orderBy: { quarter: "asc" } }),
);

export const getScenarios = cache(async () => getTulsiDb().tulsiScenario.findMany({ orderBy: { sortOrder: "asc" } }));

export type TulsiStoreRow = Awaited<ReturnType<typeof getStores>>[number];
