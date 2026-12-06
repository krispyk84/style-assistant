import React, { useCallback, useRef, useState } from 'react';
import { Image } from 'expo-image';
import {
  ActivityIndicator, Animated, FlatList, LayoutAnimation, Platform, Pressable, SectionList, TextInput, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { CategoryFilterModal } from '@/components/closet/CategoryFilterModal';
import { ClosetGridRow, ClosetGridRowSeparator } from '@/components/closet/ClosetGrid';
import { SaveToClosetModal } from '@/components/closet/save-to-closet-modal';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { ClosetItem } from '@/types/closet';
import {
  type CategoryEntry, type ClosetRow, type ClosetSection,
} from './closet-grid-utils';
import type { ClosetSortMode } from './useClosetNavigation';

// ── Props ─────────────────────────────────────────────────────────────────────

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
  // Animation
  translateX: Animated.Value;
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
  searchOpen,
  searchQuery,
  searchResults,
  onSearchToggle,
  onSearchQueryChange,
  cellWidth,
  onPressItem,
  flatListRef,
  sectionListRef,
  translateX,
  isPairSelectMode,
  onTogglePairSelectMode,
  pairSelectedIds,
  onTogglePairItemSelected,
  onCreatePair,
  isCreatingPair,
  pairError,
}: ClosetScreenViewProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const activeLabel = selectedCategory ?? 'All Items';
  const pairSelectedIdSet = React.useMemo(() => new Set(pairSelectedIds), [pairSelectedIds]);
  // Extra bottom room so the fixed pairing action bar doesn't cover the last grid row.
  const pairBarSpace = isPairSelectMode ? 96 : 0;

  // ── Floating add button — appears once header scrolls out of view ────────────
  const [fabVisible, setFabVisible] = useState(false);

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

  function toggleOptions() {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    const next = !optionsOpen;
    setOptionsOpen(next);
    Animated.timing(chevronAnim, { toValue: next ? 1 : 0, duration: 200, useNativeDriver: true }).start();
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
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  } as const;

  const sortSegments: { value: ClosetSortMode; label: string }[] = [
    { value: 'recent', label: 'Recently Added' },
    { value: 'category', label: 'Type' },
  ];

  const listHeaderContent = (
    <View style={{ gap: spacing.xl, paddingBottom: spacing.xs }}>
      {/* Title + search/add buttons (original position) */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <AppText variant="heroSmall">My Closet</AppText>
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {itemCount > 0 && !isPairSelectMode ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={searchOpen ? 'Close search' : 'Search closet'}
              hitSlop={8}
              onPress={onSearchToggle}
              style={{
                alignItems: 'center',
                backgroundColor: searchOpen ? theme.colors.accent : theme.colors.surface,
                borderColor: searchOpen ? theme.colors.accent : theme.colors.border,
                borderRadius: 999,
                borderWidth: 1,
                height: 40,
                justifyContent: 'center',
                width: 40,
              }}>
              <AppIcon
                color={searchOpen ? '#FFF' : theme.colors.text}
                name={searchOpen ? 'close' : 'search'}
                size={18}
              />
            </Pressable>
          ) : null}
          <Pressable
            hitSlop={8}
            onPress={onAddPress}
            style={{
              alignItems: 'center',
              backgroundColor: theme.colors.accent,
              borderRadius: 999,
              height: 40,
              justifyContent: 'center',
              width: 40,
            }}>
            <AppIcon color="#FFF" name="add" size={22} />
          </Pressable>
        </View>
      </View>

      {/* Search input — appears when search is toggled, autoFocuses to open the keyboard */}
      {searchOpen && !isPairSelectMode ? (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: 999,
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
              fontFamily: theme.fonts.sans,
              fontSize: 15,
              paddingVertical: spacing.xs,
            }}
          />
          {searchQuery.length > 0 ? (
            <Pressable hitSlop={8} onPress={() => onSearchQueryChange('')}>
              <AppIcon color={theme.colors.mutedText} name="close" size={16} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Loading bar */}
      {isLoading ? (
        <View
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: 28,
            borderWidth: 1,
            padding: spacing.xl,
            gap: spacing.md,
            alignItems: 'center',
          }}>
          <View
            style={{
              backgroundColor: theme.colors.border,
              borderRadius: 999,
              height: 10,
              overflow: 'hidden',
              width: '100%',
            }}>
            <Animated.View
              style={{
                backgroundColor: theme.colors.accent,
                borderRadius: 999,
                height: '100%',
                transform: [{ translateX }],
                width: 140,
              }}
            />
          </View>
          <AppText tone="muted">Loading your wardrobe...</AppText>
        </View>
      ) : null}

      {/* Sort segmented control + (when grouping by Type) the type filter pill */}
      {!isLoading && itemCount > 0 ? (
        <View style={{ alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <View
            style={{
              alignSelf: 'flex-start',
              backgroundColor: theme.colors.subtleSurface,
              borderColor: theme.colors.border,
              borderRadius: 999,
              borderWidth: 1,
              flexDirection: 'row',
              padding: 3,
            }}>
            {sortSegments.map((seg) => {
              const selected = sortMode === seg.value;
              return (
                <Pressable
                  key={seg.value}
                  onPress={() => {
                    if (sortMode !== seg.value) onToggleSort();
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={{
                    alignItems: 'center',
                    backgroundColor: selected ? theme.colors.surface : 'transparent',
                    borderRadius: 999,
                    flexDirection: 'row',
                    gap: spacing.xs,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.xs + 2,
                    shadowColor: selected ? '#000' : 'transparent',
                    shadowOffset: { width: 0, height: 1 },
                    shadowOpacity: selected ? 0.08 : 0,
                    shadowRadius: selected ? 2 : 0,
                  }}>
                  <AppIcon
                    color={selected ? theme.colors.text : theme.colors.mutedText}
                    name={seg.value === 'recent' ? 'clock' : 'layers'}
                    size={13}
                  />
                  <AppText
                    variant="eyebrow"
                    style={{
                      color: selected ? theme.colors.text : theme.colors.mutedText,
                      letterSpacing: 1.2,
                    }}>
                    {seg.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          {sortMode === 'category' ? (
            <Pressable onPress={onFilterPress} style={[pillStyle, { alignSelf: 'flex-start' }]}>
              <AppText variant="eyebrow" style={{ letterSpacing: 1.4 }}>{activeLabel}</AppText>
              <AppIcon color={theme.colors.mutedText} name="chevron-down" size={14} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Options accordion */}
      {!isLoading && itemCount > 0 ? (
        <>
          <Pressable
            hitSlop={8}
            onPress={toggleOptions}
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingVertical: spacing.xs,
            }}>
            <AppText variant="eyebrow" style={{ color: theme.colors.mutedText, letterSpacing: 1.8 }}>
              Options
            </AppText>
            <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
              <AppIcon color={theme.colors.mutedText} name="chevron-right" size={14} />
            </Animated.View>
          </Pressable>

          {optionsOpen ? (
            <View style={{ gap: spacing.md }}>
              {eligibleItemCount >= 10 ? (
                <>
                  <Pressable
                    onPress={onHelpMePickPress}
                    style={{
                      alignItems: 'center',
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      borderRadius: 16,
                      borderWidth: 1,
                      flexDirection: 'row',
                      gap: spacing.sm,
                      paddingHorizontal: spacing.lg,
                      paddingVertical: spacing.md,
                    }}>
                    <AppIcon color={theme.colors.accent} name="sparkles" size={18} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText style={{ fontSize: 14, fontFamily: theme.fonts.sansMedium, fontWeight: '600' }}>Help me pick an anchor</AppText>
                      <AppText tone="muted" style={{ fontSize: 12 }}>Let a stylist choose your starting piece</AppText>
                    </View>
                    <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
                  </Pressable>

                  <Pressable
                    onPress={onAnalysePress}
                    style={{
                      alignItems: 'center',
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      borderRadius: 16,
                      borderWidth: 1,
                      flexDirection: 'row',
                      gap: spacing.sm,
                      paddingHorizontal: spacing.lg,
                      paddingVertical: spacing.md,
                    }}>
                    <AppIcon color={theme.colors.accent} name="layers" size={18} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText style={{ fontSize: 14, fontFamily: theme.fonts.sansMedium, fontWeight: '600' }}>Analyse My Closet</AppText>
                      <AppText tone="muted" style={{ fontSize: 12 }}>See how complete and versatile your wardrobe is</AppText>
                    </View>
                    <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
                  </Pressable>

                  <Pressable
                    onPress={onGenerateOutfitsPress}
                    style={{
                      alignItems: 'center',
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      borderRadius: 16,
                      borderWidth: 1,
                      flexDirection: 'row',
                      gap: spacing.sm,
                      paddingHorizontal: spacing.lg,
                      paddingVertical: spacing.md,
                    }}>
                    <AppIcon color={theme.colors.accent} name="magic-wand" size={18} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText style={{ fontSize: 14, fontFamily: theme.fonts.sansMedium, fontWeight: '600' }}>Generate 5 Outfits</AppText>
                      <AppText tone="muted" style={{ fontSize: 12 }}>Built entirely from what you already own</AppText>
                    </View>
                    <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
                  </Pressable>
                </>
              ) : eligibleItemCount > 0 ? (
                <AppText tone="muted" style={{ fontSize: 12 }}>
                  Add {10 - eligibleItemCount} more top{10 - eligibleItemCount === 1 ? '' : 's'}, bottom{10 - eligibleItemCount === 1 ? '' : 's'}, or outerwear to unlock Help Me Pick and Analyse My Closet.
                </AppText>
              ) : null}

              {/* Closet Fit Check — available as soon as the closet has any items,
                  so the user can sanity-check purchases before bulking up the wardrobe. */}
              <Pressable
                onPress={onFitCheckPress}
                style={{
                  alignItems: 'center',
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: 16,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: spacing.sm,
                  paddingHorizontal: spacing.lg,
                  paddingVertical: spacing.md,
                }}>
                <AppIcon color={theme.colors.accent} name="search" size={18} />
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText style={{ fontSize: 14, fontFamily: theme.fonts.sansMedium, fontWeight: '600' }}>Does this work in my closet?</AppText>
                  <AppText tone="muted" style={{ fontSize: 12 }}>Check a piece you&apos;re considering against your wardrobe</AppText>
                </View>
                <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} />
              </Pressable>

              {/* Pair 2 items (e.g. a blazer + trousers) into a new combined closet item */}
              {itemCount >= 2 ? (
                <Pressable
                  onPress={onTogglePairSelectMode}
                  style={{
                    alignItems: 'center',
                    backgroundColor: isPairSelectMode ? theme.colors.subtleSurface : theme.colors.surface,
                    borderColor: isPairSelectMode ? theme.colors.accent : theme.colors.border,
                    borderRadius: 16,
                    borderWidth: 1,
                    flexDirection: 'row',
                    gap: spacing.sm,
                    paddingHorizontal: spacing.lg,
                    paddingVertical: spacing.md,
                  }}>
                  <AppIcon color={theme.colors.accent} name={isPairSelectMode ? 'close' : 'add-circle'} size={18} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText style={{ fontSize: 14, fontFamily: theme.fonts.sansMedium, fontWeight: '600' }}>
                      {isPairSelectMode ? 'Cancel pairing' : 'Pair two items'}
                    </AppText>
                    <AppText tone="muted" style={{ fontSize: 12 }}>
                      {isPairSelectMode ? 'Tap two items below, or cancel' : 'Combine e.g. a blazer + trousers into a suit'}
                    </AppText>
                  </View>
                  {!isPairSelectMode ? <AppIcon color={theme.colors.subtleText} name="chevron-right" size={16} /> : null}
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}

      {/* Empty state */}
      {!isLoading && itemCount === 0 ? (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: 28,
            borderWidth: 1,
            gap: spacing.md,
            padding: spacing.xl,
          }}>
          <AppIcon color={theme.colors.subtleText} name="shirt" size={40} />
          <View style={{ alignItems: 'center', gap: spacing.xs }}>
            <AppText variant="sectionTitle">Your closet is empty</AppText>
            <AppText tone="muted" style={{ textAlign: 'center' }}>
              Save pieces from your outfit reviews or piece checks to start cataloguing your wardrobe.
            </AppText>
          </View>
        </View>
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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['left', 'right']}>
      {searchOpen && !isPairSelectMode ? (
        <FlatList<ClosetItem>
          data={trimmedQuery ? searchResults : []}
          keyExtractor={(item) => item.id}
          renderItem={renderSearchResult}
          ListHeaderComponent={listHeaderContent}
          ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl }}>
              <AppIcon color={theme.colors.subtleText} name="search" size={20} />
              <AppText tone="muted">
                {trimmedQuery
                  ? `No items match "${trimmedQuery}".`
                  : 'Type to search by brand or description.'}
              </AppText>
            </View>
          }
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        />
      ) : useFlatList ? (
        <FlatList<ClosetRow>
          ref={flatListRef}
          data={filteredRows}
          keyExtractor={(row, i) => row[0]?.id ?? String(i)}
          renderItem={renderRow}
          ListHeaderComponent={listHeaderContent}
          ItemSeparatorComponent={ClosetGridRowSeparator}
          ListEmptyComponent={
            !isLoading ? (
              <AppText tone="muted" style={{ textAlign: 'center', paddingVertical: spacing.lg }}>
                No items in this category.
              </AppText>
            ) : null
          }
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl + pairBarSpace }}
          windowSize={5}
          maxToRenderPerBatch={5}
          initialNumToRender={9}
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
          keyExtractor={(row, i) => row[0]?.id ?? String(i)}
          renderItem={renderRow}
          renderSectionHeader={({ section: { title } }) => (
            <View style={{ paddingBottom: spacing.md, paddingTop: spacing.xl }}>
              <AppText variant="eyebrow" style={{ color: theme.colors.mutedText, letterSpacing: 1.8 }}>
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
          initialNumToRender={9}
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
          mirrors the AppScreen floatingBack pattern exactly */}
      {fabVisible ? (
        <Pressable
          hitSlop={8}
          onPress={onAddPress}
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: 999,
            borderWidth: 1,
            elevation: 4,
            flexDirection: 'row',
            gap: spacing.xs,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            position: 'absolute',
            right: spacing.lg,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.1,
            shadowRadius: 8,
            top: spacing.md,
          }}>
          <AppIcon color={theme.colors.text} name="add" size={16} />
          <AppText style={{ fontSize: 14 }}>Add</AppText>
        </Pressable>
      ) : null}

      {/* Pairing action bar — fixed at the bottom while select mode is active */}
      {isPairSelectMode ? (
        <View
          style={{
            backgroundColor: theme.colors.surface,
            borderTopColor: theme.colors.border,
            borderTopWidth: 1,
            bottom: 0,
            left: 0,
            paddingBottom: insets.bottom + spacing.md,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.md,
            position: 'absolute',
            right: 0,
          }}>
          {pairError ? (
            <AppText style={{ color: theme.colors.danger, fontSize: 13, paddingBottom: spacing.sm }}>{pairError}</AppText>
          ) : null}
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md, justifyContent: 'space-between' }}>
            <AppText tone="muted" style={{ fontSize: 13 }}>
              {pairSelectedIds.length}/2 selected
            </AppText>
            <Pressable
              disabled={pairSelectedIds.length !== 2 || isCreatingPair}
              onPress={onCreatePair}
              style={{
                alignItems: 'center',
                backgroundColor: pairSelectedIds.length === 2 ? theme.colors.text : theme.colors.border,
                borderRadius: 999,
                flexDirection: 'row',
                gap: spacing.xs,
                justifyContent: 'center',
                minHeight: 46,
                paddingHorizontal: spacing.lg,
              }}>
              {isCreatingPair ? (
                <ActivityIndicator color={theme.colors.inverseText} size="small" />
              ) : (
                <AppIcon color={pairSelectedIds.length === 2 ? theme.colors.inverseText : theme.colors.subtleText} name="add-circle" size={16} />
              )}
              <AppText style={{ color: pairSelectedIds.length === 2 ? theme.colors.inverseText : theme.colors.subtleText, fontSize: 14 }}>
                {isCreatingPair ? 'Creating...' : 'Create Pair'}
              </AppText>
            </Pressable>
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

// ── Search result row ────────────────────────────────────────────────────────
// Compact, single-column row used in the search results list — thumbnail + brand + title only.

const ClosetSearchResultRow = React.memo(function ClosetSearchResultRow({
  item,
  onPress,
}: {
  item: ClosetItem;
  onPress: (item: ClosetItem) => void;
}) {
  const { theme } = useTheme();
  const imageUri = item.sketchImageUrl ?? item.uploadedImageUrl ?? null;
  return (
    <Pressable
      onPress={() => onPress(item)}
      style={{
        alignItems: 'center',
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: 20,
        borderWidth: 1,
        flexDirection: 'row',
        gap: spacing.md,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
      }}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: theme.colors.card,
          borderRadius: 14,
          height: 56,
          justifyContent: 'center',
          overflow: 'hidden',
          width: 56,
        }}>
        {imageUri ? (
          <Image contentFit="cover" source={{ uri: imageUri }} style={{ height: '100%', width: '100%' }} />
        ) : (
          <AppIcon color={theme.colors.subtleText} name="shirt" size={20} />
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText
          numberOfLines={2}
          style={{ fontFamily: theme.fonts.sansMedium, fontWeight: '600', fontSize: 14 }}>
          {item.title}
        </AppText>
        {item.brand ? (
          <AppText tone="muted" numberOfLines={1} style={{ fontSize: 12 }}>
            {item.brand}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
});
