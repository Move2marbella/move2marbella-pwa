import {
  fetchProperties,
  fetchPropertyCities,
  getPropertyCityFilterIds,
  type Property,
} from "./properties";

const NOTARIADO_FEATURE_SERVER =
  "https://services-eu1.arcgis.com/UpPGybwp9RK4YtZj/arcgis/rest/services/PRO_Inmuebles_Datos/FeatureServer";

const REALADVISOR_MARKET_BENCHMARKS: Record<string, number> = {
  malaga: 3602,
  marbella: 4571,
  estepona: 3316,
};

function isNextDynamicServerError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    (error as { digest?: unknown }).digest === "DYNAMIC_SERVER_USAGE"
  );
}

export type ValuationInput = {
  municipality: string;
  postalCode?: string;
  area?: string;
  propertyType: string;
  builtArea: number;
  bedrooms?: number;
  condition?: string;
  beachfront?: string;
  outdoorSpace?: string;
  parking?: string;
  seaView?: string;
};

export type ValuationComparable = {
  ref: string;
  title: string;
  location: string;
  price: string;
  isNewDevelopment: boolean;
  rawPrice: number;
  builtArea: number;
  pricePerSquareMetre: number;
  href: string;
};

export type NotariadoBenchmark = {
  geography: string;
  label: string;
  pricePerSquareMetre: number;
  averagePrice: number;
  averageArea: number;
  sales: number;
  estimated: boolean;
};

export type ValuationResult = {
  input: ValuationInput;
  estimate: {
    low: number;
    mid: number;
    high: number;
    pricePerSquareMetre: number;
    confidence: "early" | "standard" | "strong";
  };
  sources: {
    ownListings: {
      count: number;
      averagePricePerSquareMetre: number | null;
      weight: number;
      comparables: ValuationComparable[];
    };
    notariado: {
      benchmark: NotariadoBenchmark | null;
      weight: number;
    };
    realadvisor: {
      averagePricePerSquareMetre: number | null;
      weight: number;
    };
  };
  adjustments: {
    beachfront: number;
    condition: number;
    outdoorSpace: number;
    parking: number;
    seaView: number;
  };
};

type ArcGisFeature = {
  attributes: {
    cp?: string;
    name_muni2?: string;
    es_estimado?: number;
    precio_m2?: number;
    precio_medio?: number;
    superficie_media?: number;
    total?: number;
    tipo_construccion_id?: number;
    clase_finca_urbana_id?: number;
  };
};

type ArcGisQueryResponse = {
  features?: ArcGisFeature[];
};

type ArcGisFeatureRow = ArcGisFeature["attributes"];

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function escapeSqlLiteral(value: string) {
  return value.replace(/'/g, "''");
}

function levenshteinDistance(a: string, b: string) {
  if (a === b) {
    return 0;
  }

  if (!a.length) {
    return b.length;
  }

  if (!b.length) {
    return a.length;
  }

  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  const current = Array.from({ length: b.length + 1 }, () => 0);

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;

    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      );
    }

    for (let j = 0; j <= b.length; j += 1) {
      previous[j] = current[j];
    }
  }

  return previous[b.length];
}

function getNotariadoMunicipalityName(value: string) {
  const normalizedValue = normalize(value);
  const aliases: Record<string, string> = {
    benahavis: "Benahavís",
    malaga: "Málaga",
    mijas: "Mijas",
    marbella: "Marbella",
    estepona: "Estepona",
  };

  return aliases[normalizedValue] ?? value;
}

function getPropertyClassId(propertyType: string) {
  const normalizedType = normalize(propertyType);

  if (/villa|house|townhouse|detached|semi/.test(normalizedType)) {
    return 15;
  }

  if (/apartment|penthouse|flat|studio|duplex/.test(normalizedType)) {
    return 14;
  }

  return 99;
}

function getTypeFamily(propertyType: string) {
  const normalizedType = normalize(propertyType);

  if (/villa|house|townhouse|detached|semi/.test(normalizedType)) {
    return "house";
  }

  if (/apartment|penthouse|flat|studio|duplex/.test(normalizedType)) {
    return "apartment";
  }

  return "any";
}

