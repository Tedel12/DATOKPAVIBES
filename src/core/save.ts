// Sauvegarde versionnée dans localStorage : record, pourboires cumulés, achats, réglages.
export type Vehicle = 'pied' | 'velo' | 'moto';

export interface SaveData {
  v: 1;
  best: number;
  wallet: number;
  owned: string[];
  vehicle: Vehicle;
  settings: { sound: boolean; music: boolean; quality: 'high' | 'medium' | 'low' | 'auto'; guide: boolean };
  tutorialDone: boolean;
  games: number;
}

const KEY = 'dantokpa-dash-save';

export const DEFAULT_SAVE: SaveData = {
  v: 1,
  best: 0,
  wallet: 0,
  owned: [],
  vehicle: 'pied',
  settings: { sound: true, music: true, quality: 'auto', guide: true },
  tutorialDone: false,
  games: 0,
};

export function loadSave(storage: Pick<Storage, 'getItem'> = localStorage): SaveData {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const d = JSON.parse(raw) as Partial<SaveData>;
    if (d.v !== 1) return structuredClone(DEFAULT_SAVE);
    return { ...structuredClone(DEFAULT_SAVE), ...d, settings: { ...DEFAULT_SAVE.settings, ...d.settings } };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function writeSave(d: SaveData, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* stockage plein ou interdit : on joue sans sauvegarde */
  }
}
