import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import {
  Animated, Easing, FlatList, LayoutAnimation, Platform, SectionList, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { CategoryFilterModal } from '@/components/closet/CategoryFilterModal';
import { ClosetGridRow, ClosetGridRowSeparator } from '@/components/closet/ClosetGrid';
import { EmptyState } from '@/components/ui/empty-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { SaveToClosetModal } from '@/components/closet/save-to-closet-modal';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SkeletonGrid } from '@/components/ui/skeleton';
import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useReduceMotionEnabled } from '@/hooks/use-reduce-motion';
import type { ClosetItem } from '@/types/closet';
import {
  type CategoryEntry, type ClosetRow, type ClosetSection,
} from './closet-grid-utils';
import type { ClosetSortMode } from './useClosetNavigation';

// ── Props ─────────────────────────────────────────────────────────────────────

// The search field types at the `body` role's family/size (no lineHeight on
// a single-line TextInput -- see components/ui/text-input.tsx).
const SEARCH_TEXT = textRoleStyle('body');

export type ClosetScreenViewProps = {
  // Data
  isLoading: boolean;
  itemCount: number;
  eligibleItemCount: number;
  categories: CategoryEntry[];
  sections: ClosetSection[];
  // Navigation / filter
  selectedCategory: string | null;
  filteredRows: ClosetRow[];
  filterModalVisible: boolean;
  onFilterPress: () => void;
  onCategorySelect: (cat: string | null) => void;
  onFilterModalClose: () => void;
  // Sort
  sortMode: ClosetSortMode;
  onToggleSort: () => void;
  useFlatList: boolean;
  // Add item modal
  addModalVisible: boolean;
  onAddPress: () => void;
  onAddModalClose: () => void;
  onNewItemSaved: (item: ClosetItem) => void;
  // Help Me Pick
  onHelpMePickPress: () => void;
  // Closet Analyser
  onAnalysePress: () => void;
  // Generate 5 Outfits
  onGenerateOutfitsPress: () => void;
  // Closet Fit Check ("Does this work in my closet?")
  onFitCheckPress: () => void;
  // Wardrobe Score (analytics: essentials, versatility, trend relevance) —
  // reachable from the Closet Options accordion; opening it never triggers
  // paid AI analysis (the score is computed locally, see wardrobeScoreService).
  onWardrobeScorePress: () => void;
  // Search
  searchOpen: boolean;
  searchQuery: string;
  searchResults: ClosetItem[];
  onSearchToggle: () => void;
  onSearchQueryChange: (query: string) => void;
  // Grid
  cellWidth: number;
  onPressItem: (item: ClosetItem) => void;
  flatListRef: React.RefObject<FlatList<ClosetRow> | null>;
  sectionListRef: React.RefObject<SectionList<ClosetRow> | null>;
  // Pair 2 items into a new combined closet item (e.g. blazer + trousers -> suit)
  isPairSelectMode: boolean;
  onTogglePairSelectMode: () => void;
  pairSelectedIds: string[];
  onTogglePairItemSelected: (item: ClosetItem) => void;
  onCreatePair: () => void;
  isCreatingPair: boolean;
  pairError: string | null;
};

// ── View ──────────────────────────────────────────────────────────────────────

