// BYOK API key storage (architecture assessment §6/§8) -- Keychain-backed
// via expo-secure-store. Not unit-tested, consistent with this codebase's
// established convention for native-module wrappers (lib/images/local-image-store.ts,
// lib/db/client.ts) -- expo-secure-store follows the exact same
// transitive-react-native-import pattern that breaks vitest.
//
// Keychain protects this from casual extraction (another app, an
// unlocked-device backup inspected elsewhere) but NOT from the device's
// own user with a jailbreak or a debugging proxy they run themselves --
// an accepted risk for BYOK specifically, since it's the user's own key on
// their own device (architecture assessment §6's full writeup on this).

import * as SecureStore from 'expo-secure-store';

const OPENAI_KEY_STORAGE_KEY = 'vesture.byok.openai_api_key';
const GEMINI_KEY_STORAGE_KEY = 'vesture.byok.gemini_api_key';

export async function getOpenAiApiKey(): Promise<string | null> {
  return SecureStore.getItemAsync(OPENAI_KEY_STORAGE_KEY);
}

export async function setOpenAiApiKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(OPENAI_KEY_STORAGE_KEY, key.trim());
}

export async function clearOpenAiApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(OPENAI_KEY_STORAGE_KEY);
}

export async function getGeminiApiKey(): Promise<string | null> {
  return SecureStore.getItemAsync(GEMINI_KEY_STORAGE_KEY);
}

export async function setGeminiApiKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(GEMINI_KEY_STORAGE_KEY, key.trim());
}

export async function clearGeminiApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(GEMINI_KEY_STORAGE_KEY);
}
