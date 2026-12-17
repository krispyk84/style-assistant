import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PropertyRow } from '@/components/ui/property-row';
import { SelectionSheet } from '@/components/ui/selection-sheet';
import { spacing } from '@/constants/theme';
import { db } from '@/lib/db/client';
import { getActiveWearEventItemsForClosetItem } from '@/lib/db/repositories/wear-events.repository';
import { setCareOverride } from '@/lib/garment-care/care-service';
import {
  resolveGarmentGroupForCategory,
  getEffectiveCareProfile,
  isPrimaryCareStepMandatory,
  resolveEffectiveCareMethod,
  type CareMethod,
} from '@/domain/closet/garment-care-defaults';
import { resolveDetailedAvailability } from '@/domain/closet/garment-availability';
import { loadAppSettings } from '@/lib/app-settings-storage';
import { getLocalDayKey, parseDayKey } from '@/lib/week-days';
import { SectionLabel } from './WardrobePropertyList';
import type { ClosetItem } from '@/types/closet';

// ── "Wear & care" — Project Rotation Package 5, Workstream D ───────────────
//
// A fourth disclosure group on Closet Item Detail, appended AFTER
// WardrobePropertyList's existing groups, same SectionLabel/PropertyRow
// system — never a new one. Read-only except the care-method override
// (a real, individual-garment control). Explicitly distinguishes "zero
// recorded wear" from "unknown historical wear" (pre-migration items) —
// never implies a recorded count represents the garment's actual
// lifetime usage before Rotation existed.

const CARE_METHOD_OPTIONS: { value: CareMethod; label: string }[] = [
  { value: 'home-laundry', label: 'Launder at home' },
  { value: 'home-steam', label: 'Steam / Styler' },
  { value: 'professional-press', label: 'Professional pressing' },
  { value: 'professional-dry-clean', label: 'Dry cleaning' },
  { value: 'air-out', label: 'Air out / inspect' },
  { value: 'none', label: 'No automatic care' },
];

const AVAILABILITY_CAPTIONS: Record<string, (expected?: string) => string> = {
  'sent-out': () => 'Sent out for care',
  'expected-return': (expected) => `At the cleaner — back ${expected ? formatShortDate(expected) : 'soon'}`,
  'delayed-return': (expected) => `Return overdue${expected ? ` — expected ${formatShortDate(expected)}` : ''}`,
  'awaiting-professional-care': () => 'Awaiting pickup for professional care',
  'manually-unavailable': () => 'Marked unavailable',
  'mandatory-care-outstanding': () => 'Care needed before wearing again',
  'optional-care-due': () => 'Due for care — still wearable',
};

