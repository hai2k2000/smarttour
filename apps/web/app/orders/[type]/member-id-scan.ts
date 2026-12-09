/**
 * Read guest data from Vietnamese CCCD QR codes and passport / ID-card MRZ lines (TourKit: quét CCCD, hộ chiếu).
 * Pure functions: the input is the text a QR scanner, phone camera or MRZ reader returns.
 */

export type ScannedMember = {
  fullName: string;
  identityNumber: string;
  birthday: string; // yyyy-mm-dd
  gender: string; // Nam / Nữ / ''
  issuedDate: string; // yyyy-mm-dd (CCCD only)
  expiryDate: string; // yyyy-mm-dd (MRZ only)
  nationality: string;
  note: string;
  source: 'CCCD_QR' | 'MRZ_PASSPORT' | 'MRZ_ID';
};

const COUNTRY_NAMES: Record<string, string> = {
  VNM: 'Việt Nam', USA: 'Hoa Kỳ', GBR: 'Anh', FRA: 'Pháp', DEU: 'Đức', D: 'Đức', JPN: 'Nhật Bản', KOR: 'Hàn Quốc', CHN: 'Trung Quốc',
  TWN: 'Đài Loan', THA: 'Thái Lan', SGP: 'Singapore', MYS: 'Malaysia', AUS: 'Úc', CAN: 'Canada', RUS: 'Nga', IND: 'Ấn Độ', KHM: 'Campuchia', LAO: 'Lào',
};

/** ddmmyyyy → yyyy-mm-dd, or '' when it is not a real date. */
function dmy(value: string) {
  const match = /^(\d{2})(\d{2})(\d{4})$/.exec(value.trim());
  if (!match) return '';
  return realDate(Number(match[3]), Number(match[2]), Number(match[1]));
}

function realDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** YYMMDD birth date: a year after this year's two digits belongs to the 1900s. */
function mrzBirth(value: string, now = new Date()) {
  if (!/^\d{6}$/.test(value)) return '';
  const yy = Number(value.slice(0, 2));
  const century = yy > now.getUTCFullYear() % 100 ? 1900 : 2000;
  return realDate(century + yy, Number(value.slice(2, 4)), Number(value.slice(4, 6)));
}

/** ICAO 9303 check digit (weights 7,3,1; '<' = 0, A = 10 …). */
export function mrzCheckDigit(value: string) {
  const weights = [7, 3, 1];
  let sum = 0;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    const code = char === '<' ? 0 : /\d/.test(char) ? Number(char) : char.charCodeAt(0) - 55;
    sum += code * weights[index % 3];
  }
  return String(sum % 10);
}

function genderLabel(value: string) {
  const normalized = value.normalize('NFC').trim().toLowerCase();
  if (normalized === 'nam' || normalized === 'male') return 'Nam';
  if (normalized === 'nữ' || normalized === 'nu' || normalized === 'female') return 'Nữ';
  return value;
}

const mrzText = (value: string) => value.replace(/<+/g, ' ').trim();
const sexLabel = (value: string) => (value === 'M' ? 'Nam' : value === 'F' ? 'Nữ' : '');
const country = (code: string) => COUNTRY_NAMES[code.replace(/</g, '')] || code.replace(/</g, '');

/** CCCD QR: "012345678901|123456789|NGUYỄN VĂN A|01011990|Nam|Địa chỉ|15082021" (old ID may be empty). */
export function parseCccdQr(raw: string): ScannedMember | null {
  const parts = raw.trim().split('|');
  if (parts.length < 6 || !/^\d{12}$/.test(parts[0].trim())) return null;
  const [id, oldId, name, birth, gender, address, issued] = parts.map((part) => part.trim());
  if (!name) return null;
  const notes = [oldId ? `CMND cũ: ${oldId}` : '', address ? `Địa chỉ: ${address}` : ''].filter(Boolean);
  return {
    fullName: name,
    identityNumber: id,
    birthday: dmy(birth || ''),
    gender: genderLabel(gender || ''),
    issuedDate: dmy(issued || ''),
    expiryDate: '',
    nationality: 'Việt Nam',
    note: notes.join('; '),
    source: 'CCCD_QR',
  };
}

