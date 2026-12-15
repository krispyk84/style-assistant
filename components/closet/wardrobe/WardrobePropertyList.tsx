import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PropertyRow } from '@/components/ui/property-row';
import { SelectionSheet, type SelectionSheetOption } from '@/components/ui/selection-sheet';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { resolveOutfitColorHex } from '@/lib/outfit-color-swatch';
import {
  CLOSET_COLOR_FAMILY_OPTIONS,
  CLOSET_FIT_STATUS_OPTIONS,
  CLOSET_FORMALITY_OPTIONS,
  CLOSET_FRAME_COLOR_OPTIONS,
  CLOSET_LENS_SHAPE_OPTIONS,
  CLOSET_PATTERN_OPTIONS,
  CLOSET_SEASON_OPTIONS,
  CLOSET_SILHOUETTE_OPTIONS,
  CLOSET_WEIGHT_OPTIONS,
  type ClosetItemColorFamily,
  type ClosetItemFitStatus,
  type ClosetItemFrameColor,
  type ClosetItemLensShape,
  type ClosetItemSilhouette,
} from '@/types/closet';
import {
  colorRepeatsColorFamily,
  getWardrobeStylingFields,
  shouldShowSizeInView,
  wardrobeItemHasPersonalFit,
  type WardrobeStylingField,
} from './wardrobe-field-groups';

// ── The shared wardrobe metadata presentation ───────────────────────────────
//
// DESIGN.md's wardrobe capture/detail redesign: Essentials / Styling
// details / Personal details, as plain stacked property rows — the same
// grouping and the same row component used by the Add to Closet review
// step AND Closet Item Detail (view and edit), so the three read as one
// system rather than three separate mini-designs. Category-aware: a field
// that doesn't apply to this item's category (e.g. silhouette for a watch)
// is never shown — see wardrobe-field-groups.ts.

export type WardrobeFields = {
  title: string;
  brand: string;
  size: string;
  category: string;
  subcategory: string;
  primaryColor: string;
  material: string;
  notes: string;
  colorFamily: ClosetItemColorFamily | undefined;
  silhouette: ClosetItemSilhouette | undefined;
  fitStatus: ClosetItemFitStatus | undefined;
  formality: string | undefined;
  weight: string | undefined;
  pattern: string | undefined;
  season: string | undefined;
  lensShape: ClosetItemLensShape | undefined;
  frameColor: ClosetItemFrameColor | undefined;
};

export type WardrobeFieldSetters = {
  setTitle: (v: string) => void;
  setBrand: (v: string) => void;
  setSize: (v: string) => void;
  setCategory: (v: string) => void;
  setSubcategory: (v: string) => void;
  setPrimaryColor: (v: string) => void;
  setMaterial: (v: string) => void;
  setNotes: (v: string) => void;
  setColorFamily: (v: ClosetItemColorFamily | undefined) => void;
  setSilhouette: (v: ClosetItemSilhouette | undefined) => void;
  setFitStatus: (v: ClosetItemFitStatus | undefined) => void;
  setFormality: (v: string | undefined) => void;
  setWeight: (v: string | undefined) => void;
  setPattern: (v: string | undefined) => void;
  setSeason: (v: string | undefined) => void;
  setLensShape: (v: ClosetItemLensShape | undefined) => void;
  setFrameColor: (v: ClosetItemFrameColor | undefined) => void;
};

type Props = {
  fields: WardrobeFields;
  /** Omit for a read-only "view" presentation — every row renders as plain text, no taps, empty optional rows are skipped. */
  setters?: WardrobeFieldSetters;
};

export function SectionLabel({ label, first }: { label: string; first?: boolean }) {
  return (
    <AppText variant="label" tone="muted" style={{ marginTop: first ? 0 : spacing.lg, marginBottom: spacing.xs }}>
      {label}
    </AppText>
  );
}

const STYLING_LABELS: Record<WardrobeStylingField, string> = {
  colorFamily: 'Color family',
  formality: 'Formality',
  weight: 'Weight',
  pattern: 'Pattern',
  season: 'Season',
  silhouette: 'Silhouette',
  lensShape: 'Lens shape',
  frameColor: 'Frame color',
};

const STYLING_OPTIONS: Record<WardrobeStylingField, readonly SelectionSheetOption<string>[]> = {
  colorFamily: CLOSET_COLOR_FAMILY_OPTIONS,
  formality: CLOSET_FORMALITY_OPTIONS,
  weight: CLOSET_WEIGHT_OPTIONS,
  pattern: CLOSET_PATTERN_OPTIONS,
  season: CLOSET_SEASON_OPTIONS,
  silhouette: CLOSET_SILHOUETTE_OPTIONS,
  lensShape: CLOSET_LENS_SHAPE_OPTIONS,
  frameColor: CLOSET_FRAME_COLOR_OPTIONS,
};

