'use client';

import { FormEvent, useEffect, useState } from 'react';
import styles from './guide-registration.module.css';

type Company = { name: string | null; phone: string | null; email: string | null; logoUrl: string | null };
type State = 'loading' | 'invalid' | 'open' | 'sent';

const languageOptions = ['Tiếng Anh', 'Tiếng Trung', 'Tiếng Hàn', 'Tiếng Nhật', 'Tiếng Pháp', 'Tiếng Đức', 'Tiếng Nga', 'Tiếng Thái'];
const guideTypes = ['Nội địa', 'Inbound', 'Outbound', 'Suốt tuyến', 'Địa phương'];
const cardTypes = ['Quốc tế', 'Nội địa', 'Tại điểm'];

function apiPath(token: string) {
  return `/api/public/guide-registration/${encodeURIComponent(token)}`;
}

export default function GuideRegistrationClient({ token }: { token: string }) {
  const [state, setState] = useState<State>('loading');
  const [company, setCompany] = useState<Company | null>(null);
  const [languages, setLanguages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetch(apiPath(token), { cache: 'no-store' })
      .then(async (response) => {
        if (!alive) return;
        if (!response.ok) return setState('invalid');
        const data = await response.json();
        setCompany(data?.company ?? null);
        setState('open');
      })
      .catch(() => alive && setState('invalid'));
    return () => { alive = false; };
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    const markets = value('markets').split(',').map((item) => item.trim()).filter(Boolean);
    const otherLanguage = value('otherLanguage');
    const payload = {
      fullName: value('fullName'),
      phone: value('phone'),
      email: value('email'),
      birthday: value('birthday'),
      gender: value('gender'),
      address: value('address'),
      guideType: value('guideType'),
      languages: [...languages, ...(otherLanguage ? [otherLanguage] : [])],
      markets,
      cardType: value('cardType'),
      cardNumber: value('cardNumber'),
      cardExpiredDate: value('cardExpiredDate'),
      passportNo: value('passportNo'),
      passportExpiredDate: value('passportExpiredDate'),
      description: value('description'),
      website: value('website'),
    };
    setBusy(true);
    setError('');
    try {
      const response = await fetch(apiPath(token), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const message = Array.isArray(body?.message) ? body.message.join('; ') : body?.message;
        throw new Error(message || 'Không gửi được hồ sơ, vui lòng thử lại.');
      }
      setState('sent');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không gửi được hồ sơ, vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <header className={styles.header}>
      {company?.logoUrl ? <img src={company.logoUrl} alt="" className={styles.logo} /> : null}
      <div>
        <h1>Đăng ký hướng dẫn viên</h1>
        {company?.name ? <p>{company.name}</p> : null}
      </div>
    </header>
  );

  if (state === 'loading') return <main className={styles.page}>{header}<p>Đang tải...</p></main>;
  if (state === 'invalid') return <main className={styles.page}>{header}<p className={styles.notice}>Link đăng ký không còn hiệu lực. Vui lòng liên hệ công ty để nhận link mới.</p></main>;
  if (state === 'sent') {
    return (
      <main className={styles.page}>
        {header}
        <p className={styles.success}>Cảm ơn bạn đã gửi hồ sơ. Bộ phận điều hành sẽ xem và liên hệ lại{company?.phone ? ` (hotline ${company.phone})` : ''}.</p>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      {header}
      <form className={styles.form} onSubmit={submit}>
        <fieldset>
          <legend>Thông tin cá nhân</legend>
          <label>Họ và tên *<input name="fullName" required minLength={2} maxLength={160} autoComplete="name" /></label>
          <label>Số điện thoại *<input name="phone" required pattern="[0-9+().\-\s]{6,32}" inputMode="tel" autoComplete="tel" /></label>
          <label>Email<input name="email" type="email" maxLength={160} autoComplete="email" /></label>
          <label>Ngày sinh<input name="birthday" type="date" /></label>
          <label>Giới tính<select name="gender" defaultValue=""><option value="">Chọn</option><option>Nam</option><option>Nữ</option><option>Khác</option></select></label>
          <label className={styles.wide}>Địa chỉ<input name="address" maxLength={300} autoComplete="street-address" /></label>
        </fieldset>
        <fieldset>
          <legend>Chuyên môn</legend>
          <label>Loại hướng dẫn viên<select name="guideType" defaultValue=""><option value="">Chọn</option>{guideTypes.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Thị trường (cách nhau dấu phẩy)<input name="markets" maxLength={300} placeholder="Hàn Quốc, Trung Quốc..." /></label>
          <div className={styles.wide}>
            <span className={styles.groupLabel}>Ngoại ngữ</span>
            <div className={styles.checks}>
              {languageOptions.map((item) => (
                <label key={item} className={styles.check}>
                  <input type="checkbox" checked={languages.includes(item)} onChange={(event) => setLanguages((current) => event.target.checked ? [...current, item] : current.filter((value) => value !== item))} /> {item}
                </label>
              ))}
              <input name="otherLanguage" maxLength={40} placeholder="Ngôn ngữ khác" aria-label="Ngôn ngữ khác" />
            </div>
          </div>
        </fieldset>
        <fieldset>
          <legend>Thẻ hướng dẫn viên và hộ chiếu</legend>
          <label>Loại thẻ<select name="cardType" defaultValue=""><option value="">Chưa có thẻ</option>{cardTypes.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Số thẻ<input name="cardNumber" maxLength={80} /></label>
          <label>Thẻ hết hạn<input name="cardExpiredDate" type="date" /></label>
          <label>Số hộ chiếu<input name="passportNo" maxLength={80} /></label>
          <label>Hộ chiếu hết hạn<input name="passportExpiredDate" type="date" /></label>
        </fieldset>
        <label className={styles.full}>Giới thiệu kinh nghiệm<textarea name="description" rows={4} maxLength={1000} /></label>
        <input name="website" tabIndex={-1} autoComplete="off" className={styles.trap} aria-hidden="true" />
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <button type="submit" disabled={busy}>{busy ? 'Đang gửi...' : 'Gửi hồ sơ'}</button>
      </form>
    </main>
  );
}
