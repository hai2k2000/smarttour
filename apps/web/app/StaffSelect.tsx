'use client';
import { useEffect, useState } from 'react';
import { authFetch, authHeaders } from './authFetch';

let staffRequest: Promise<string[]> | null = null;

function loadStaffNames() {
  staffRequest ??= authFetch('/api/auth/staff', { headers: authHeaders() })
    .then(async (response) => {
      if (!response.ok) throw new Error('staff list unavailable');
      return ((await response.json()) as { name: string }[]).map((user) => user.name).filter(Boolean);
    })
    .catch(() => {
      staffRequest = null;
      return [];
    });
  return staffRequest;
}

export function useStaffNames() {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void loadStaffNames().then((list) => alive && setNames(list));
    return () => {
      alive = false;
    };
  }, []);
  return names;
}

// Owner fields store the staff name; an old free-text value stays selectable so editing never drops it.
export function StaffSelect({ value, onChange, emptyLabel = 'Chưa chọn' }: { value: string; onChange: (value: string) => void; emptyLabel?: string }) {
  const names = useStaffNames();
  const options = value && !names.includes(value) ? [value, ...names] : names;
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{emptyLabel}</option>
      {options.map((name) => <option key={name} value={name}>{name}</option>)}
    </select>
  );
}