function formatShortDate(dayKey: string): string {
  const date = parseDayKey(dayKey);
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function WearAndCareSection({ item }: { item: ClosetItem }) {
  const [wearDates, setWearDates] = useState<string[] | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [careOverrideSheetOpen, setCareOverrideSheetOpen] = useState(false);
  const [dressShirtMandatoryPressing, setDressShirtMandatoryPressing] = useState(false);
  // Local optimistic override — `item` is a prop owned by the parent
  // coordinator, which has no refresh signal wired for this sheet today;
  // this keeps the row's own displayed value correct immediately after a
  // pick without needing to thread a refetch through the parent.
  const [localCareOverride, setLocalCareOverride] = useState<CareMethod | null | undefined>(undefined);
  const effectiveCareOverrideSource = localCareOverride !== undefined ? localCareOverride : ((item.careMethodOverride as CareMethod | null) ?? null);

  useEffect(() => {
    void getActiveWearEventItemsForClosetItem(item.id, db).then((rows) => {
      const dates = rows.map((r) => r.event.wornDate).sort().reverse();
      setWearDates(dates);
    });
    void loadAppSettings().then((settings) => setDressShirtMandatoryPressing(Boolean(settings.dressShirtMandatoryPressing)));
  }, [item.id]);

  const group = resolveGarmentGroupForCategory(item.category);
  const profile = getEffectiveCareProfile(group, { dressShirtMandatoryPressing });
  const effectiveMethod = resolveEffectiveCareMethod(profile, effectiveCareOverrideSource);
  // "Don't state the obvious" — a category Workstream A's care-defaults marks as not care-tracked (no steps, no threshold) renders nothing at all.
  const isCareTracked = profile.steps.length > 0 || effectiveCareOverrideSource != null;

  const availability = resolveDetailedAvailability(
    {
      availabilityStatus: item.availabilityStatus,
      expectedAvailableAt: item.expectedAvailableAt,
      manualAvailabilityOverride: item.manualAvailabilityOverride,
      wearsSinceClean: item.wearsSinceClean,
      lastWornAt: item.lastWornAt,
      lastCleanedAt: item.lastCleanedAt,
      effectiveWearsBeforeClean: item.wearsBeforeCleanOverride ?? profile.defaultWearsBeforeClean,
      primaryCareStepMandatory: isPrimaryCareStepMandatory(profile),
    },
    getLocalDayKey(new Date()),
  );

  const availabilityCaption = availability.state === 'available' || availability.state === 'unknown-historical-care' || availability.state === 'available-future'
    ? null // "available" is the common case — don't state the obvious
    : AVAILABILITY_CAPTIONS[availability.state]?.(availability.expectedAvailableAt);

  if (!isCareTracked && !wearDates?.length && !item.lastWornAt) {
    // Nothing genuinely relevant to show for this garment (e.g. an unmapped accessory with no wear logged yet).
    return null;
  }

  return (
    <View>
      <SectionLabel label="Wear & care" />

      <PropertyRow label="Last worn" value={item.lastWornAt ? formatShortDate(getLocalDayKey(new Date(item.lastWornAt))) : 'Not yet logged'} />

      {wearDates !== null ? (
        // Zero recorded wear vs. unknown historical wear are genuinely different claims — never conflated.
        <PropertyRow
          label="Lifetime wears"
          // Project Swiss ER07: customer-facing copy, not the internal
          // project codename.
          value={wearDates.length > 0 ? String(wearDates.length) : item.lastCleanedAt || item.availabilityStatus ? '0' : 'No earlier wear history'}
        />
      ) : null}

      {isCareTracked ? <PropertyRow label="Wears since clean" value={String(item.wearsSinceClean ?? 0)} /> : null}

      {isCareTracked ? (
        <PropertyRow label="Care method" value={CARE_METHOD_OPTIONS.find((o) => o.value === effectiveMethod)?.label ?? 'Not set'} onPress={() => setCareOverrideSheetOpen(true)} />
      ) : null}

      {availabilityCaption ? <PropertyRow label="Availability" value={availabilityCaption} last /> : null}

      {wearDates && wearDates.length > 0 ? (
        <View style={{ marginTop: spacing.sm }}>
          <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel={historyExpanded ? 'Show less wear history' : 'Show wear history'} onPress={() => setHistoryExpanded((v) => !v)}>
            <AppText variant="link">{historyExpanded ? 'Show less' : 'Read more'}</AppText>
          </PressableScale>
          {historyExpanded ? (
            <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
              {wearDates.map((date) => (
                <AppText key={date} variant="secondaryBody" tone="muted">{formatShortDate(date)}</AppText>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Project Swiss ER07: this section had no onward navigation at all —
          a confirmed dead end. The real Care Dashboard already exists and
          is reachable from Closet's own "⋯ Closet tools" menu; this is the
          one link closing the gap, not a second entry point. */}
      {isCareTracked ? (
        <View style={{ marginTop: spacing.sm }}>
          <PressableScale
            scaleOnPress={false}
            accessibilityRole="link"
            accessibilityLabel="Open care dashboard"
            onPress={() => router.push('/care-dashboard' as never)}>
            <AppText variant="link">Open care dashboard</AppText>
          </PressableScale>
        </View>
      ) : null}

      {careOverrideSheetOpen ? (
        <SelectionSheet
          title="Care method"
          options={CARE_METHOD_OPTIONS}
          value={effectiveMethod}
          onSelect={(value) => {
            setLocalCareOverride(value ?? null);
            void setCareOverride(item.id, { careMethodOverride: value ?? null }, db);
          }}
          onClose={() => setCareOverrideSheetOpen(false)}
        />
      ) : null}
    </View>
  );
}