function propertyMatchesFamily(property: Property, family: string) {
  if (family === "any") {
    return true;
  }

  return getTypeFamily(property.type) === family;
}

export function normalizeSeaViewValue(value?: string) {
  const normalizedValue = normalize(value ?? "");

  if (!normalizedValue || ["0", "false", "no", "none"].includes(normalizedValue)) {
    return "none";
  }

  if (normalizedValue.includes("panoramic") || normalizedValue.includes("panoram")) {
    return "panoramic";
  }

  if (normalizedValue.includes("partial") || normalizedValue.includes("reszleges")) {
    return "partial";
  }

  if (
    ["1", "true", "yes", "sea", "sea-view", "sea_view", "sea view", "sea views"].includes(
      normalizedValue,
    ) ||
    normalizedValue.includes("meerblick") ||
    normalizedValue.includes("vistas al mar") ||
    normalizedValue.includes("tengeri kilatas")
  ) {
    return "sea";
  }

  return "none";
}

export function normalizeBeachfrontValue(value?: string) {
  const normalizedValue = normalize(value ?? "");

  if (!normalizedValue || ["0", "false", "no", "none"].includes(normalizedValue)) {
    return "no";
  }

  if (
    ["1", "true", "yes", "beachfront", "frontline", "frontline beach"].includes(
      normalizedValue,
    ) ||
    normalizedValue.includes("front line") ||
    normalizedValue.includes("first line") ||
    normalizedValue.includes("primera linea") ||
    normalizedValue.includes("elso sor")
  ) {
    return "frontline";
  }

  if (
    normalizedValue.includes("beachside") ||
    normalizedValue.includes("beach-side") ||
    normalizedValue.includes("near beach") ||
    normalizedValue.includes("close to beach") ||
    normalizedValue.includes("strandkozeli")
  ) {
    return "beachside";
  }

  return "no";
}

function getAdjustmentMultiplier(input: ValuationInput) {
  const conditionAdjustments: Record<string, number> = {
    renovate: -0.08,
    good: 0,
    excellent: 0.06,
    luxury: 0.12,
  };
  const outdoorAdjustments: Record<string, number> = {
    none: -0.02,
    terrace: 0.03,
    garden: 0.05,
    pool: 0.08,
  };
  const parkingAdjustments: Record<string, number> = {
    none: 0,
    street: 0.01,
    garage: 0.03,
    multiple: 0.05,
  };
  const seaViewAdjustments: Record<string, number> = {
    none: 0,
    partial: 0.05,
    sea: 0.1,
    panoramic: 0.15,
  };
  const beachfrontAdjustments: Record<string, number> = {
    no: 0,
    beachside: 0.06,
    frontline: 0.14,
  };

  const seaView = normalizeSeaViewValue(input.seaView);
  const beachfront = normalizeBeachfrontValue(input.beachfront);

  return {
    beachfront: beachfrontAdjustments[beachfront] ?? 0,
    condition: conditionAdjustments[input.condition ?? "good"] ?? 0,
    outdoorSpace: outdoorAdjustments[input.outdoorSpace ?? "terrace"] ?? 0,
    parking: parkingAdjustments[input.parking ?? "none"] ?? 0,
    seaView: seaViewAdjustments[seaView] ?? 0,
  };
}

async function queryNotariadoLayer(
  layer: 3 | 4,
  where: string,
  resultRecordCount = 2000,
) {
  const params = new URLSearchParams({
    f: "json",
    outFields: "*",
    returnGeometry: "false",
    resultRecordCount: String(resultRecordCount),
    where,
  });
  const response = await fetch(
    `${NOTARIADO_FEATURE_SERVER}/${layer}/query?${params.toString()}`,
    {
      next: {
        revalidate: 60 * 60 * 24,
      },
    },
  );

  if (!response.ok) {
    return [];
  }

  const data = (await response.json()) as ArcGisQueryResponse;

  return data.features ?? [];
}

