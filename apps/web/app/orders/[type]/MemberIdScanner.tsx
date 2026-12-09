'use client';
import { Camera, ScanLine, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { parseScannedText, type ScannedMember } from './member-id-scan';

type Detector = { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> };
type DetectorConstructor = new (options: { formats: string[] }) => Detector;

/**
 * TourKit "quét CCCD / hộ chiếu": paste or scan CCCD QR codes (USB/phone scanner types the text) or passport MRZ lines,
 * check the parsed guests, then add them to the member list. The camera reads QR codes where the browser supports it.
 */
export default function MemberIdScanner({ onAdd, single = false }: { onAdd: (members: ScannedMember[]) => void; single?: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const parsed = useMemo(() => parseScannedText(text), [text]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOn(false);
  };

  useEffect(() => stopCamera, []);

  async function startCamera() {
    const BarcodeDetector = (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
    if (!BarcodeDetector || !navigator.mediaDevices?.getUserMedia) {
      setMessage('Trình duyệt này không đọc được QR bằng camera. Dùng Chrome trên điện thoại, hoặc máy quét QR cắm USB rồi quét vào ô bên dưới.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOn(true);
      setMessage('Đưa mã QR trên CCCD vào khung hình…');
      const detector = new BarcodeDetector({ formats: ['qr_code'] });
      requestAnimationFrame(async function scan() {
        const video = videoRef.current;
        if (!streamRef.current || !video) return;
        if (video.srcObject !== stream) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        const codes = await detector.detect(video).catch(() => []);
        const value = codes.find((code) => code.rawValue.includes('|'))?.rawValue;
        if (value) {
          setText((current) => (current.includes(value) ? current : [current.trim(), value].filter(Boolean).join('\n')));
          setMessage('Đã đọc 1 CCCD. Quét tiếp hoặc bấm Thêm khách.');
          await new Promise((resolve) => setTimeout(resolve, 1200));
        }
        if (streamRef.current) setTimeout(() => requestAnimationFrame(scan), 250);
      });
    } catch {
      setMessage('Không mở được camera (chưa cho phép hoặc không có camera).');
      stopCamera();
    }
  }

  function add() {
    if (!parsed.members.length) return;
    onAdd(parsed.members);
    setMessage(single ? 'Đã điền giấy tờ vào biểu mẫu. Nhớ bấm Lưu.' : `Đã thêm ${parsed.members.length} khách vào danh sách. Nhớ bấm Lưu đơn.`);
    setText('');
    stopCamera();
  }

  if (!open) {
    return (
      <div className="memberScanBar">
        <button type="button" className="secondaryButton" onClick={() => setOpen(true)}><ScanLine size={16} /> Quét CCCD / hộ chiếu</button>
        {message ? <span className="formMessage">{message}</span> : null}
      </div>
    );
  }

  return (
    <section className="memberScanPanel" aria-label="Quét CCCD hoặc hộ chiếu">
      <header>
        <strong>Quét CCCD / hộ chiếu</strong>
        <button type="button" className="iconButton" aria-label="Đóng" onClick={() => { stopCamera(); setOpen(false); }}><X size={16} /></button>
      </header>
      <p>Quét mã QR trên CCCD gắn chip (máy quét USB hoặc camera), hoặc dán 2 dòng MRZ ở trang ảnh hộ chiếu. Mỗi CCCD một dòng; có thể quét nhiều người liền nhau.</p>
      <div className="memberScanInput">
        <textarea
          autoFocus
          rows={4}
          value={text}
          placeholder={'001099012345||NGUYỄN VĂN A|01011990|Nam|…|15082021\nP<VNMNGUYEN<<VAN<A<<<<<<<<<<<<<<<<<<<<<<<<<<<\nC1234567<5VNM9001017M3001014<<<<<<<<<<<<<<06'}
          onChange={(event) => setText(event.target.value)}
        />
        {cameraOn ? <video ref={videoRef} muted playsInline className="memberScanVideo" /> : null}
      </div>
      {parsed.members.length ? (
        <table className="memberScanTable">
          <thead><tr><th>Họ tên</th><th>Số giấy tờ</th><th>Ngày sinh</th><th>Giới tính</th><th>Quốc tịch</th></tr></thead>
          <tbody>
            {parsed.members.map((member, index) => (
              <tr key={`${member.identityNumber}-${index}`}>
                <td>{member.fullName}</td>
                <td>{member.identityNumber}<span>{member.source === 'CCCD_QR' ? 'CCCD' : member.source === 'MRZ_PASSPORT' ? 'Hộ chiếu' : 'Thẻ (MRZ)'}</span></td>
                <td>{member.birthday ? member.birthday.split('-').reverse().join('/') : '-'}</td>
                <td>{member.gender || '-'}</td>
                <td>{member.nationality || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {parsed.unread.length ? <p className="formMessage">Chưa đọc được {parsed.unread.length} dòng (sai định dạng hoặc sai số kiểm tra MRZ).</p> : null}
      <div className="hotelFormActions orderActions">
        {cameraOn ? <button type="button" className="secondaryButton" onClick={stopCamera}>Tắt camera</button> : <button type="button" className="secondaryButton" onClick={() => void startCamera()}><Camera size={16} /> Dùng camera</button>}
        <button type="button" disabled={!parsed.members.length} onClick={add}>{single ? 'Điền vào biểu mẫu' : `Thêm ${parsed.members.length || ''} khách`}</button>
      </div>
      {message ? <p className="formMessage">{message}</p> : null}
    </section>
  );
}
