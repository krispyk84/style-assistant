import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { motion } from '@/constants/theme';
import {
  createShuffledDeck,
  createThemedDeck,
  nextEntry,
  nextThemedEntry,
  type SartorialWitEntry,
  type SartorialWitTheme,
} from '@/lib/sartorial-wit';

import { useReduceMotionEnabled } from './use-reduce-motion';

/**
 * The ONLY timer owner for Sartorial Wit (DESIGN.md's "Sartorial Wit"
 * subsection). One `setInterval` at 7000 ms, cleared on unmount; no
 * `setTimeout`, no minimum-display duration anywhere. The interval is
 * owned by the full-screen generation loader's lifetime: when P1's stage
 * flips to "first recommendation ready" the loader unmounts, this hook
 * unmounts with it, and the interval is cleared mid-quotation if need
 * be — nothing ever delays a useful result for the wit.
 *
 * Rotation is a shuffled deck, not a random pick: no entry repeats until
 * the deck is exhausted, and the reshuffle excludes the last-shown id,
 * so there is no repeat across the reshuffle boundary either.
 *
 * Cross-session exclusion: `{ lastShownId, recentIds }` (last ~10) is
 * persisted under one AsyncStorage JSON key, mirroring the
 * single-JSON-key pattern in lib/app-settings-storage.ts. The load is
 * LAZY and NEVER blocks first paint — the first observation renders
 * immediately from the in-memory deck; the stored set only seeds the
 * NEXT shuffle. Storage failure degrades to in-memory only, without
 * throwing.
 *
 * Reduced Motion (via the shared useReduceMotionEnabled hook): the text
 * swaps instantly — opacity is set to 1, no animation runs. Otherwise
 * the swap crossfades: the old entry fades out over
 * `motion.duration.crossfade` (220 ms), the entry swaps at opacity 0,
 * and the new entry fades back in over the same duration. No vertical
 * movement. The rotation cadence itself is unchanged under Reduce
 * Motion — a content change without animation is fine.
 *
 * `preferredTheme` is an optional hint only: the next entry is drawn
 * from that theme's sub-deck while it lasts, then falls back to the
 * full deck. The hook may ship without it.
 */

export const SARTORIAL_WIT_STORAGE_KEY = 'style-assistant/sartorial-wit';

/** Rotation cadence — inside the brief's 6–8 s range. */
export const SARTORIAL_WIT_ROTATION_INTERVAL_MS = 7000;

/** How many recently shown ids the cross-session exclusion set keeps. */
export const SARTORIAL_WIT_RECENT_IDS_LIMIT = 10;

type PersistedWitState = {
  lastShownId: string | null;
  recentIds: string[];
};

function parsePersistedWitState(raw: string | null): PersistedWitState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedWitState>;
    const recentIds = Array.isArray(parsed.recentIds)
      ? parsed.recentIds.filter((id): id is string => typeof id === 'string')
      : [];
    const lastShownId = typeof parsed.lastShownId === 'string' ? parsed.lastShownId : null;
    return { lastShownId, recentIds: recentIds.slice(-SARTORIAL_WIT_RECENT_IDS_LIMIT) };
  } catch {
    return null;
  }
}