export function ClosetScreenView({
  isLoading,
  itemCount,
  eligibleItemCount,
  categories,
  sections,
  selectedCategory,
  filteredRows,
  filterModalVisible,
  onFilterPress,
  onCategorySelect,
  onFilterModalClose,
  sortMode,
  onToggleSort,
  useFlatList,
  addModalVisible,
  onAddPress,
  onAddModalClose,
  onNewItemSaved,
  onHelpMePickPress,
  onAnalysePress,
  onGenerateOutfitsPress,
  onFitCheckPress,
  onWardrobeScorePress,
  searchOpen,
  searchQuery,
  searchResults,
  onSearchToggle,
  onSearchQueryChange,
  cellWidth,
  onPressItem,
  flatListRef,
  sectionListRef,
  isPairSelectMode,
  onTogglePairSelectMode,
  pairSelectedIds,
  onTogglePairItemSelected,
  onCreatePair,
  isCreatingPair,
  pairError,
}: ClosetScreenViewProps) {
  const { theme } = useTheme();
  const reduceMotion = useReduceMotionEnabled();
  const activeLabel = selectedCategory ?? 'All items';
  const pairSelectedIdSet = React.useMemo(() => new Set(pairSelectedIds), [pairSelectedIds]);
  // The pairing action bar's real height, measured on layout -- the list's
  // bottom padding follows it, so the last grid row is never covered by the
  // bar (a hardcoded estimate was wrong whenever the error line appeared).
  // The tab bar sits in-flow below this scene, so no home-indicator inset
  // is added here: the bar already ends above the tab bar.
  const [pairBarHeight, setPairBarHeight] = useState(0);
  const pairBarSpace = isPairSelectMode ? pairBarHeight : 0;

  // ── Floating add button — appears once header scrolls out of view ────────────
  const [fabVisible, setFabVisible] = useState(false);
  const fabOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      fabOpacity.setValue(fabVisible ? 1 : 0);
      return;
    }
    Animated.timing(fabOpacity, {
      toValue: fabVisible ? 1 : 0,
      duration: motion.duration.crossfade,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [fabVisible, fabOpacity, reduceMotion]);

  const handleScroll = useCallback(
    (e: { nativeEvent: { contentOffset: { y: number } } }) => {
      setFabVisible(e.nativeEvent.contentOffset.y > 80);
    },
    [],
  );

  // ── Options accordion ────────────────────────────────────────────────────────
  const [optionsOpen, setOptionsOpen] = useState(false);
  const chevronAnim = useRef(new Animated.Value(0)).current;
  const chevronRotate = chevronAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });
  const optionsOpacity = useRef(new Animated.Value(0)).current;

  function toggleOptions() {
    const next = !optionsOpen;
    setOptionsOpen(next);
    if (reduceMotion) {
      // No movement at all: the chevron and the content snap to their
      // resting states instantly.
      chevronAnim.setValue(next ? 1 : 0);
      optionsOpacity.setValue(next ? 1 : 0);
      return;
    }
    LayoutAnimation.configureNext({
      duration: motion.duration.expand,
      update: { type: LayoutAnimation.Types.easeInEaseOut },
    });
    Animated.timing(chevronAnim, { toValue: next ? 1 : 0, duration: motion.duration.expand, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    Animated.timing(optionsOpacity, { toValue: next ? 1 : 0, duration: motion.duration.crossfade, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }

  // renderItem is stable unless cellWidth, onPressItem, or pair-select state changes
  const renderRow = useCallback(
    ({ item: row }: { item: ClosetRow }) => (
      <ClosetGridRow
        row={row}
        cellWidth={cellWidth}
        onPressItem={onPressItem}
        isSelectMode={isPairSelectMode}
        selectedItemIds={pairSelectedIdSet}
        onToggleSelect={onTogglePairItemSelected}
      />
    ),
    [cellWidth, onPressItem, isPairSelectMode, pairSelectedIdSet, onTogglePairItemSelected],
  );

  const pillStyle = {
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  } as const;

  const listHeaderContent = (
    <View style={{ gap: spacing.xl, paddingBottom: spacing.xs }}>
      {/* Title + search/add buttons (original position) */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <AppText variant="pageTitle">My Closet</AppText>
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {itemCount > 0 && !isPairSelectMode ? (
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel={searchOpen ? 'Close search' : 'Search closet'}
              hitSlop={8}
              onPress={onSearchToggle}
              style={{
                alignItems: 'center',
                backgroundColor: searchOpen ? theme.colors.accent : theme.colors.surface,
                borderColor: searchOpen ? theme.colors.accent : theme.colors.border,
                borderRadius: radius.pill,
                borderWidth: 1,
                height: 40,
                justifyContent: 'center',
                width: 40,
              }}>
              <AppIcon
                color={searchOpen ? theme.colors.inverseText : theme.colors.text}
                name={searchOpen ? 'close' : 'search'}
                size={18}
              />
            </PressableScale>
          ) : null}
          <PressableScale
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityLabel="Add a piece"
            hitSlop={8}
            onPress={onAddPress}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.accent,
              borderRadius: radius.pill,
              height: 40,
              justifyContent: 'center',
              width: 40,
            }}>
            <AppIcon color={theme.colors.inverseText} name="add" size={22} />
          </PressableScale>
        </View>
      </View>

      {/* Search input — appears when search is toggled, autoFocuses to open the keyboard */}
      {searchOpen && !isPairSelectMode ? (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: radius.sm,
            borderWidth: 1,
            flexDirection: 'row',
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.xs,
          }}>
          <AppIcon color={theme.colors.mutedText} name="search" size={16} />
          <TextInput
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            placeholder="Search brand or description"
            placeholderTextColor={theme.colors.subtleText}
            value={searchQuery}
            onChangeText={onSearchQueryChange}
            style={{
              color: theme.colors.text,
              flex: 1,
              fontFamily: SEARCH_TEXT.fontFamily,
              fontSize: SEARCH_TEXT.fontSize,
              paddingVertical: spacing.xs,
            }}
          />
          {searchQuery.length > 0 ? (
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={14}
              onPress={() => onSearchQueryChange('')}>
              <AppIcon color={theme.colors.mutedText} name="close" size={16} />
            </PressableScale>
          ) : null}
        </View>
      ) : null}

      {/* Closet loading — neutral, grid-shaped skeleton placeholders (DESIGN.md's
          loading hierarchy: "Closet loading -> neutral skeleton placeholders"),
          matching ClosetGridItem's own aspect ratio/radius so nothing shifts
          when real thumbnails arrive. Caption lines are sketched too, so the
          rows don't grow when the real titles land. */}
      {isLoading && cellWidth > 0 ? (
        <SkeletonGrid columns={3} rows={2} cellWidth={cellWidth} />
      ) : null}

      {/* Sort segmented control + (when grouping by Type) the type filter pill */}
      {!isLoading && itemCount > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <SegmentedControl
            options={['recent', 'category'] as const}
            value={sortMode}
            onChange={(next) => {
              if (next !== sortMode) onToggleSort();
            }}
            displayLabels={{ recent: 'Recent', category: 'Type' }}
          />
          {sortMode === 'category' ? (
            <View style={{ alignItems: 'flex-start' }}>
              <PressableScale
                scaleOnPress={false}
                onPress={onFilterPress}
                accessibilityRole="button"
                accessibilityLabel={`Filter: ${activeLabel}`}
                hitSlop={5}
                style={[pillStyle, { alignSelf: 'flex-start' }]}>
                <AppText variant="label">{activeLabel}</AppText>
                <AppIcon color={theme.colors.mutedText} name="chevron-down" size={14} />
              </PressableScale>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Options accordion */}
      {!isLoading && itemCount > 0 ? (
        <>
          <PressableScale
            scaleOnPress={false}
            hitSlop={8}
            onPress={toggleOptions}
            accessibilityRole="button"
            accessibilityLabel="Options"
            accessibilityState={{ expanded: optionsOpen }}
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingVertical: spacing.xs,
            }}>
            <AppText variant="label" tone="muted">
              Options
            </AppText>
            <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
              <AppIcon color={theme.colors.mutedText} name="chevron-right" size={14} />
            </Animated.View>
          </PressableScale>

          {optionsOpen ? (
            <Animated.View style={{ opacity: optionsOpacity }}>
              {eligibleItemCount >= 10 ? (
                <>
                  <ClosetOptionRow
                    icon="sparkles"
                    title="Help me pick an anchor"
                    description="Let a stylist choose your starting piece"
                    onPress={onHelpMePickPress}
                  />
                  <ClosetOptionRow
                    icon="layers"
                    title="Wardrobe intelligence"
                    description="See how complete and versatile your wardrobe is"
                    onPress={onAnalysePress}
                  />
                  <ClosetOptionRow
                    icon="magic-wand"
                    title="Generate 5 outfits"
                    description="Built entirely from what you already own"
                    onPress={onGenerateOutfitsPress}
                  />
                </>
              ) : eligibleItemCount > 0 ? (
                <AppText variant="secondaryBody" tone="muted">
                  Add {10 - eligibleItemCount} more top{10 - eligibleItemCount === 1 ? '' : 's'}, bottom{10 - eligibleItemCount === 1 ? '' : 's'}, or outerwear to unlock Help me pick, Wardrobe intelligence, and Generate 5 outfits.
                </AppText>
              ) : null}

              {/* Closet Fit Check — available as soon as the closet has any items,
                  so the user can sanity-check purchases before bulking up the wardrobe. */}
              <ClosetOptionRow
                icon="search"
                title="Does this work in my closet?"
                description="Check a piece you're considering against your wardrobe"
                onPress={onFitCheckPress}
              />
              {/* Wardrobe Score — the /wardrobe-score screen was built but had
                  no entry point (Phase 00 defect 3); it lives here in the
                  Options accordion, next to Fit Check, gated by the accordion
                  itself (only renders when the closet has items). Opening it
                  never triggers paid AI analysis — the score is computed
                  locally (see wardrobeScoreService). */}
              <ClosetOptionRow
                icon="star"
                title="Wardrobe Score"
                description="See how your closet scores on essentials, versatility, and trends."
                onPress={onWardrobeScorePress}
                showDivider={itemCount >= 2}
              />

              {/* Pair 2 items (e.g. a blazer + trousers) into a new combined closet item */}
              {itemCount >= 2 ? (
                <ClosetOptionRow
                  icon={isPairSelectMode ? 'close' : 'add-circle'}
                  title={isPairSelectMode ? 'Cancel pairing' : 'Pair two items'}
                  description={isPairSelectMode ? 'Tap two items below, or cancel' : 'Combine e.g. a blazer + trousers into a suit'}
                  onPress={onTogglePairSelectMode}
                  showChevron={!isPairSelectMode}
                  showDivider={false}
                />
              ) : null}
            </Animated.View>
          ) : null}
        </>
      ) : null}

      {/* Empty state */}
      {!isLoading && itemCount === 0 ? (
        <EmptyState
          title="Your closet is empty"
          message="Add your first pieces to start cataloguing your wardrobe."
          actionLabel="Add a piece"
          onAction={onAddPress}
        />
      ) : null}
    </View>
  );

  // Search results renderer — single column list, thumbnail + brand + title.
  const renderSearchResult = useCallback(
    ({ item }: { item: ClosetItem }) => (
      <ClosetSearchResultRow item={item} onPress={onPressItem} />
    ),
    [onPressItem],
  );

  // While the search bar is open, render a single-column search-results FlatList
  // regardless of whether the user has typed anything yet. Swapping the list type only
  // on `searchOpen` (not on `query.length > 0`) means the first keystroke does NOT
  // remount the list — which would unmount and re-`autoFocus` the TextInput, causing
  // the keyboard to flicker and the user to accidentally tap rows underneath.
  const trimmedQuery = searchQuery.trim();
  // Rows are keyed by their joined item ids: a row's identity follows its
  // contents, so a sketch finishing (or any poll update that keeps the same
  // items) never remounts the row or re-decodes its images. Insert/delete
  // still rechunks the rows and re-keys the ones after the change -- true
  // per-item stability would need a single-item list with numColumns, which
  // is a larger refactor recorded in PILOT_NOTES.md.
  const rowKeyExtractor = useCallback((row: ClosetRow) => row.map((i) => i.id).join(','), []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['left', 'right']}>
      {searchOpen && !isPairSelectMode ? (
        <FlatList<ClosetItem>
          data={trimmedQuery ? searchResults : []}
          keyExtractor={(item) => item.id}
          renderItem={renderSearchResult}
          ListHeaderComponent={listHeaderContent}
          ItemSeparatorComponent={ClosetSearchSeparator}
          ListEmptyComponent={
            <View style={{ paddingVertical: spacing.xl }}>
              <AppText variant="secondaryBody" tone="muted">
                {trimmedQuery
                  ? `No items match "${trimmedQuery}".`
                  : 'Type to search by brand or description.'}
              </AppText>
            </View>
          }
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl }}
          windowSize={5}
          maxToRenderPerBatch={5}
          initialNumToRender={6}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        />
      ) : useFlatList ? (
        <FlatList<ClosetRow>
          ref={flatListRef}
          data={filteredRows}
          keyExtractor={rowKeyExtractor}
          renderItem={renderRow}
          ListHeaderComponent={listHeaderContent}
          ItemSeparatorComponent={ClosetGridRowSeparator}
          ListEmptyComponent={
            !isLoading ? (
              <View style={{ paddingVertical: spacing.lg }}>
                <AppText variant="secondaryBody" tone="muted">
                  No items in this category.
                </AppText>
              </View>
            ) : null
          }
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl + pairBarSpace }}
          windowSize={5}
          maxToRenderPerBatch={5}
          initialNumToRender={6}
          removeClippedSubviews={Platform.OS === 'android'}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={handleScroll}
          onScrollToIndexFailed={(info) => {
            flatListRef.current?.scrollToOffset({
              offset: info.averageItemLength * info.index,
              animated: true,
            });
          }}
        />
      ) : (
        <SectionList<ClosetRow>
          ref={sectionListRef}
          sections={sections}
          keyExtractor={rowKeyExtractor}
          renderItem={renderRow}
          renderSectionHeader={({ section: { title } }) => (
            <View accessibilityRole="header" style={{ paddingBottom: spacing.md, paddingTop: spacing.xl }}>
              <AppText variant="itemTitle" tone="muted">
                {title}
              </AppText>
            </View>
          )}
          ListHeaderComponent={listHeaderContent}
          ItemSeparatorComponent={ClosetGridRowSeparator}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl + pairBarSpace }}
          windowSize={5}
          maxToRenderPerBatch={5}
          initialNumToRender={6}
          removeClippedSubviews={Platform.OS === 'android'}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={handleScroll}
          onScrollToIndexFailed={() => undefined}
        />
      )}

      {/* Floating add button — appears over content once header scrolls off screen,
          mirrors the AppScreen floatingBack pattern exactly. It fades over
          `motion.duration.crossfade` (instant under Reduce Motion) instead of
          popping in. Pill shape + shadow are the floating-pill pattern
          (DESIGN.md's radius table, `pill` row, decided in 02C): the shadow
          separates a floating control from the content scrolling beneath it,
          not decorative elevation. */}
      <Animated.View
        pointerEvents={fabVisible ? 'auto' : 'none'}
        style={{
          opacity: fabOpacity,
          position: 'absolute',
          right: spacing.lg,
          top: spacing.md,
        }}>
        <PressableScale
          hitSlop={8}
          onPress={onAddPress}
          accessibilityRole="button"
          accessibilityLabel="Add a piece"
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: radius.pill,
            borderWidth: 1,
            elevation: 4,
            flexDirection: 'row',
            gap: spacing.xs,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.1,
            shadowRadius: 8,
          }}>
          <AppIcon color={theme.colors.text} name="add" size={16} />
          <AppText variant="label">Add</AppText>
        </PressableScale>
      </Animated.View>

      {/* Pairing action bar — fixed at the bottom while select mode is active */}
      {isPairSelectMode ? (
        <View
          onLayout={(e) => setPairBarHeight(e.nativeEvent.layout.height)}
          style={{
            backgroundColor: theme.colors.surface,
            borderTopColor: theme.colors.border,
            borderTopWidth: 1,
            bottom: 0,
            left: 0,
            paddingBottom: spacing.md,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.md,
            position: 'absolute',
            right: 0,
          }}>
          {pairError ? (
            <AppText variant="secondaryBody" style={{ color: theme.colors.danger, paddingBottom: spacing.sm }}>{pairError}</AppText>
          ) : null}
          <View style={{ alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, justifyContent: 'space-between' }}>
            <AppText variant="metadata" tone="muted">
              {pairSelectedIds.length}/2 selected
            </AppText>
            <PrimaryButton
              label={isCreatingPair ? 'Creating' : 'Create pair'}
              icon="add-circle"
              size="compact"
              variant="primary"
              loading={isCreatingPair}
              disabled={pairSelectedIds.length !== 2}
              onPress={onCreatePair}
            />
          </View>
        </View>
      ) : null}

      <SaveToClosetModal
        visible={addModalVisible}
        onClose={onAddModalClose}
        onSaved={onNewItemSaved}
      />

      <CategoryFilterModal
        visible={filterModalVisible}
        categories={categories}
        selected={selectedCategory}
        onSelect={onCategorySelect}
        onClose={onFilterModalClose}
      />
    </SafeAreaView>
  );
}

