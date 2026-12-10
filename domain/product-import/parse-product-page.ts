// Pure HTML parsing for the "Save to Closet" product-URL import path --
// shared with no backend (this feature never existed server-side; it's
// new, on-device-only functionality). No DOM/browser APIs -- regex-based,
// since this runs in Hermes (React Native's JS engine), which has no
// DOMParser/document available. Deliberately permissive: retailer HTML
// varies wildly, and a missed field should degrade gracefully (the caller
// falls back to the ordinary manual-entry form), never throw.
//
// Two sources, richest-first:
//   1. JSON-LD <script type="application/ld+json"> blocks with a
//      schema.org Product (or ProductGroup) type -- structured, most
//      reliable when present (common on Shopify-based stores).
//   2. Open Graph / basic meta tags (og:title, og:image, og:description,
//      product:price:amount) -- present on nearly every e-commerce page
//      regardless of framework, since they drive social link previews.
// JSON-LD fields win on conflict; Open Graph fills in whatever JSON-LD
// didn't provide.

export type ParsedProductPage = {
  title: string | null;
  brand: string | null;
  description: string | null;
  color: string | null;
  material: string | null;
  price: string | null;
  currency: string | null;
  /** In the order found; the caller downloads the first as the item's photo. */
  imageUrls: string[];
};

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function resolveUrl(url: string, baseUrl: string): string {
  try {
    return new URL(url, baseUrl).toString();
  } catch {
    return url;
  }
}

function extractJsonLdProducts(html: string): Record<string, unknown>[] {
  const blocks: Record<string, unknown>[] = [];
  const scriptPattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = scriptPattern.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1]!.trim());
      const candidates = Array.isArray(parsed) ? parsed : [parsed];
      for (const candidate of candidates) {
        if (!candidate || typeof candidate !== 'object') continue;
        // @graph wraps multiple entities (common Shopify/Yoast SEO pattern).
        const graph = (candidate as { '@graph'?: unknown })['@graph'];
        const entities = Array.isArray(graph) ? graph : [candidate];
        for (const entity of entities) {
          if (!entity || typeof entity !== 'object') continue;
          const type = (entity as { '@type'?: unknown })['@type'];
          const typeList = Array.isArray(type) ? type : [type];
          if (typeList.some((t) => typeof t === 'string' && t.toLowerCase().includes('product'))) {
            blocks.push(entity as Record<string, unknown>);
          }
        }
      }
    } catch {
      // Malformed JSON-LD is common (trailing commas, retailer bugs) -- skip this block, keep scanning.
      continue;
    }
  }
  return blocks;
}

function firstString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return decodeHtmlEntities(value.trim());
  if (Array.isArray(value)) {
    for (const item of value) {
      const resolved = firstString(item);
      if (resolved) return resolved;
    }
  }
  if (value && typeof value === 'object' && 'name' in value) return firstString((value as { name?: unknown }).name);
  return null;
}

function collectImageUrls(value: unknown, baseUrl: string, out: string[]): void {
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) {
    out.push(resolveUrl(value, baseUrl));
  } else if (Array.isArray(value)) {
    for (const item of value) collectImageUrls(item, baseUrl, out);
  } else if (value && typeof value === 'object') {
    const url = (value as { url?: unknown; contentUrl?: unknown }).url ?? (value as { contentUrl?: unknown }).contentUrl;
    if (url) collectImageUrls(url, baseUrl, out);
  }
}

function parseFromJsonLd(html: string, baseUrl: string): Partial<ParsedProductPage> {
  const products = extractJsonLdProducts(html);
  if (products.length === 0) return {};

  // Prefer the first product with a name -- product pages sometimes list a
  // handful of "related product" entities too; the main one is reliably first.
  const product = products.find((p) => firstString(p.name)) ?? products[0]!;

  const offers = product.offers as Record<string, unknown> | Record<string, unknown>[] | undefined;
  const offer = Array.isArray(offers) ? offers[0] : offers;

  const imageUrls: string[] = [];
  collectImageUrls(product.image, baseUrl, imageUrls);

  const additionalProperties = Array.isArray(product.additionalProperty) ? product.additionalProperty : [];
  const findProperty = (name: string) =>
    firstString(
      additionalProperties.find(
        (p) => typeof p === 'object' && p !== null && typeof (p as { name?: unknown }).name === 'string' && (p as { name: string }).name.toLowerCase() === name,
      ),
    );

  return {
    title: firstString(product.name),
    brand: firstString(product.brand),
    description: firstString(product.description),
    color: firstString(product.color) ?? findProperty('color'),
    material: firstString(product.material) ?? findProperty('material'),
    price: offer ? firstString(offer.price) : null,
    currency: offer ? firstString(offer.priceCurrency) : null,
    imageUrls,
  };
}

function extractMetaContent(html: string, property: string): string | null {
  // Matches both attribute orders: content before/after property|name.
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${property}["'][^>]+content=["']([^"']*)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${property}["']`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return decodeHtmlEntities(match[1]);
  }
  return null;
}

function extractAllMetaContent(html: string, property: string): string[] {
  const results: string[] = [];
  const pattern = new RegExp(`<meta[^>]+(?:property|name)=["']${property}["'][^>]+content=["']([^"']*)["']`, 'gi');
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    if (match[1]) results.push(decodeHtmlEntities(match[1]));
  }
  return results;
}

function parseFromOpenGraph(html: string, baseUrl: string): Partial<ParsedProductPage> {
  const titleTagMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return {
    title: extractMetaContent(html, 'og:title') ?? (titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : null),
    description: extractMetaContent(html, 'og:description') ?? extractMetaContent(html, 'description'),
    brand: extractMetaContent(html, 'product:brand') ?? extractMetaContent(html, 'og:site_name'),
    color: extractMetaContent(html, 'product:color'),
    material: extractMetaContent(html, 'product:material'),
    price: extractMetaContent(html, 'product:price:amount') ?? extractMetaContent(html, 'og:price:amount'),
    currency: extractMetaContent(html, 'product:price:currency') ?? extractMetaContent(html, 'og:price:currency'),
    imageUrls: extractAllMetaContent(html, 'og:image').map((url) => resolveUrl(url, baseUrl)),
  };
}

/** Parses a product page's raw HTML. Never throws -- returns whatever fields were found; all-null/empty means the caller should fall back to manual entry. */
export function parseProductPage(html: string, sourceUrl: string): ParsedProductPage {
  const fromJsonLd = parseFromJsonLd(html, sourceUrl);
  const fromOpenGraph = parseFromOpenGraph(html, sourceUrl);

  return {
    title: fromJsonLd.title ?? fromOpenGraph.title ?? null,
    brand: fromJsonLd.brand ?? fromOpenGraph.brand ?? null,
    description: fromJsonLd.description ?? fromOpenGraph.description ?? null,
    color: fromJsonLd.color ?? fromOpenGraph.color ?? null,
    material: fromJsonLd.material ?? fromOpenGraph.material ?? null,
    price: fromJsonLd.price ?? fromOpenGraph.price ?? null,
    currency: fromJsonLd.currency ?? fromOpenGraph.currency ?? null,
    imageUrls: (fromJsonLd.imageUrls?.length ? fromJsonLd.imageUrls : fromOpenGraph.imageUrls) ?? [],
  };
}

/** True when a parse found enough to act on -- at least a title or an image. Anything less means the page is likely a JS-rendered shell a plain fetch can't see into. */
export function hasUsableProductData(parsed: ParsedProductPage): boolean {
  return Boolean(parsed.title || parsed.imageUrls.length > 0);
}
