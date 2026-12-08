// Contract for scanning CCCD QR codes and passport / ID-card MRZ into order members (TourKit: quét CCCD, hộ chiếu).
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};
const source = ts.transpileModule(read('apps/web/app/orders/[type]/member-id-scan.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const scan = { exports: {} };
new Function('module', 'exports', 'require', source)(scan, scan.exports, require);
const { parseScannedText, mrzCheckDigit } = scan.exports;
const now = new Date('2026-12-08T00:00:00Z');

// ICAO 9303 specimen documents.
expect(mrzCheckDigit('L898902C3') === '6' && mrzCheckDigit('740812') === '2', 'check digits follow ICAO 9303');
const passport = parseScannedText('P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10', now);
const p = passport.members[0];
expect(p && p.fullName === 'ERIKSSON ANNA MARIA' && p.identityNumber === 'L898902C3' && p.birthday === '1974-08-12' && p.gender === 'Nữ', 'passport MRZ gives name, number, birth date and sex');
const broken = parseScannedText('P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C37UTO7408122F1204159ZE184226B<<<<<10', now);
expect(broken.members.length === 0 && broken.unread.length === 2, 'a wrong check digit is refused');
const card = parseScannedText('I<UTOD231458907<<<<<<<<<<<<<<<\n7408122F1204159UTO<<<<<<<<<<<6\nERIKSSON<<ANNA<MARIA<<<<<<<<<<', now);
expect(card.members[0] && card.members[0].identityNumber === 'D23145890' && card.members[0].source === 'MRZ_ID', 'ID-card MRZ (TD1) is read');

// CCCD QR (made-up numbers).
const qr = parseScannedText('001099012345|123456789|Nguyễn Văn An|01021990|Nam|Số 1 Lê Lợi, Quận 1|15082021\n079199000111||Trần Thị Bình|29022000|Nữ|Hà Nội|01012022', now);
expect(qr.members.length === 2, 'one CCCD per line');
expect(qr.members[0].fullName === 'Nguyễn Văn An' && qr.members[0].birthday === '1990-02-01' && qr.members[0].issuedDate === '2021-08-15' && qr.members[0].gender === 'Nam', 'CCCD QR fields map to the member');
expect(qr.members[0].note.includes('CMND cũ: 123456789'), 'old ID goes to the note');
expect(qr.members[1].gender === 'Nữ' && qr.members[1].birthday === '2000-02-29', 'leap day and female read');
expect(parseScannedText('12345|abc|x|y|z|w', now).members.length === 0, 'non-CCCD text is not read as a guest');

const orders = read('apps/web/app/orders/[type]/OrdersClient.tsx');
expect(orders.includes('<MemberIdScanner onAdd='), 'order member list has the scanner');
expect(orders.includes('arrays.members.replace(rows)'), 'scanning into an empty list replaces the blank row');

if (failures.length) {
  console.error('Member ID scan contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Member ID scan contract passed.');
