import type { Metadata } from 'next';
import PublicDeparturesClient from './PublicDeparturesClient';
import { publicCompany } from './company';

export const metadata: Metadata = {
  title: `Lịch khởi hành tour | ${publicCompany.name}`,
  description: 'Danh sách lịch khởi hành tour, giá và số chỗ còn nhận.',
};

export default function PublicDeparturesPage() {
  return <PublicDeparturesClient />;
}
