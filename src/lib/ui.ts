/** Interface-only state: open panels and the editor's actions for shortcuts. */
import { create } from 'zustand';

export type SettingsTab = 'business' | 'clients' | 'services' | 'data';

interface EditorActions {
  print: () => void;
  download: () => void;
}

interface UiState {
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  shortcutsOpen: boolean;
  /** The "Start fresh" confirmation, opened from the first-run banner or Settings → Backup. */
  startFreshOpen: boolean;
  /** Set when "/" is pressed; the invoice list focuses its search. */
  focusSearch: number;
  editor: EditorActions | null;
}

export const useUi = create<UiState>(() => ({
  settingsOpen: false,
  settingsTab: 'business',
  shortcutsOpen: false,
  startFreshOpen: false,
  focusSearch: 0,
  editor: null
}));

export function openSettings(tab: SettingsTab = 'business') {
  useUi.setState({ settingsOpen: true, settingsTab: tab });
}