function selectBestNotariadoFeature(
  features: ArcGisFeature[],
  propertyClassId: number,
) {
  const rows = features
    .map((feature) => feature.attributes)
    .filter((row) => Number(row.precio_m2) > 0);

  return (
    rows.find(
      (row) =>
        row.clase_finca_urbana_id === propertyClassId &&
        row.tipo_construccion_id === 99,
    ) ??
    rows.find((row) => row.clase_finca_urbana_id === propertyClassId) ??
    rows.find(
      (row) =>
        row.clase_finca_urbana_id === 99 && row.tipo_construccion_id === 99,
    ) ??
    rows[0] ??
    null
  );
}

function toNotariadoBenchmark(
  match: ArcGisFeatureRow,
  geography: string,
  label: string,
): NotariadoBenchmark {
  return {
    geography,
    label,
    pricePerSquareMetre: match.precio_m2 ?? 0,
    averagePrice: match.precio_medio ?? 0,
    averageArea: match.superficie_media ?? 0,
    sales: match.total ?? 0,
    estimated: Boolean(match.es_estimado),
  };
}

async function getNearestPostalCodeBenchmark(
  postalCode: string,
  propertyClassId: number,
) {
  const prefixes = [postalCode.slice(0, 3), postalCode.slice(0, 2)]
    .filter((prefix, index, values) => prefix.length >= 2 && values.indexOf(prefix) === index);

  for (const prefix of prefixes) {
    const features = await queryNotariadoLayer(
      4,
      `cp LIKE '${escapeSqlLiteral(prefix)}%'`,
    );
    const rowsByPostalCode = new Map<string, ArcGisFeature[]>();

    for (const feature of features) {
      const cp = feature.attributes.cp;

      if (!cp) {
        continue;
      }

      rowsByPostalCode.set(cp, [...(rowsByPostalCode.get(cp) ?? []), feature]);
    }

    const postalMatches = [...rowsByPostalCode.entries()]
      .map(([cp, rows]) => ({
        cp,
        distance: Math.abs(Number(cp) - Number(postalCode)),
        match: selectBestNotariadoFeature(rows, propertyClassId),
      }))
      .filter((entry): entry is { cp: string; distance: number; match: ArcGisFeatureRow } =>
        Boolean(entry.match?.precio_m2),
      )
      .sort((a, b) => a.distance - b.distance);

    const nearest = postalMatches[0];

    if (nearest) {
      return toNotariadoBenchmark(nearest.match, "nearestPostalCode", nearest.cp);
    }
  }

  return null;
}

async function getNearestMunicipalityBenchmark(
  municipality: string,
  propertyClassId: number,
) {
  const features = await queryNotariadoLayer(3, "name_prov='Málaga'");
  const rowsByMunicipality = new Map<string, ArcGisFeature[]>();

  for (const feature of features) {
    const name = feature.attributes.name_muni2;

    if (!name) {
      continue;
    }

    rowsByMunicipality.set(name, [...(rowsByMunicipality.get(name) ?? []), feature]);
  }

  const normalizedMunicipality = normalize(municipality);
  const municipalityMatches = [...rowsByMunicipality.entries()]
    .map(([name, rows]) => {
      const normalizedName = normalize(name);
      const distance =
        normalizedName.includes(normalizedMunicipality) ||
        normalizedMunicipality.includes(normalizedName)
          ? 0
          : levenshteinDistance(normalizedMunicipality, normalizedName);

      return {
        distance,
        match: selectBestNotariadoFeature(rows, propertyClassId),
        name,
      };
    })
    .filter((entry): entry is { distance: number; match: ArcGisFeatureRow; name: string } =>
      Boolean(entry.match?.precio_m2),
    )
    .sort((a, b) => a.distance - b.distance);

  const nearest = municipalityMatches[0];

  if (!nearest) {
    return null;
  }

  return toNotariadoBenchmark(nearest.match, "nearestMunicipality", nearest.name);
}