// ── Options action row ───────────────────────────────────────────────────────
// One hairline-divided row (DESIGN.md → Lists): no card, no border box --
// the row is the affordance, separated from its neighbours by a hairline
// `border` rule. Opacity-only press feedback: a full-width row scaling
// would read as the whole panel moving.

function ClosetOptionRow({
  icon,
  title,
  description,
  onPress,
  showChevron = true,
  showDivider = true,
}: {
  icon: React.ComponentProps<typeof AppIcon>['name'];
  title: string;
  description: string;
  onPress: () => void;
  showChevron?: boolean;
  /** A hairline under every row except the last visible one. */
  showDivider?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={{
        alignItems: 'center',
        borderBottomColor: theme.colors.border,
        borderBottomWidth: showDivider ? 1 : 0,
        flexDirection: 'row',
        gap: spacing.sm,
        paddingVertical: spacing.md,
      }}>
      <AppIcon color={theme.colors.accent} name={icon} size={18} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="label">{title}</AppText>
        <AppText variant="metadata" tone="muted">{description}</AppText>
      </View>
      {showChevron ? <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} /> : null}
    </PressableScale>
  );
}

// ── Search separator ─────────────────────────────────────────────────────────

const ClosetSearchSeparator = () => <View style={{ height: spacing.sm }} />;