function labelFor(field: WardrobeStylingField, value: string | undefined): string | undefined {
  if (!value) return undefined;
  return STYLING_OPTIONS[field].find((o) => o.value === value)?.label ?? value;
}

export function WardrobePropertyList({ fields, setters }: Props) {
  const { theme } = useTheme();
  const editable = Boolean(setters);
  const [activeSheet, setActiveSheet] = useState<WardrobeStylingField | 'fitStatus' | null>(null);

  const stylingFields = getWardrobeStylingFields(fields.category, fields.subcategory).filter((f) => f !== 'colorFamily');
  const hasPersonalFit = wardrobeItemHasPersonalFit(fields.category, fields.subcategory);

  function setStylingField(field: WardrobeStylingField, value: string | undefined) {
    if (!setters) return;
    switch (field) {
      case 'colorFamily': setters.setColorFamily(value as ClosetItemColorFamily | undefined); break;
      case 'formality': setters.setFormality(value); break;
      case 'weight': setters.setWeight(value); break;
      case 'pattern': setters.setPattern(value); break;
      case 'season': setters.setSeason(value); break;
      case 'silhouette': setters.setSilhouette(value as ClosetItemSilhouette | undefined); break;
      case 'lensShape': setters.setLensShape(value as ClosetItemLensShape | undefined); break;
      case 'frameColor': setters.setFrameColor(value as ClosetItemFrameColor | undefined); break;
    }
  }

  function renderStylingRow(field: WardrobeStylingField, last: boolean) {
    const value = fields[field] as string | undefined;
    if (!editable && !value) return null;
    return (
      <PropertyRow
        key={field}
        label={STYLING_LABELS[field]}
        value={labelFor(field, value)}
        onPress={editable ? () => setActiveSheet(field) : undefined}
        last={last}
      />
    );
  }

  // Read-only Essentials rows (Project Swiss Package 05 — #41). A missing
  // optional value renders no row at all (never a bare "—"); "One Size" is
  // hidden where size has no meaning for the category (a duffel); and the
  // free-text Color row is merged into the Color family swatch only when
  // the two say exactly the same thing. Edit mode is unaffected.
  const colorMerged = colorRepeatsColorFamily(fields.primaryColor, fields.colorFamily);
  const readOnlyEssentials: { label: string; value: string }[] = editable
    ? []
    : [
        ...(fields.subcategory ? [{ label: 'Subcategory', value: fields.subcategory }] : []),
        ...(shouldShowSizeInView(fields.category, fields.subcategory, fields.size) ? [{ label: 'Size', value: fields.size }] : []),
        ...(fields.primaryColor.trim() && !colorMerged ? [{ label: 'Color', value: fields.primaryColor }] : []),
        ...(fields.material.trim() ? [{ label: 'Material', value: fields.material }] : []),
      ];

  return (
    <View>
      {editable || readOnlyEssentials.length > 0 ? <SectionLabel label="Essentials" first /> : null}
      {editable && setters ? (
        <>
          <PropertyRow label="Title" value={fields.title} placeholder="e.g. Navy slim trousers" onChangeText={setters.setTitle} returnKeyType="next" />
          <PropertyRow label="Category" value={fields.category} placeholder="e.g. Trousers" onChangeText={setters.setCategory} returnKeyType="next" />
          <PropertyRow label="Subcategory" value={fields.subcategory} placeholder="e.g. Slim-cut chinos" onChangeText={setters.setSubcategory} returnKeyType="next" />
          <PropertyRow label="Brand" value={fields.brand} placeholder="e.g. COS" onChangeText={setters.setBrand} returnKeyType="next" />
          <PropertyRow label="Size" value={fields.size} placeholder="e.g. M / 32" onChangeText={setters.setSize} returnKeyType="next" />
          <PropertyRow label="Primary color" value={fields.primaryColor} placeholder="e.g. Navy" onChangeText={setters.setPrimaryColor} returnKeyType="next" />
          <PropertyRow label="Material" value={fields.material} placeholder="e.g. Wool" onChangeText={setters.setMaterial} returnKeyType="done" last />
        </>
      ) : (
        <>
          {/* No Title / Brand / Category rows in read-only view: the
              detail heading already carries the sentence-cased title and
              the brand · category metadata line, so repeating them here
              would restate the same values. The Subcategory row stays —
              it is the only surface for the subcategory in read-only view
              (edit mode keeps Title / Category / Subcategory / Brand as
              inputs). */}
          {readOnlyEssentials.map((row, index) => (
            <PropertyRow key={row.label} label={row.label} value={row.value} last={index === readOnlyEssentials.length - 1} />
          ))}
        </>
      )}

      {/* Color family — the one deliberate visual exception: restrained swatches rather than a text row. */}
      {editable || fields.colorFamily || stylingFields.some((f) => fields[f]) ? (
        <SectionLabel label="Styling details" first={!editable && readOnlyEssentials.length === 0} />
      ) : null}
      {editable || fields.colorFamily ? (
        <>
          <View style={{ gap: spacing.xs }}>
            {/* Merged with an identical free-text Color (read-only only), so
                the one remaining row is simply "Color". */}
            <AppText variant="secondaryBody" tone="muted">{!editable && colorMerged ? 'Color' : 'Color family'}</AppText>
            {editable ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingVertical: spacing.xs }}>
                {CLOSET_COLOR_FAMILY_OPTIONS.map((option) => {
                  const hex = resolveOutfitColorHex(option.value) ?? theme.colors.subtleSurface;
                  const selected = fields.colorFamily === option.value;
                  return (
                    <PressableScale
                      key={option.value}
                      accessibilityRole="button"
                      accessibilityLabel={option.label}
                      accessibilityState={{ selected }}
                      onPress={() => setters?.setColorFamily(selected ? undefined : option.value)}
                      style={{ alignItems: 'center', gap: 4, width: 44 }}>
                      <View
                        style={{
                          alignItems: 'center',
                          backgroundColor: hex,
                          borderColor: selected ? theme.colors.accent : theme.colors.border,
                          borderRadius: radius.pill,
                          borderWidth: selected ? 2 : 1,
                          height: 30,
                          justifyContent: 'center',
                          width: 30,
                        }}
                      />
                      <AppText numberOfLines={1} variant="caption" tone={selected ? undefined : 'subtle'}>
                        {option.label}
                      </AppText>
                    </PressableScale>
                  );
                })}
              </View>
            ) : (
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs, paddingVertical: spacing.xs }}>
                <View
                  style={{
                    backgroundColor: resolveOutfitColorHex(fields.colorFamily) ?? theme.colors.subtleSurface,
                    borderColor: theme.colors.border,
                    borderRadius: radius.pill,
                    borderWidth: 1,
                    height: 18,
                    width: 18,
                  }}
                />
                <AppText variant="body">
                  {CLOSET_COLOR_FAMILY_OPTIONS.find((o) => o.value === fields.colorFamily)?.label}
                </AppText>
              </View>
            )}
          </View>
        </>
      ) : null}

      {stylingFields.map((field, index) => renderStylingRow(field, index === stylingFields.length - 1))}

      {editable || (hasPersonalFit && fields.fitStatus) || fields.notes ? (
        <SectionLabel label="Personal details" />
      ) : null}

      {hasPersonalFit && (editable || fields.fitStatus) ? (
        <PropertyRow
          label="Personal fit"
          value={CLOSET_FIT_STATUS_OPTIONS.find((o) => o.value === fields.fitStatus)?.label}
          onPress={editable ? () => setActiveSheet('fitStatus') : undefined}
        />
      ) : null}

      {editable && setters ? (
        <PropertyRow label="Notes" value={fields.notes} placeholder="Any additional details…" onChangeText={setters.setNotes} last />
      ) : fields.notes ? (
        <PropertyRow label="Notes" value={fields.notes} last />
      ) : null}

      {activeSheet && activeSheet !== 'fitStatus' ? (
        <SelectionSheet
          title={STYLING_LABELS[activeSheet]}
          options={STYLING_OPTIONS[activeSheet]}
          value={fields[activeSheet] as string | undefined}
          onSelect={(v) => setStylingField(activeSheet, v)}
          onClose={() => setActiveSheet(null)}
        />
      ) : null}

      {activeSheet === 'fitStatus' ? (
        <SelectionSheet
          title="Personal fit"
          options={CLOSET_FIT_STATUS_OPTIONS}
          value={fields.fitStatus}
          onSelect={(v) => setters?.setFitStatus(v as ClosetItemFitStatus | undefined)}
          onClose={() => setActiveSheet(null)}
        />
      ) : null}
    </View>
  );
}
