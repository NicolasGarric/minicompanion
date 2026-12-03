import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { useSession } from '../../core/auth/session';
import { supabase } from '../../core/auth/supabase';
import { cleanTemplate, TEMPLATE_MAX, type CardTemplate } from './template';

/**
 * Card templates (migration 39): on the account when signed in (10 at most, checked by the database),
 * on this device otherwise. Which template each unit uses stays on the device (like the gallery order).
 */
export interface StoredTemplate { id: string; template: CardTemplate; updated_at: string; local?: boolean }

const LOCAL = 'cf.templates';
const USE = 'cf.templates.use';
const read = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or blocked */
  }
};
const readLocal = (): StoredTemplate[] => read<StoredTemplate[]>(LOCAL, []).filter((x) => x && typeof x.id === 'string').map((x) => ({ ...x, template: cleanTemplate(x.template), local: true }));

/** The account table is missing (migration 39 not applied yet): templates then stay on the device. */
const missing = (e: unknown) => {
  const x = e as { code?: string; message?: string };
  return ['PGRST205', 'PGRST202', '42P01'].includes(x?.code ?? '') || /schema cache|does not exist/i.test(x?.message ?? '');
};
export const useTemplatesOnDevice = create<{ fallback: boolean }>(() => ({ fallback: false }));

export async function listTemplates(signedIn: boolean): Promise<StoredTemplate[]> {
  if (!signedIn || !supabase) return readLocal();
  const r = await supabase.from('card_templates').select('id, name, data, updated_at').order('updated_at', { ascending: false });
  if (r.error && missing(r.error)) {
    useTemplatesOnDevice.setState({ fallback: true });
    return readLocal();
  }
  if (r.error) throw r.error;
  return (r.data as { id: string; data: unknown; updated_at: string }[]).map((x) => ({ id: x.id, template: cleanTemplate(x.data), updated_at: x.updated_at }));
}

export async function createTemplate(t: CardTemplate, signedIn: boolean): Promise<string> {
  const clean = cleanTemplate(t);
  if (!signedIn || !supabase || useTemplatesOnDevice.getState().fallback) {
    const all = readLocal();
    if (all.length >= TEMPLATE_MAX.templates) throw new Error('too_many_templates');
    const id = `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    write(LOCAL, [{ id, template: clean, updated_at: new Date().toISOString() }, ...all]);
    return id;
  }
  const r = await supabase.from('card_templates').insert({ name: clean.name, data: clean }).select('id').single();
  if (r.error && missing(r.error)) {
    useTemplatesOnDevice.setState({ fallback: true });
    return createTemplate(t, false);
  }
  if (r.error) throw r.error;
  return (r.data as { id: string }).id;
}

export async function saveTemplate(id: string, t: CardTemplate): Promise<void> {
  const clean = cleanTemplate(t);
  if (id.startsWith('local-') || !supabase) {
    write(LOCAL, readLocal().map((x) => (x.id === id ? { ...x, template: clean, updated_at: new Date().toISOString() } : x)));
    return;
  }
  const r = await supabase.from('card_templates').update({ name: clean.name, data: clean, updated_at: new Date().toISOString() }).eq('id', id);
  if (r.error) throw r.error;
}

export async function deleteTemplate(id: string): Promise<void> {
  if (id.startsWith('local-') || !supabase) {
    write(LOCAL, readLocal().filter((x) => x.id !== id));
    return;
  }
  const r = await supabase.from('card_templates').delete().eq('id', id);
  if (r.error) throw r.error;
}

/** Template used by each unit (unit id → template id), on this device. */
export const useTemplateUse = create<{ use: Record<string, string>; set: (units: string[], template: string | null) => void }>((set, get) => ({
  use: read<Record<string, string>>(USE, {}),
  set: (units, template) => {
    const use = { ...get().use };
    for (const u of units) {
      if (template) use[u] = template;
      else delete use[u];
    }
    write(USE, use);
    set({ use });
  },
}));

/** The player's templates (account or device), loaded once per page. */
export function useMyTemplates(): StoredTemplate[] | null {
  const signedIn = useSession((s) => !!s.session);
  const ready = useSession((s) => s.ready);
  const [list, setList] = useState<StoredTemplate[] | null>(null);
  useEffect(() => {
    if (ready) listTemplates(signedIn).then(setList, () => setList(readLocal()));
  }, [ready, signedIn]);
  return list;
}