// ── Search result row ────────────────────────────────────────────────────────
// Compact, single-column row used in the search results list — thumbnail + brand + title only.
// A hairline row, not a card (DESIGN.md → Lists); opacity-only press feedback.

const ClosetSearchResultRow = React.memo(function ClosetSearchResultRow({
  item,
  onPress,
}: {
  item: ClosetItem;
  onPress: (item: ClosetItem) => void;
}) {
  const { theme } = useTheme();
  const imageUri = item.sketchImageUrl ?? item.uploadedImageUrl ?? null;
  const accessibilityLabel = item.brand ? `${item.title}, ${item.brand}` : item.title;
  return (
    <PressableScale
      scaleOnPress={false}
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={{
        alignItems: 'center',
        flexDirection: 'row',
        gap: spacing.md,
        paddingVertical: spacing.sm,
      }}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: theme.colors.card,
          borderRadius: radius.md,
          height: 56,
          justifyContent: 'center',
          overflow: 'hidden',
          width: 56,
        }}>
        {imageUri ? (
          <Image contentFit="cover" source={{ uri: imageUri }} transition={motion.duration.crossfade} style={{ height: '100%', width: '100%' }} />
        ) : (
          <AppIcon color={theme.colors.subtleText} name="shirt" size={20} />
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="itemTitle" numberOfLines={2}>
          {item.title}
        </AppText>
        {item.brand ? (
          <AppText variant="metadata" tone="muted" numberOfLines={1}>
            {item.brand}
          </AppText>
        ) : null}
      </View>
    </PressableScale>
  );
});
