import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── "The stylist's note." — DESIGN.md's "The Anatomy of a Look" section ────
//
// A personal note, not a chat bubble or an AI-sparkle card: plain Switzer
// typography, no border, no icon. Only ever renders content the
// recommendation actually produced — `whyItWorks` is the lead;
// `stylingDirection`/`fitNotes` are progressive disclosure behind "Explore
// the styling," never shown unsolicited if `whyItWorks` alone already reads
// as complete. Nothing here is invented or re-generated.

export type StylistsNoteProps = {
  whyItWorks?: string | null;
  stylingDirection?: string | null;
  fitNotes?: string[] | null;
  /** Set only when the recommendation came from a named stylist persona (Ask a stylist) — omitted for the default structured-form flow. */
  stylistName?: string | null;
};

export function StylistsNote({ whyItWorks, stylingDirection, fitNotes, stylistName }: StylistsNoteProps) {
  const { theme } = useTheme();
  const [expanded, setExpanded] = useState(false);

  if (!whyItWorks && !stylingDirection && !fitNotes?.length) return null;

  const hasMore = Boolean(stylingDirection || fitNotes?.length);

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="sectionHeading">The stylist&apos;s note.</AppText>

      {whyItWorks ? <AppText tone="muted">{whyItWorks}</AppText> : null}

      {expanded ? (
        <View style={{ gap: spacing.sm }}>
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
        <Pressable accessibilityRole="button" onPress={() => setExpanded((v) => !v)} hitSlop={8}>
          <AppText style={{ color: theme.colors.accent, fontFamily: theme.fonts.sansMedium, fontSize: 13, fontWeight: '600' }}>
            {expanded ? 'Show less' : 'Explore the styling'}
          </AppText>
        </Pressable>
      ) : null}

      {stylistName ? (
        <AppText tone="subtle" style={{ fontSize: 12 }}>
          — {stylistName}
        </AppText>
      ) : null}
    </View>
  );
}
