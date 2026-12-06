import { describe, expect, it } from 'vitest';

import { ZOOM_HINT_TOTAL_DURATION_MS } from '../zoom-hint-timing';

describe('ZOOM_HINT_TOTAL_DURATION_MS', () => {
  it('falls within DESIGN.md\'s "approximately 1.2-1.5 seconds" spec range', () => {
    expect(ZOOM_HINT_TOTAL_DURATION_MS).toBeGreaterThanOrEqual(1200);
    expect(ZOOM_HINT_TOTAL_DURATION_MS).toBeLessThanOrEqual(1500);
  });
});
