import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContentPageShell } from "../../../components/content-page-shell";
import { HungarianBuyerGuideDetails } from "../../../components/hungarian-buyer-guide-details";
import { JsonLd } from "../../../components/json-ld";
import { formatInsightBody, insightPosts } from "../../../lib/insight-posts";
import {
  getMarketArticle,
  marketArticleSlugs,
  marketArticleUi,
} from "../../../data/market-insights";
import {
  getLocale,
  getLocaleBasePath,
  locales,
} from "../../../i18n/translations";
import {
  SITE_URL,
  getLanguageAlternates,
  getLocalizedPath,
  getPageRobots,
} from "../../../lib/seo";

type MarketArticlePageProps = {
  params: Promise<{ locale: string; slug: string }>;
};

function articleText(text: string) {
  return text.split(/(https?:\/\/[^\s<>"\]]+)/g).map((part, index) => {
    if (index % 2 === 0) return part;
    const url = part.replace(/[.,;:!?)]*$/, "");
    return <span key={index}><a href={url} className="text-[#0f253d] underline">{url}</a>{part.slice(url.length)}</span>;
  });
}

export function generateStaticParams() {
  return locales.flatMap((locale) =>
    [...marketArticleSlugs, ...insightPosts.filter((post) => post.versions[locale]).map((post) => post.slug)]
      .map((slug) => ({ locale, slug })),
  );
}

export async function generateMetadata({
  params,
}: MarketArticlePageProps): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  const locale = getLocale(rawLocale);
  const article = getMarketArticle(locale, slug);

  if (!article) {
    return { title: "Article not found | Move2Marbella" };
  }

  const canonical = getLocalizedPath(locale, `/insights/${slug}`);
  const description = article.bullets.join(" ").slice(0, 300);
  const image = article.post?.image ?? "/move2marbella-panorama.jpg";
  const alternates = getLanguageAlternates(`/insights/${slug}`);

  return {
    title: article.title,
    description,
    alternates: {
      canonical,
      languages: article.post
        ? Object.fromEntries(locales.filter((code) => article.post?.versions[code]).map((code) => [code, getLocalizedPath(code, `/insights/${slug}`)]))
        : alternates,
    },
    openGraph: {
      type: "article",
      title: article.title,
      description,
      url: canonical,
      siteName: "Move2Marbella",
      images: [
        {
          alt: article.title,
          url: image,
        },
      ],
    },
    robots: getPageRobots(),
    twitter: {
      card: "summary_large_image",
      title: article.title,
      description,
      images: [image],
    },
  };
}

export default async function MarketArticlePage({
  params,
}: MarketArticlePageProps) {
  const { locale: rawLocale, slug } = await params;
  const locale = getLocale(rawLocale);
  const article = getMarketArticle(locale, slug);

  if (!article) {
    notFound();
  }

  const ui = marketArticleUi[locale];
  const basePath = getLocaleBasePath(locale);
  const articlePath = `/insights/${slug}`;
  const canonicalUrl = `${SITE_URL}${getLocalizedPath(locale, articlePath)}`;

  return (
    <ContentPageShell
      body={article.bullets[0]}
      eyebrow={article.category}
      getLanguageHref={(nextLocale) =>
        getLocalizedPath(nextLocale, article.post && !article.post.versions[nextLocale] ? "/insights" : articlePath)
      }
      locale={locale}
      title={article.title}
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          headline: article.title,
          description: article.bullets.join(" "),
          dateModified: article.post?.updatedAt ?? "2026-09-19",
          datePublished: article.post?.publishedAt ?? "2026-09-19",
          image: `${SITE_URL}${article.post?.image ?? "/move2marbella-panorama.jpg"}`,
          inLanguage: locale,
          mainEntityOfPage: canonicalUrl,
          author: {
            "@type": "Person",
            name: "Zsolt Miguel Horvath dr.",
            url: `${SITE_URL}${getLocalizedPath(locale, "/meet-miguel")}`,
          },
          publisher: {
            "@type": "Organization",
            name: "Move2Marbella",
            url: SITE_URL,
          },
        }}
      />

      {article.post ? (
        <article className="mx-auto max-w-3xl px-5 py-8 sm:px-8">
          <Link href={`${basePath}/insights`} className="font-semibold text-[#0f253d] underline">{ui.back}</Link>
          <Image src={article.post.image} alt={article.title} width={1200} height={900} sizes="(max-width: 768px) 100vw, 704px" className="my-7 h-auto w-full rounded-md" />
          <div className="space-y-5 break-words text-lg leading-8 text-[#302d28]">
            {formatInsightBody(article.body).map(({ kind, lines }, index) => {
              if (kind === "paragraph") return <p key={index} className="whitespace-pre-line">{articleText(lines.join("\n"))}</p>;
              const List = kind;
              return <List key={index} className={kind === "ul" ? "list-disc space-y-2 pl-6" : "list-decimal space-y-2 pl-6"}>{lines.map((line, i) => <li key={i}>{articleText(line)}</li>)}</List>;
            })}
          </div>
        </article>
      ) : locale === "hu" && slug === "buying-property-in-spain-guide" ? (
        <HungarianBuyerGuideDetails />
      ) : (
        <article className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-12">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d8d0c2] pb-5">
            <Link
              href={`${basePath}/insights`}
              className="text-sm font-bold uppercase tracking-[0.12em] text-[#0f253d] underline decoration-[#ba9456] decoration-2 underline-offset-4"
            >
              ← {ui.back}
            </Link>
            <p className="text-sm text-[#6f6a61]">{ui.updated}</p>
          </div>

          <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
            <div className="min-w-0">
              <p className="text-xl leading-9 text-[#302d28]">
                {article.bullets[0]}
              </p>

              <section className="mt-9 border-t border-[#d8d0c2] pt-7">
                <h2 className="text-2xl font-semibold text-[#0f253d]">
                  {ui.practicalNextStep}
                </h2>
                <div className="mt-5 grid gap-5">
                  {article.bullets.slice(1).map((bullet) => (
                    <p
                      key={bullet}
                      className="text-lg leading-8 text-[#514c44]"
                    >
                      {bullet}
                    </p>
                  ))}
                </div>
              </section>

              <div className="mt-9 flex flex-wrap gap-3">
                <Link
                  href={basePath}
                  className="rounded-[6px] bg-[#0f253d] px-5 py-3 text-sm font-bold uppercase tracking-wide text-white"
                >
                  {ui.findProperties}
                </Link>
                <Link
                  href={`${basePath}/areas`}
                  className="rounded-[6px] bg-[#ba9456] px-5 py-3 text-sm font-bold uppercase tracking-wide text-white"
                >
                  {ui.exploreAreas}
                </Link>
                <a
                  href={article.href}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-[6px] border border-[#0f253d] px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#0f253d]"
                >
                  {ui.readSource}
                </a>
              </div>
            </div>

            <aside className="border-l-4 border-[#ba9456] bg-[#0f253d] p-6 text-white lg:sticky lg:top-6">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d7b879]">
                {ui.buyerTakeaway}
              </p>
              <ul className="mt-5 grid gap-4 text-sm leading-6 text-white/85">
                {article.bullets.map((bullet) => (
                  <li key={bullet} className="flex gap-3">
                    <span className="mt-2.5 h-1.5 w-1.5 shrink-0 bg-[#d7b879]" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        </article>
      )}
    </ContentPageShell>
  );
}
