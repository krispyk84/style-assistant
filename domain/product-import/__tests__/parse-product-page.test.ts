import { describe, it, expect } from 'vitest';
import { parseProductPage, hasUsableProductData } from '../parse-product-page';

const JSON_LD_PAGE = `
<!doctype html>
<html>
<head>
  <title>Fallback Title</title>
  <meta property="og:title" content="OG Fallback Title" />
  <script type="application/ld+json">
  {
    "@context": "https://schema.org/",
    "@type": "Product",
    "name": "Navy Slim Fit Wool Trousers",
    "brand": { "@type": "Brand", "name": "Spier &amp; Mackay" },
    "description": "A slim fit tailored trouser cut from a mid-weight Italian wool, finished with a flat front.",
    "color": "Navy",
    "material": "Wool",
    "image": ["https://cdn.example.com/trousers-front.jpg", "https://cdn.example.com/trousers-back.jpg"],
    "offers": { "@type": "Offer", "price": "165.00", "priceCurrency": "USD" }
  }
  </script>
</head>
<body><div id="app"></div></body>
</html>
`;

const OPEN_GRAPH_ONLY_PAGE = `
<!doctype html>
<html>
<head>
  <meta property="og:title" content="Slim Trousers in Olive" />
  <meta property="og:description" content="Relaxed through the thigh, tapered at the ankle." />
  <meta property="og:image" content="/images/olive-trousers.jpg" />
  <meta property="product:price:amount" content="49.99" />
  <meta property="product:price:currency" content="EUR" />
  <meta property="og:site_name" content="H&amp;M" />
</head>
<body><div id="root"></div></body>
</html>
`;

const EMPTY_JS_SHELL_PAGE = `
<!doctype html>
<html><head><title></title></head><body><div id="root"></div></body></html>
`;

describe('parseProductPage', () => {
  it('prefers JSON-LD Product data over Open Graph fallbacks', () => {
    const result = parseProductPage(JSON_LD_PAGE, 'https://www.spier-mackay.com/products/navy-trousers');
    expect(result.title).toBe('Navy Slim Fit Wool Trousers');
    expect(result.brand).toBe('Spier & Mackay');
    expect(result.color).toBe('Navy');
    expect(result.material).toBe('Wool');
    expect(result.price).toBe('165.00');
    expect(result.currency).toBe('USD');
    expect(result.imageUrls).toEqual(['https://cdn.example.com/trousers-front.jpg', 'https://cdn.example.com/trousers-back.jpg']);
  });

  it('falls back to Open Graph meta tags when there is no JSON-LD, and resolves relative image URLs', () => {
    const result = parseProductPage(OPEN_GRAPH_ONLY_PAGE, 'https://www2.hm.com/en_us/productpage.12345.html');
    expect(result.title).toBe('Slim Trousers in Olive');
    expect(result.description).toBe('Relaxed through the thigh, tapered at the ankle.');
    expect(result.brand).toBe('H&M');
    expect(result.price).toBe('49.99');
    expect(result.currency).toBe('EUR');
    expect(result.imageUrls).toEqual(['https://www2.hm.com/images/olive-trousers.jpg']);
  });

  it('reports no usable data for a JS-only shell page with no title or images', () => {
    const result = parseProductPage(EMPTY_JS_SHELL_PAGE, 'https://example.com/product/1');
    expect(hasUsableProductData(result)).toBe(false);
  });

  it('reports usable data when only a title was found', () => {
    const result = parseProductPage(JSON_LD_PAGE, 'https://www.spier-mackay.com/products/navy-trousers');
    expect(hasUsableProductData(result)).toBe(true);
  });
});
