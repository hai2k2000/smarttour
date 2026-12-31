const fs = require('fs');
const path = require('path');

// Phiên SmartTour phải bằng phiên DiDi Work (7 ngày, src/lib/auth.ts bên DiDi Work), nếu không nút DiDi Work sẽ bắt đăng nhập lại.
const source = fs.readFileSync(path.join(__dirname, '../apps/api/src/modules/auth/auth-session.service.ts'), 'utf8');
if (!source.includes('Number(process.env.SMARTTOUR_SESSION_DAYS || 7)')) throw new Error('SmartTour session must default to 7 days like DiDi Work');
console.log('TEST_SSO_SESSION_LIFETIME_CONTRACT_OK');