async function getNotariadoBenchmark(input: ValuationInput) {
  const propertyClassId = getPropertyClassId(input.propertyType);
  const cleanPostalCode = input.postalCode?.replace(/\D/g, "");
  const municipality = getNotariadoMunicipalityName(input.municipality.trim());

  if (cleanPostalCode?.length === 5) {
    const features = await queryNotariadoLayer(
      4,
      `cp='${escapeSqlLiteral(cleanPostalCode)}'`,
    );
    const match = selectBestNotariadoFeature(features, propertyClassId);

    if (match?.precio_m2) {
      return toNotariadoBenchmark(match, "postalCode", cleanPostalCode);
    }
  }

  if (cleanPostalCode?.length === 5) {
    const nearestPostalCodeBenchmark = await getNearestPostalCodeBenchmark(
      cleanPostalCode,
      propertyClassId,
    );

    if (nearestPostalCodeBenchmark) {
      return nearestPostalCodeBenchmark;
    }
  }

  if (municipality) {
    const features = await queryNotariadoLayer(
      3,
      `name_muni2='${escapeSqlLiteral(municipality)}'`,
    );
    const match = selectBestNotariadoFeature(features, propertyClassId);

    if (match?.precio_m2) {
      return toNotariadoBenchmark(match, "municipality", match.name_muni2 ?? municipality);
    }
  }

  if (municipality) {
    return getNearestMunicipalityBenchmark(municipality, propertyClassId);
  }

  return null;
}

function getRealAdvisorBenchmark(input: ValuationInput) {
  const candidates = [input.area, input.municipality, "malaga"]
    .filter((value): value is string => Boolean(value))
    .map(normalize);

  for (const candidate of candidates) {
    const match = Object.entries(REALADVISOR_MARKET_BENCHMARKS).find(([key]) =>
      candidate.includes(key),
    );

    if (match) {
      return match[1];
    }
  }

  return null;
}

async function getOwnListingComparables(input: ValuationInput) {
  try {
    const [propertyCities] = await Promise.all([fetchPropertyCities()]);
    const searchTerms = [input.area, input.municipality]
      .filter((value): value is string => Boolean(value))
      .map(normalize);
    const matchedCityIds = new Set<string>();

    for (const term of searchTerms) {
      for (const city of propertyCities) {
        const cityName = normalize(city.name);
        const citySlug = normalize(city.slug);

        if (cityName.includes(term) || term.includes(cityName) || citySlug.includes(term)) {
          for (const id of getPropertyCityFilterIds(city.slug, propertyCities)) {
            matchedCityIds.add(id);
          }
        }
      }
    }

    const result = await fetchProperties(100, {
      noStore: true,
      propertyCities: Array.from(matchedCityIds),
    });
    const family = getTypeFamily(input.propertyType);
    const searchText = searchTerms.join(" ");
    const minimumArea = input.builtArea * 0.65;
    const maximumArea = input.builtArea * 1.5;
    const comparables = result.properties
      .filter((property) => property.rawPrice > 0 && property.builtArea > 0)
      .filter((property) => propertyMatchesFamily(property, family))
      .filter(
        (property) =>
          !input.builtArea ||
          (property.builtArea >= minimumArea && property.builtArea <= maximumArea),
      )
      .filter((property) => {
        if (!searchText) {
          return true;
        }

        const propertyLocation = normalize(`${property.city} ${property.location}`);

        return searchTerms.some((term) => propertyLocation.includes(term));
      })
      .slice(0, 8)
      .map((property) => ({
        ref: property.ref,
        title: property.title,
        location: property.location,
        price: property.price,
        isNewDevelopment: property.isNewDevelopment,
        rawPrice: property.rawPrice,
        builtArea: property.builtArea,
        pricePerSquareMetre: property.rawPrice / property.builtArea,
        href: `/properties/${property.ref}?wp_id=${property.id}`,
      }));

    return comparables;
  } catch (error) {
    if (isNextDynamicServerError(error)) {
      throw error;
    }

    console.error("Move2Marbella valuation comparables fetch failed", error);

    return [];
  }
}

