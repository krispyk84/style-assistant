import { describe, expect, it } from 'vitest';

import { buildVariationLabels, parseGenerationSession } from '../generation-session';
import { buildVariantRequestIds } from '../look-route';

// Package 04 (#59): History variants are related only through the request
// ids the data model itself mints — never by title similarity.
describe('parseGenerationSession', () => {
  it('reads the code-minted -vN variation suffix', () => {
    expect(parseGenerationSession('request-1765700000000-v2')).toEqual({ sessionKey: 'request-1765700000000', variationIndex: 2 });
    expect(parseGenerationSession('request-1765700000000')).toEqual({ sessionKey: 'request-1765700000000', variationIndex: 1 });
  });

  it('agrees with the suffix scheme buildVariantRequestIds actually mints', () => {
    const ids = buildVariantRequestIds('request-42', 3);
    expect(ids.map((id) => parseGenerationSession(id))).toEqual([
      { sessionKey: 'request-42', variationIndex: 2 },
      { sessionKey: 'request-42', variationIndex: 3 },
    ]);
  });

  it('does not treat a -v1 / -v0 tail as a variation', () => {
    expect(parseGenerationSession('request-9-v1').variationIndex).toBe(1);
    expect(parseGenerationSession('request-9-v0').sessionKey).toBe('request-9-v0');
  });
});

describe('buildVariationLabels', () => {
  it('labels every loaded card of a multi-look brief with its real variation index', () => {
    const labels = buildVariationLabels([
      { id: 'request-7-v3:casual', requestId: 'request-7-v3' },
      { id: 'request-7-v2:casual', requestId: 'request-7-v2' },
      { id: 'request-7:casual', requestId: 'request-7' },
    ]);
    expect(labels.get('request-7:casual')).toBe('Variation 1');
    expect(labels.get('request-7-v2:casual')).toBe('Variation 2');
    expect(labels.get('request-7-v3:casual')).toBe('Variation 3');
  });

  it('never relates cards by similar titles — unrelated requests stay unlabelled', () => {
    // Same-looking titles, different briefs: no shared request id, no label.
    const labels = buildVariationLabels([
      { id: 'request-1:business', requestId: 'request-1' },
      { id: 'request-2:business', requestId: 'request-2' },
    ]);
    expect(labels.size).toBe(0);
  });

  it('leaves tier siblings of one multi-tier request to their tier labels', () => {
    const labels = buildVariationLabels([
      { id: 'request-5:casual', requestId: 'request-5' },
      { id: 'request-5:business', requestId: 'request-5' },
    ]);
    expect(labels.size).toBe(0);
  });
});
