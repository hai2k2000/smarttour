const nextConfig = {
  output: 'standalone',
  // Trợ lý AI đọc Word (khi Admin bật) bằng mammoth nạp lúc chạy: để ngoài bundle, bản standalone vẫn mang theo.
  serverExternalPackages: ['mammoth'],
};

export default nextConfig;