/** Passport MRZ (TD3: 2 lines × 44). The document number and birth date check digits must match. */
export function parsePassportMrz(line1: string, line2: string, now = new Date()): ScannedMember | null {
  if (line1.length !== 44 || line2.length !== 44 || line1[0] !== 'P') return null;
  const number = line2.slice(0, 9);
  if (mrzCheckDigit(number) !== line2[9]) return null;
  const birth = line2.slice(13, 19);
  if (mrzCheckDigit(birth) !== line2[19]) return null;
  const [surname, given = ''] = line1.slice(5).split('<<');
  return {
    fullName: [mrzText(surname), mrzText(given)].filter(Boolean).join(' '),
    identityNumber: number.replace(/</g, ''),
    birthday: mrzBirth(birth, now),
    gender: sexLabel(line2[20]),
    issuedDate: '',
    expiryDate: mrzExpiryIso(line2.slice(21, 27)),
    nationality: country(line2.slice(10, 13)),
    note: `Hộ chiếu hết hạn: ${mrzExpiry(line2.slice(21, 27))}`,
    source: 'MRZ_PASSPORT',
  };
}

/** MRZ expiry YYMMDD as yyyy-mm-dd (always 20YY: documents expire in the future). */
function mrzExpiryIso(value: string) {
  if (!/^\d{6}$/.test(value)) return '';
  return realDate(2000 + Number(value.slice(0, 2)), Number(value.slice(2, 4)), Number(value.slice(4, 6))) || '';
}

function mrzExpiry(value: string) {
  if (!/^\d{6}$/.test(value)) return '';
  const date = realDate(2000 + Number(value.slice(0, 2)), Number(value.slice(2, 4)), Number(value.slice(4, 6)));
  return date ? date.split('-').reverse().join('/') : '';
}

/** ID-card MRZ (TD1: 3 lines × 30), e.g. the back of a chip CCCD: IDVNM + last 9 digits, full 12 digits in the optional field. */
export function parseIdCardMrz(line1: string, line2: string, line3: string, now = new Date()): ScannedMember | null {
  if (line1.length !== 30 || line2.length !== 30 || line3.length !== 30 || !/^[AIC]/.test(line1)) return null;
  const number = line1.slice(5, 14);
  if (mrzCheckDigit(number) !== line1[14]) return null;
  const birth = line2.slice(0, 6);
  if (mrzCheckDigit(birth) !== line2[6]) return null;
  const optional = line1.slice(15, 30).replace(/</g, '');
  const fullId = /^\d{12}$/.test(optional) ? optional : number.replace(/</g, '');
  const [surname, given = ''] = line3.split('<<');
  return {
    fullName: [mrzText(surname), mrzText(given)].filter(Boolean).join(' '),
    identityNumber: fullId,
    birthday: mrzBirth(birth, now),
    gender: sexLabel(line2[7]),
    issuedDate: '',
    expiryDate: mrzExpiryIso(line2.slice(8, 14)),
    nationality: country(line2.slice(15, 18)),
    note: '',
    source: 'MRZ_ID',
  };
}

/**
 * Parse everything pasted or scanned at once: one CCCD QR per line, and/or MRZ blocks (2 or 3 lines).
 * Returns the guests found and the lines that could not be read.
 */
export function parseScannedText(raw: string, now = new Date()) {
  // QR text keeps its spaces (names, addresses); MRZ lines never contain spaces, so scanners' stray ones are dropped.
  const lines = raw
    .split(/\r?\n/)
    .map((line) => (line.includes('|') ? line.trim() : line.replace(/\s+/g, '').toUpperCase()))
    .filter(Boolean);
  const members: ScannedMember[] = [];
  const unread: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.includes('|')) {
      const member = parseCccdQr(line);
      if (member) members.push(member);
      else unread.push(line);
      continue;
    }
    if (line.length === 44 && lines[index + 1]?.length === 44) {
      const member = parsePassportMrz(line, lines[index + 1], now);
      if (member) {
        members.push(member);
        index += 1;
        continue;
      }
    }
    if (line.length === 30 && lines[index + 1]?.length === 30 && lines[index + 2]?.length === 30) {
      const member = parseIdCardMrz(line, lines[index + 1], lines[index + 2], now);
      if (member) {
        members.push(member);
        index += 2;
        continue;
      }
    }
    unread.push(line);
  }
  return { members, unread };
}
