'use client';

import { FormEvent, useEffect, useState } from 'react';
import styles from './survey.module.css';

type Info = {
  tourName: string;
  startDate: string | null;
  endDate: string | null;
  closed: boolean;
  company: { name: string | null; phone: string | null; logoUrl: string | null } | null;
  questions: string[];
};
type State = 'loading' | 'invalid' | 'open' | 'sent';

const SCORE_TEXT = ['', 'Rất không hài lòng', 'Chưa hài lòng', 'Bình thường', 'Hài lòng', 'Rất hài lòng'];

function apiPath(token: string) {
  return `/api/public/surveys/${encodeURIComponent(token)}`;
}

function vnDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '';
}

function Stars({ value, onChange, label, big }: { value: number; onChange: (value: number) => void; label: string; big?: boolean }) {
  return (
    <span className={`${styles.stars} ${big ? styles.bigStars : ''}`} role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((score) => (
        <button key={score} type="button" role="radio" aria-checked={value === score} aria-label={`${score} sao: ${SCORE_TEXT[score]}`} title={SCORE_TEXT[score]} className={`${styles.star} ${score <= value ? styles.starOn : ''}`} onClick={() => onChange(score)}>★</button>
      ))}
    </span>
  );
}

/** Public survey page sent to customers after a tour (no login). */
export default function SurveyClient({ token }: { token: string }) {
  const [state, setState] = useState<State>('loading');
  const [info, setInfo] = useState<Info | null>(null);
  const [score, setScore] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetch(apiPath(token), { cache: 'no-store' })
      .then(async (response) => {
        if (!alive) return;
        if (!response.ok) return setState('invalid');
        setInfo(await response.json());
        setState('open');
      })
      .catch(() => alive && setState('invalid'));
    return () => { alive = false; };
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!score) {
      setError('Vui lòng chọn số sao cho chuyến đi.');
      return;
    }
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(apiPath(token), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          fullName: value('fullName'),
          phone: value('phone') || undefined,
          score,
          answers: (info?.questions ?? []).map((question) => ({ question, score: answers[question] || undefined })).filter((row) => row.score),
          comment: value('comment') || undefined,
          website: value('website') || undefined,
        }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null) as { message?: unknown } | null;
        const message = Array.isArray(data?.message) ? 'Vui lòng kiểm tra lại họ tên và số sao.' : typeof data?.message === 'string' ? data.message : 'Chưa gửi được, vui lòng thử lại.';
        throw new Error(message);
      }
      setState('sent');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Chưa gửi được, vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  const company = info?.company;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        {company?.logoUrl ? <img className={styles.logo} src={company.logoUrl} alt={company.name ?? 'Logo'} /> : null}
        <div>
          <h1>Đánh giá chuyến đi</h1>
          <p>{company?.name || 'Công ty du lịch'}{company?.phone ? ` · ${company.phone}` : ''}</p>
        </div>
      </header>
      {state === 'loading' ? <p className={styles.muted}>Đang tải...</p> : null}
      {state === 'invalid' ? <p className={styles.error}>Link khảo sát không tồn tại hoặc đã hết hiệu lực.</p> : null}
      {state === 'sent' ? <p className={styles.success}>Cảm ơn Quý khách đã đánh giá. Ý kiến của Quý khách đã được gửi tới chúng tôi.</p> : null}
      {state === 'open' && info ? (
        info.closed ? <p className={styles.error}>Khảo sát cho chuyến đi này đã đóng. Cảm ơn Quý khách.</p> : (
          <form className={styles.form} onSubmit={submit}>
            <section className={styles.block}>
              <h2>{info.tourName}</h2>
              {info.startDate ? <p className={styles.muted}>{vnDate(info.startDate)}{info.endDate ? ` - ${vnDate(info.endDate)}` : ''}</p> : null}
              <div className={styles.row}>
                <strong>Quý khách hài lòng với chuyến đi ở mức nào?</strong>
                <Stars big value={score} onChange={setScore} label="Đánh giá chung" />
              </div>
              {score ? <p className={styles.muted}>{SCORE_TEXT[score]}</p> : null}
            </section>
            <section className={styles.block}>
              <h2>Từng dịch vụ (không bắt buộc)</h2>
              {info.questions.map((question) => (
                <div key={question} className={styles.row}>
                  <span>{question}</span>
                  <Stars value={answers[question] ?? 0} onChange={(value) => setAnswers((current) => ({ ...current, [question]: value }))} label={question} />
                </div>
              ))}
            </section>
            <section className={styles.block}>
              <div className={styles.fields}>
                <label>Họ tên<input name="fullName" required minLength={2} maxLength={120} autoComplete="name" /></label>
                <label>Số điện thoại (không bắt buộc)<input name="phone" maxLength={30} inputMode="tel" autoComplete="tel" /></label>
              </div>
              <label>Góp ý thêm<textarea name="comment" rows={4} maxLength={2000} placeholder="Điều Quý khách thích hoặc muốn chúng tôi cải thiện" /></label>
              <input className={styles.trap} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            </section>
            {error ? <p className={styles.error}>{error}</p> : null}
            <button className={styles.submit} type="submit" disabled={busy}>{busy ? 'Đang gửi...' : 'Gửi đánh giá'}</button>
          </form>
        )
      ) : null}
    </main>
  );
}
