import type { MetadataRoute } from "next";
import { fetchPropertySitemapEntries } from "./data/properties";
import { marketArticleSlugs } from "./data/market-insights";
import { insightPosts } from "./lib/insight-posts";
import { locales } from "./i18n/translations";
import { IS_INDEXING_ENABLED, SITE_URL, getLocalizedPath } from "./lib/seo";

export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!IS_INDEXING_ENABLED) {
    return [];
  }

  const properties = await fetchPropertySitemapEntries();
  const now = new Date();
  const homePages = locales.map((locale) => ({
    url: `${SITE_URL}${getLocalizedPath(locale)}`,
    lastModified: now,
    changeFrequency: "daily" as const,
    priority: locale === "en" ? 1 : 0.9,
  }));
  const contentPages = [
    ...locales.flatMap((locale) => [
      {
        url: `${SITE_URL}${getLocalizedPath(locale, "/valuation")}`,
        lastModified: now,
        changeFrequency: "weekly" as const,
        priority: 0.85,
      },
      {
        url: `${SITE_URL}${getLocalizedPath(locale, "/areas")}`,
        lastModified: now,
        changeFrequency: "monthly" as const,
        priority: 0.65,
      },
      {
        url: `${SITE_URL}${getLocalizedPath(locale, "/buying-guide")}`,
        lastModified: now,
        changeFrequency: "monthly" as const,
        priority: 0.65,
      },
      {
        url: `${SITE_URL}${getLocalizedPath(locale, "/score")}`,
        lastModified: now,
        changeFrequency: "monthly" as const,
        priority: 0.7,
      },
      {
        url: `${SITE_URL}${getLocalizedPath(locale, "/insights")}`,
        lastModified: now,
        changeFrequency: "weekly" as const,
        priority: 0.7,
      },
      {
        url: `${SITE_URL}${getLocalizedPath(locale, "/contact")}`,
        lastModified: now,
        changeFrequency: "monthly" as const,
        priority: 0.55,
      },
    ]),
    ...locales
      .filter((locale) => locale !== "hu")
      .map((locale) => ({
        url: `${SITE_URL}${getLocalizedPath(locale, "/meet-miguel")}`,
        lastModified: now,
        changeFrequency: "monthly" as const,
        priority: 0.6,
      })),
    {
      url: `${SITE_URL}${getLocalizedPath("hu", "/horvath-zsolt-marbella")}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    },
    ...locales.flatMap((locale) =>
      marketArticleSlugs.map((slug) => ({
        url: `${SITE_URL}${getLocalizedPath(locale, `/insights/${slug}`)}`,
        lastModified: now,
        changeFrequency: "monthly" as const,
        priority: 0.65,
      })),
    ),
    ...insightPosts.flatMap((post) => locales.filter((locale) => post.versions[locale]).map((locale) => ({
      url: `${SITE_URL}${getLocalizedPath(locale, `/insights/${post.slug}`)}`,
      lastModified: post.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.65,
    }))),
  ];
  const propertyPages = properties.map((property) => ({
    url: `${SITE_URL}${getLocalizedPath("en", `/properties/${property.ref}`)}`,
    lastModified: property.modified,
    changeFrequency: "daily" as const,
    priority: 0.8,
  }));

  return [...homePages, ...contentPages, ...propertyPages];
}
