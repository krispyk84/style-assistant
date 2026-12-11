/**
 * Icon specimen data — CP03B visual-review aid (Dec 8, 2026).
 *
 * Pure data (no React Native imports) so the coverage test
 * (`app/__tests__/icon-specimen-data.test.ts`) can import it without the
 * screen's component tree. `IconSpecimenScreen.tsx` renders this data.
 */

import type { AppIconName } from '@/components/ui/app-icon';

// Hugeicons Free source name per AppIcon name (display only — the migration
// map, `docs/iconography-migration-map.md`, is the source of truth).
export const ICON_SPECIMEN_SOURCES: Record<AppIconName, string> = {
  home: 'home-01',
  calendar: 'calendar-01',
  person: 'user',
  closet: 'wardrobe-01',
  settings: 'settings-01',
  'chevron-left': 'chevron-left',
  'chevron-right': 'chevron-right',
  'chevron-up': 'chevron-up',
  'chevron-down': 'chevron-down',
  'arrow-left': 'arrow-left-01',
  'arrow-right': 'arrow-right-01',
  close: 'cancel-01',
  add: 'plus-sign',
  'add-circle': 'plus-sign-circle',
  trash: 'delete-01',
  bookmark: 'bookmark-01',
  'bookmark-filled': 'bookmark-01 (filled)',
  pencil: 'pencil-edit-01',
  camera: 'camera-01',
  'camera-flip': 'switch-camera',
  upload: 'upload-01',
  image: 'image-01',
  archive: 'archive-01',
  refresh: 'refresh',
  expand: 'full-screen',
  swap: 'exchange-01',
  link: 'link-01',
  heart: 'heart',
  'thumbs-up': 'thumbs-up',
  'thumbs-down': 'thumbs-down',
  star: 'star',
  check: 'tick-01',
  'check-circle': 'checkmark-circle-01',
  circle: 'circle',
  apple: 'Streamline — brand mark',
  google: 'Streamline — brand mark',
  'magic-wand': 'magic-wand-01',
  sparkles: 'sparkles',
  eye: 'view',
  'eye-off': 'view-off',
  layers: 'layers-01',
  clock: 'clock-01',
  warning: 'alert-02',
  tag: 'tag-01',
  chat: 'message-01',
  search: 'search-01',
  sun: 'sun-01',
  'partly-cloudy': 'sun-cloud-01',
  cloud: 'cloud',
  'cloud-rain': 'cloud-rain',
  snow: 'snowflake',
  thunderstorm: 'cloud-lightning',
  shirt: 'shirt-01',
  info: 'information-circle',
  'more-horizontal': 'more-horizontal',
  suitcase: 'luggage-01',
  'log-out': 'logout-01',
  'clothes-pattern': 't-shirt',
  mic: 'mic-01',
};

export const ICON_SPECIMEN_SECTIONS: { title: string; names: AppIconName[] }[] = [
  {
    title: 'Navigation',
    names: ['home', 'calendar', 'person', 'closet', 'settings', 'chevron-left', 'chevron-right', 'chevron-up', 'chevron-down', 'arrow-left', 'arrow-right'],
  },
  {
    title: 'Actions',
    names: ['close', 'add', 'add-circle', 'trash', 'bookmark', 'bookmark-filled', 'pencil', 'camera', 'camera-flip', 'upload', 'image', 'archive', 'refresh', 'expand', 'swap', 'link'],
  },
  { title: 'Feedback', names: ['heart', 'thumbs-up', 'thumbs-down', 'star'] },
  { title: 'State', names: ['check', 'check-circle', 'circle'] },
  { title: 'Auth — brand-mark exceptions', names: ['apple', 'google'] },
  { title: 'AI', names: ['magic-wand', 'sparkles'] },
  {
    title: 'Utility',
    names: ['eye', 'eye-off', 'layers', 'clock', 'warning', 'tag', 'chat', 'search'],
  },
  {
    title: 'Weather',
    names: ['sun', 'partly-cloudy', 'cloud', 'cloud-rain', 'snow', 'thunderstorm'],
  },
  { title: 'Closet', names: ['shirt'] },
  { title: 'Informational', names: ['info', 'more-horizontal', 'suitcase', 'log-out'] },
  { title: 'Tab', names: ['clothes-pattern'] },
  { title: 'Voice', names: ['mic'] },
];

// The three tuned non-default stroke weights in the app, rendered exactly
// as their call sites render them (CP03B rescaled each from its 14-grid
// value by 24/14 so the on-screen thickness is unchanged).
export const ICON_SPECIMEN_TUNED_WEIGHTS: { label: string; names: AppIconName[]; strokeWidth: number }[] = [
  { label: 'Tab bar — focused, 2.7', names: ['home', 'calendar', 'clothes-pattern', 'closet'], strokeWidth: 2.7 },
  { label: 'Tab bar — unfocused, 1.9', names: ['home', 'calendar', 'clothes-pattern', 'closet'], strokeWidth: 1.9 },
  { label: 'Create button, 3.1', names: ['add'], strokeWidth: 3.1 },
  { label: 'Viewer chrome, 2.2', names: ['close', 'bookmark', 'more-horizontal'], strokeWidth: 2.2 },
];

/** Sizes each specimen row renders at — the sizes most call sites use. */
export const ICON_SPECIMEN_SIZES = [14, 20, 28];
