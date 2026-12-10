import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── "The stylist's note." — DESIGN.md's "The Anatomy of a Look" section ────
//
// A personal note, not a chat bubble or an AI-sparkle card: plain Switzer
// typography, no border, no icon. Only ever renders content the
// recommendation actually produced — `whyItWorks` is the lead;
// `stylingDirection`/`fitNotes` are progressive disclosure behind "Read
// more," never shown unsolicited if `whyItWorks` alone already reads
// as complete. Nothing here is invented or re-generated.

export type StylistsNoteProps = {
  whyItWorks?: string | null;
  stylingDirection?: string | null;
  fitNotes?: string[] | null;
  /** Set only when the recommendation came from a named stylist persona (Ask a stylist) — omitted for the default structured-form flow. */
  stylistName?: string | null;
};

/**
 * The first meaningful sentence of `text` — a deterministic excerpt, never
 * an AI summary. Falls back to the full string when no sentence boundary is
 * found (a single short line needs no excerpting).
 */
function firstSentence(text: string): string {
  const match = text.match(/^.*?[.!?](?=\s|$)/);
  return match ? match[0].trim() : text.trim();
}

export function StylistsNote({ whyItWorks, stylingDirection, fitNotes, stylistName }: StylistsNoteProps) {
  const { theme } = useTheme();
  const [expanded, setExpanded] = useState(false);

  if (!whyItWorks && !stylingDirection && !fitNotes?.length) return null;

  const excerpt = whyItWorks ? firstSentence(whyItWorks) : null;
  const restOfWhyItWorks = whyItWorks && excerpt && excerpt.length < whyItWorks.trim().length
    ? whyItWorks.trim().slice(excerpt.length).trim()
    : null;
  const hasMore = Boolean(restOfWhyItWorks || stylingDirection || fitNotes?.length);

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="sectionHeading">The stylist&apos;s note.</AppText>

      {excerpt ? <AppText tone="muted">{excerpt}</AppText> : null}

      {expanded ? (
        <View style={{ gap: spacing.sm }}>
          {restOfWhyItWorks ? <AppText tone="muted">{restOfWhyItWorks}</AppText> : null}
          {stylingDirection ? <AppText tone="muted">{stylingDirection}</AppText> : null}
          {fitNotes?.length ? (
            <View style={{ gap: 2 }}>
              {fitNotes.map((note) => (
                <AppText key={note} tone="muted">• {note}</AppText>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {hasMore ? (
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((v) => !v)}
          hitSlop={13}>
          <AppText variant="label" style={{ color: theme.colors.accent }}>
            {expanded ? 'Show less' : 'Read more'}
          </AppText>
        </PressableScale>
      ) : null}

      {stylistName ? (
        <AppText variant="metadata" tone="subtle">
          — {stylistName}
        </AppText>
      ) : null}
    </View>
  );
}