async function persistWitState(state: PersistedWitState): Promise<void> {
  try {
    await AsyncStorage.setItem(SARTORIAL_WIT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage failure degrades to in-memory only — never throws.
  }
}

/** Deal the opening entry and its decks without touching storage. */
function dealOpeningEntry(preferredTheme?: SartorialWitTheme): {
  entry: SartorialWitEntry;
  deck: string[];
  themedDeck: string[] | null;
} {
  const deck = createShuffledDeck();
  const themedDeck = preferredTheme ? createThemedDeck(preferredTheme) : null;
  if (themedDeck && themedDeck.length > 0) {
    const dealt = nextThemedEntry(themedDeck);
    if (dealt) return { entry: dealt.entry, deck, themedDeck: dealt.deck };
  }
  const dealt = nextEntry(deck);
  return { entry: dealt.entry, deck: dealt.deck, themedDeck };
}

export function useSartorialWit(preferredTheme?: SartorialWitTheme): {
  entry: SartorialWitEntry;
  opacity: Animated.Value;
} {
  const reduceMotion = useReduceMotionEnabled();

  // The crossfade value, owned by this hook and handed to the presenter.
  const opacityRef = useRef<Animated.Value | null>(null);
  if (opacityRef.current === null) opacityRef.current = new Animated.Value(1);
  const opacity = opacityRef.current;

  const openingRef = useRef<ReturnType<typeof dealOpeningEntry> | null>(null);
  if (openingRef.current === null) openingRef.current = dealOpeningEntry(preferredTheme);
  const opening = openingRef.current;

  const [entry, setEntry] = useState<SartorialWitEntry>(opening.entry);
  // Decks live in refs — dealing advances rotation without re-rendering;
  // only the entry itself is state.
  const deckRef = useRef<string[]>(opening.deck);
  const themedDeckRef = useRef<string[] | null>(opening.themedDeck);
  const lastShownIdRef = useRef<string | null>(opening.entry.id);
  const recentIdsRef = useRef<string[]>([opening.entry.id]);

  const advance = useCallback(() => {
    // Themed sub-deck first while it lasts, then the full deck.
    let dealt: { entry: SartorialWitEntry; deck: string[] } | null = null;
    const themedDeck = themedDeckRef.current;
    if (preferredTheme && themedDeck) {
      const themed = nextThemedEntry(themedDeck);
      if (themed) {
        themedDeckRef.current = themed.deck;
        dealt = themed;
      }
    }
    if (!dealt) {
      const next = nextEntry(deckRef.current, lastShownIdRef.current);
      deckRef.current = next.deck;
      dealt = next;
    }
    const nextEntryValue = dealt.entry;
    lastShownIdRef.current = nextEntryValue.id;
    recentIdsRef.current = [...recentIdsRef.current, nextEntryValue.id].slice(
      -SARTORIAL_WIT_RECENT_IDS_LIMIT,
    );
    void persistWitState({ lastShownId: nextEntryValue.id, recentIds: recentIdsRef.current });

    if (reduceMotion) {
      // Reduced Motion: swap instantly, opacity pinned at 1, no animation.
      opacity.setValue(1);
      setEntry(nextEntryValue);
      return;
    }
    // Crossfade: old entry out, swap at opacity 0, new entry in.
    Animated.timing(opacity, {
      toValue: 0,
      duration: motion.duration.crossfade,
      useNativeDriver: true,
    }).start(() => {
      setEntry(nextEntryValue);
      Animated.timing(opacity, {
        toValue: 1,
        duration: motion.duration.crossfade,
        useNativeDriver: true,
      }).start();
    });
  }, [opacity, preferredTheme, reduceMotion]);

  // One interval; cleared on unmount. No setTimeout anywhere.
  useEffect(() => {
    const timer = setInterval(advance, SARTORIAL_WIT_ROTATION_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [advance]);

  // Lazy cross-session exclusion load — never blocks first paint. The
  // stored set only seeds the NEXT shuffle: the remaining decks are
  // rebuilt excluding recently shown ids (and the entry already on
  // screen), so the next rotation never repeats what the last session
  // just showed. A corrupt value or a storage failure is ignored.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const stored = parsePersistedWitState(await AsyncStorage.getItem(SARTORIAL_WIT_STORAGE_KEY));
        if (!stored || cancelled) return;
        const exclude = [...new Set([...stored.recentIds, lastShownIdRef.current].filter(Boolean))] as string[];
        deckRef.current = createShuffledDeck(exclude);
        if (preferredTheme) themedDeckRef.current = createThemedDeck(preferredTheme, exclude);
        recentIdsRef.current = stored.recentIds;
        if (stored.lastShownId) lastShownIdRef.current = stored.lastShownId;
      } catch {
        // In-memory only.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [preferredTheme]);

  return { entry, opacity };
}