function weightedAverage(
  values: { value: number | null; weight: number }[],
) {
  const usableValues = values.filter(
    (entry): entry is { value: number; weight: number } =>
      Boolean(entry.value && entry.value > 0 && entry.weight > 0),
  );
  const totalWeight = usableValues.reduce((sum, entry) => sum + entry.weight, 0);

  if (!totalWeight) {
    return null;
  }

  return (
    usableValues.reduce((sum, entry) => sum + entry.value * entry.weight, 0) /
    totalWeight
  );
}

function getConfidence(
  ownListingCount: number,
  notariadoBenchmark: NotariadoBenchmark | null,
) {
  if (ownListingCount >= 5 && notariadoBenchmark) {
    return "strong";
  }

  if (ownListingCount >= 2 || notariadoBenchmark) {
    return "standard";
  }

  return "early";
}

export async function buildValuation(input: ValuationInput) {
  const [comparables, notariadoBenchmark] = await Promise.all([
    getOwnListingComparables(input).catch((error) => {
      if (isNextDynamicServerError(error)) {
        throw error;
      }

      console.error("Move2Marbella valuation own listings failed", error);

      return [];
    }),
    getNotariadoBenchmark(input).catch((error) => {
      if (isNextDynamicServerError(error)) {
        throw error;
      }

      console.error("Move2Marbella valuation Notariado failed", error);

      return null;
    }),
  ]);
  const ownAverage = comparables.length
    ? comparables.reduce((sum, property) => sum + property.pricePerSquareMetre, 0) /
      comparables.length
    : null;
  const realadvisorAverage = getRealAdvisorBenchmark(input);
  const confidence = getConfidence(comparables.length, notariadoBenchmark);
  const calibrateApartment =
    getTypeFamily(input.propertyType) === "apartment" && confidence === "strong";
  const ownWeight = calibrateApartment
    ? 0.4
    : comparables.length >= 3 ? 0.5 : comparables.length ? 0.35 : 0;
  const notariadoWeight = notariadoBenchmark ? (calibrateApartment ? 0.45 : 0.35) : 0;
  const realadvisorWeight = realadvisorAverage ? 0.15 : 0;
  const basePricePerSquareMetre =
    weightedAverage([
      { value: ownAverage, weight: ownWeight },
      {
        value: notariadoBenchmark?.pricePerSquareMetre ?? null,
        weight: notariadoWeight,
      },
      { value: realadvisorAverage, weight: realadvisorWeight },
    ]) ?? 0;
  const adjustments = getAdjustmentMultiplier(input);
  if (calibrateApartment) {
    // Local asking prices already reflect some of these amenities.
    adjustments.outdoorSpace = Math.min(0, adjustments.outdoorSpace) +
      Math.max(0, adjustments.outdoorSpace) * 0.5;
    adjustments.parking *= 0.5;
    adjustments.seaView *= 0.5;
    adjustments.beachfront *= adjustments.seaView > 0 ? 0.25 : 0.5;
  }
  const adjustmentMultiplier =
    1 +
    adjustments.condition +
    adjustments.outdoorSpace +
    adjustments.parking +
    adjustments.seaView +
    adjustments.beachfront;
  const adjustedPricePerSquareMetre = basePricePerSquareMetre * adjustmentMultiplier;
  const mid = adjustedPricePerSquareMetre * input.builtArea;
  const spread = confidence === "strong" ? 0.08 : confidence === "standard" ? 0.12 : 0.18;

  return {
    input,
    estimate: {
      low: mid * (1 - spread),
      mid,
      high: mid * (1 + spread),
      pricePerSquareMetre: adjustedPricePerSquareMetre,
      confidence,
    },
    sources: {
      ownListings: {
        count: comparables.length,
        averagePricePerSquareMetre: ownAverage,
        weight: ownWeight,
        comparables,
      },
      notariado: {
        benchmark: notariadoBenchmark,
        weight: notariadoWeight,
      },
      realadvisor: {
        averagePricePerSquareMetre: realadvisorAverage,
        weight: realadvisorWeight,
      },
    },
    adjustments,
  } satisfies ValuationResult;
}
