/**
 * IconSpecimenScreen — CP03B visual-review aid (Dec 8, 2026).
 *
 * One screen showing every migrated icon at its real usage sizes (14 / 20 /
 * 28 — most call sites use 14–22, extremes 8–40), plus the three tuned
 * non-default stroke weights (tab bar, Create button, viewer chrome) rendered
 * exactly as their call sites render them.
 *
 * This is a review aid, not a product surface: it has no tab entry and is
 * reachable only at `/icon-specimen`. The visual pass itself is Karim's
 * iPhone. Remove this screen (and its route registration in
 * `app/_layout.tsx`) once the visual pass is accepted.
 */

import React from 'react';
import { View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { ScreenHeader } from '@/components/ui/screen-header';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

import {
  ICON_SPECIMEN_SECTIONS,
  ICON_SPECIMEN_SIZES,
  ICON_SPECIMEN_SOURCES,
  ICON_SPECIMEN_TUNED_WEIGHTS,
} from './icon-specimen-data';

function SpecimenRow({ name }: { name: AppIconName }) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: theme.colors.border,
        borderBottomWidth: 1,
        flexDirection: 'row',
        paddingVertical: spacing.sm,
      }}>
      <View style={{ flex: 1, paddingRight: spacing.md }}>
        <AppText variant="body">{name}</AppText>
        <AppText variant="metadata" tone="muted">
          {ICON_SPECIMEN_SOURCES[name]}
        </AppText>
      </View>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md }}>
        {ICON_SPECIMEN_SIZES.map((size) => (
          <View key={size} style={{ alignItems: 'center', width: 28 }}>
            <AppIcon name={name} size={size} color={theme.colors.text} />
          </View>
        ))}
      </View>
    </View>
  );
}

export function IconSpecimenScreen() {
  const { theme } = useTheme();

  return (
    <AppScreen scrollable>
      <ScreenHeader title="Icon specimen" showBack />
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
        <AppText variant="body">
          CP03B visual review. Every icon at 14, 20 and 28 — the sizes most call sites use. All Hugeicons
          Free (Stroke Rounded) at the native 1.5 stroke, except the two brand marks, which keep their
          Streamline paths.
        </AppText>

        {ICON_SPECIMEN_SECTIONS.map((section) => (
          <View key={section.title} style={{ marginTop: spacing.lg }}>
            <AppText variant="sectionHeading">{section.title}</AppText>
            {section.names.map((name) => (
              <SpecimenRow key={name} name={name} />
            ))}
          </View>
        ))}

        <View style={{ marginTop: spacing.lg }}>
          <AppText variant="sectionHeading">Tuned weights</AppText>
          <AppText variant="secondaryBody">
            The only call sites that override the default 1.5 stroke, at 22 — rendered exactly as they
            ship.
          </AppText>
          {ICON_SPECIMEN_TUNED_WEIGHTS.map((group) => (
            <View
              key={group.label}
              style={{
                borderBottomColor: theme.colors.border,
                borderBottomWidth: 1,
                paddingVertical: spacing.sm,
              }}>
              <AppText variant="body">{group.label}</AppText>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs }}>
                {group.names.map((name) => (
                  <AppIcon
                    key={name}
                    name={name}
                    size={22}
                    color={theme.colors.text}
                    strokeWidth={group.strokeWidth}
                  />
                ))}
              </View>
            </View>
          ))}
        </View>

        <AppText variant="secondaryBody" style={{ marginBottom: spacing.xl, marginTop: spacing.lg }}>
          Review aid only — remove this screen and its route once the visual pass is accepted.
        </AppText>
      </View>
    </AppScreen>
  );
}
