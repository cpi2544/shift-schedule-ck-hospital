import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { MonthRoster } from '../types';
import { PayRatesConfig } from './payCalculator';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';
const LOCAL_FALLBACK_PASSWORD =
  (import.meta.env.VITE_APP_PASSWORD as string | undefined)?.trim() || 'ck2569';

const SESSION_KEY = 'obgyn_ward_passcode_session';
const REMEMBER_KEY = 'obgyn_ward_passcode_remember';

let _client: SupabaseClient | null = null;

export function isCloudConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function getSupabaseClient(): SupabaseClient | null {
  if (!isCloudConfigured()) return null;
  if (!_client) {
    _client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return _client;
}

export function getStoredPasscode(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(REMEMBER_KEY) || null;
  } catch {
    return null;
  }
}

export function saveStoredPasscode(passcode: string, remember: boolean): void {
  try {
    sessionStorage.setItem(SESSION_KEY, passcode);
    if (remember) {
      localStorage.setItem(REMEMBER_KEY, passcode);
    } else {
      localStorage.removeItem(REMEMBER_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredPasscode(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(REMEMBER_KEY);
  } catch {
    // ignore
  }
}

export function cloudMonthKey(yearBE: number, month: number): string {
  return `month_${yearBE}_${String(month).padStart(2, '0')}`;
}

const PAY_RATES_CLOUD_KEY = 'pay_rates';

export async function verifyPasscode(
  passcode: string
): Promise<{ ok: boolean; mode: 'cloud' | 'local'; error?: string }> {
  const clean = passcode.trim();
  if (!clean) {
    return { ok: false, mode: isCloudConfigured() ? 'cloud' : 'local', error: 'กรุณากรอกรหัสผ่าน' };
  }

  const client = getSupabaseClient();
  if (!client) {
    const ok = clean === LOCAL_FALLBACK_PASSWORD;
    return {
      ok,
      mode: 'local',
      error: ok ? undefined : 'รหัสผ่านไม่ถูกต้อง',
    };
  }

  try {
    const { data, error } = await client.rpc('ward_verify_passcode', {
      p_passcode: clean,
    });
    if (error) {
      return {
        ok: false,
        mode: 'cloud',
        error: `เชื่อมต่อฐานข้อมูลไม่ได้: ${error.message}`,
      };
    }
    if (data === true) {
      return { ok: true, mode: 'cloud' };
    }
    return { ok: false, mode: 'cloud', error: 'รหัสผ่านไม่ถูกต้อง' };
  } catch (err) {
    return {
      ok: false,
      mode: 'cloud',
      error: err instanceof Error ? `เชื่อมต่อไม่สำเร็จ: ${err.message}` : 'เชื่อมต่อไม่สำเร็จ',
    };
  }
}

export async function cloudGetMonth(
  passcode: string,
  yearBE: number,
  month: number
): Promise<{ ok: boolean; found: boolean; data: MonthRoster | null; updatedAt?: string; invalidPasscode?: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, found: false, data: null };
  }

  try {
    const { data, error } = await client.rpc('ward_get_item', {
      p_passcode: passcode,
      p_key: cloudMonthKey(yearBE, month),
    });
    if (error) {
      const invalidPasscode = error.code === '28000' || error.message.includes('INVALID_PASSCODE');
      return { ok: false, found: false, data: null, invalidPasscode, error: error.message };
    }
    const res = data as { found?: boolean; data?: MonthRoster | null; updated_at?: string } | null;
    if (res?.found && res.data) {
      return { ok: true, found: true, data: res.data, updatedAt: res.updated_at };
    }
    return { ok: true, found: false, data: null };
  } catch (err) {
    return {
      ok: false,
      found: false,
      data: null,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function cloudSaveMonth(
  passcode: string,
  roster: MonthRoster
): Promise<{ ok: boolean; updatedAt?: string; invalidPasscode?: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };

  try {
    const { data, error } = await client.rpc('ward_upsert_item', {
      p_passcode: passcode,
      p_key: cloudMonthKey(roster.yearBE, roster.month),
      p_data: roster,
    });
    if (error) {
      const invalidPasscode = error.code === '28000' || error.message.includes('INVALID_PASSCODE');
      return { ok: false, invalidPasscode, error: error.message };
    }
    const res = data as { ok?: boolean; updated_at?: string } | null;
    return { ok: Boolean(res?.ok), updatedAt: res?.updated_at };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function cloudGetPayRates(
  passcode: string
): Promise<{ ok: boolean; found: boolean; data: PayRatesConfig | null }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, found: false, data: null };

  try {
    const { data, error } = await client.rpc('ward_get_item', {
      p_passcode: passcode,
      p_key: PAY_RATES_CLOUD_KEY,
    });
    if (error) return { ok: false, found: false, data: null };
    const res = data as { found?: boolean; data?: PayRatesConfig | null } | null;
    if (res?.found && res.data) {
      return { ok: true, found: true, data: res.data };
    }
    return { ok: true, found: false, data: null };
  } catch {
    return { ok: false, found: false, data: null };
  }
}

export async function cloudSavePayRates(
  passcode: string,
  rates: PayRatesConfig
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };

  try {
    const { error } = await client.rpc('ward_upsert_item', {
      p_passcode: passcode,
      p_key: PAY_RATES_CLOUD_KEY,
      p_data: rates,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function cloudChangePasscode(
  oldPasscode: string,
  newPasscode: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanNew = newPasscode.trim();
  if (cleanNew.length < 4) {
    return { ok: false, error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร' };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'เปลี่ยนรหัสผ่านได้เมื่อเชื่อมต่อ Supabase Cloud แล้วเท่านั้น' };
  }

  try {
    const { data, error } = await client.rpc('ward_change_passcode', {
      p_old_passcode: oldPasscode,
      p_new_passcode: cleanNew,
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    if (data === true) {
      const remembered = Boolean(localStorage.getItem(REMEMBER_KEY));
      saveStoredPasscode(cleanNew, remembered);
      return { ok: true };
    }
    return { ok: false, error: 'รหัสผ่านเดิมไม่ถูกต้อง' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'เปลี่ยนรหัสผ่านไม่สำเร็จ' };
  }
}
