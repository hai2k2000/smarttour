const nextConfig = {
  output: 'standalone',
  // Trợ lý AI đọc Excel/Word (khi Admin bật) bằng exceljs/mammoth nạp lúc chạy: để ngoài bundle, bản standalone vẫn mang theo.
  serverExternalPackages: ['exceljs', 'mammoth'],
};

export default nextConfig;
