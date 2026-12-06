'use client';

import { FormEvent, useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';

const fieldGroups = [
  {
    title: 'Thông tin pháp lý',
    fields: [
      { key: 'name', label: 'Tên hiển thị', span: true },
      { key: 'legalName', label: 'Tên công ty (theo giấy phép)', span: true },
      { key: 'licenseNumber', label: 'Số giấy phép' },
      { key: 'taxCode', label: 'Mã số thuế' },
      { key: 'representative', label: 'Người đại diện' },
      { key: 'representativeTitle', label: 'Chức vụ' },
    ],
  },
  {
    title: 'Liên hệ',
    fields: [
      { key: 'address', label: 'Địa chỉ', span: true },
      { key: 'phone', label: 'Số điện thoại', type: 'tel' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'website', label: 'Website', type: 'url' },
      { key: 'logoUrl', label: 'Đường dẫn logo', type: 'url' },
    ],
  },
  {
    title: 'Chi nhánh và ngân hàng',
    fields: [
      { key: 'branchAddress', label: 'Địa chỉ chi nhánh', span: true },
      { key: 'branchPhone', label: 'Điện thoại chi nhánh', type: 'tel' },
      { key: 'bankAccount', label: 'Số tài khoản' },
    ],
  },
] as const;

type FieldKey = (typeof fieldGroups)[number]['fields'][number]['key'];
type Company = Record<FieldKey, string>;

const emptyCompany = Object.fromEntries(fieldGroups.flatMap((group) => group.fields.map((field) => [field.key, '']))) as Company;

export default function CompanySettingsClient() {
  const [company, setCompany] = useState<Company>(emptyCompany);
  const [updatedAt, setUpdatedAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    authFetch('/api/settings/company', { cache: 'no-store', headers: authHeaders() })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiMessage(data));
        applyCompany(data);
      })
      .catch((error: Error) => setMessage(`Không tải được cấu hình công ty: ${error.message}`))
      .finally(() => setLoading(false));
  }, []);

  function applyCompany(data: Record<string, unknown>) {
    setCompany(Object.fromEntries(Object.keys(emptyCompany).map((key) => [key, typeof data[key] === 'string' ? data[key] : ''])) as Company);
    setUpdatedAt(typeof data.updatedAt === 'string' ? data.updatedAt : '');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('Đang lưu...');
    try {
      const response = await authFetch('/api/settings/company', { method: 'PUT', headers: authJsonHeaders(), body: JSON.stringify(company) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(data));
      applyCompany(data);
      setMessage('Đã lưu cấu hình công ty.');
    } catch (error) {
      setMessage(`Chưa lưu được: ${error instanceof Error ? error.message : 'lỗi không xác định'}.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="orderPage" onSubmit={save}>
      {fieldGroups.map((group) => (
        <section key={group.title} className="panel">
          <div className="sectionHeader"><h2>{group.title}</h2></div>
          <div className="customerFormGrid">
            {group.fields.map((field) => (
              <label key={field.key} className={'span' in field && field.span ? 'span2' : undefined}>
                {field.label}
                <input
                  type={'type' in field ? field.type : 'text'}
                  value={company[field.key]}
                  disabled={loading}
                  onChange={(event) => setCompany((current) => ({ ...current, [field.key]: event.target.value }))}
                />
              </label>
            ))}
          </div>
        </section>
      ))}
      <div className="hotelFormActions orderActions">
        <button type="submit" disabled={busy || loading}>{busy ? 'Đang lưu...' : 'Lưu cấu hình'}</button>
        {updatedAt ? <span>Cập nhật lần cuối: {new Date(updatedAt).toLocaleString('vi-VN')}</span> : null}
        {message ? <span className="formMessage" role="status">{message}</span> : null}
      </div>
    </form>
  );
}

function apiMessage(data: unknown) {
  const message = data && typeof data === 'object' && 'message' in data ? (data as { message?: unknown }).message : '';
  if (Array.isArray(message)) return message.map(String).join(', ');
  return message ? String(message) : 'lỗi máy chủ';
}
