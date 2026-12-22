import React, { useMemo, useState } from 'react';
import {
  Globe,
  ExternalLink,
  Search,
  Download,
  Printer,
  Sparkles,
  FileUp,
} from 'lucide-react';
import type { AnnouncementCategory, SchoolDocument } from '../types/school';
import { PORTAL_SOURCES } from '../data/initialData';
import { useSchool } from '../context/SchoolContext';
import { exportRowsToExcel, printOfficialSchoolReport } from '../utils/exportUtils';
import { isSafeExternalUrl } from '../utils/schoolLogic';

type PortalTab = 'moet' | 'gialai_doet' | 'ubnd_hoainhon' | 'school' | 'archive';

export function PortalModule({ onOpenPublish }: { onOpenPublish: (cat: AnnouncementCategory) => void }) {
  const { data, permissions, selectedSchoolYear, addDocument, showToast } = useSchool();
  const [tab, setTab] = useState<PortalTab>('moet');
  const [search, setSearch] = useState('');
  const [agencyFilter, setAgencyFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');

  // Manual document intake (since government sites don't expose open CORS/RSS APIs)
  const [docNumber, setDocNumber] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState<SchoolDocument['docType']>('Công văn');
  const [issuedDate, setIssuedDate] = useState(new Date().toISOString().slice(0, 10));
  const [sourceUrl, setSourceUrl] = useState('');
  const [fileName, setFileName] = useState('');

  const agencyMap: Record<PortalTab, string> = {
    moet: 'Bộ Giáo dục và Đào tạo',
    gialai_doet: 'Sở GD&ĐT Gia Lai',
    ubnd_hoainhon: 'UBND Phường Hoài Nhơn',
    school: 'Trường Tiểu học Hoài Nhơn',
    archive: 'Tất cả cơ quan',
  };

  const activeSource = PORTAL_SOURCES.find((s) => s.key === tab);

  const tabDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.documents.filter((d) => {
      if (tab !== 'archive' && d.sourceAgencyKey !== tab) return false;
      if (tab === 'archive' && agencyFilter !== 'ALL' && d.sourceAgencyKey !== agencyFilter) return false;
      if (typeFilter !== 'ALL' && d.docType !== typeFilter) return false;
      if (q) {
        return (
          d.documentNumber.toLowerCase().includes(q) ||
          d.summary.toLowerCase().includes(q) ||
          d.issuingAgency.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.documents, tab, search, agencyFilter, typeFilter]);

  const handleSavePortalDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docNumber.trim() || !docTitle.trim()) return;
    const agencyKey = tab === 'archive' ? 'school' : tab;
    await addDocument({
      direction: agencyKey === 'school' ? 'Văn bản đi' : 'Văn bản đến',
      documentNumber: docNumber.trim(),
      issuedDate,
      issuingAgency: agencyMap[agencyKey],
      summary: docTitle.trim(),
      docType,
      handlerName: 'Văn thư / Ban giám hiệu',
      dueDate: issuedDate,
      processingStatus: 'Chờ xử lý',
      attachmentName: fileName || undefined,
      sourceAgencyKey: agencyKey,
      sourceUrl: sourceUrl.trim() && isSafeExternalUrl(sourceUrl.trim()) ? sourceUrl.trim() : activeSource?.officialUrl,
      schoolYear: selectedSchoolYear,
    });
    setDocNumber('');
    setDocTitle('');
    setSourceUrl('');
    setFileName('');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Globe className="w-5 h-5 text-blue-800" />
            14. Cổng Thông tin Giáo dục & Tra cứu Văn bản Cấp trên
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Kết nối trực tiếp nguồn chính thức (mở tab ngoài an toàn, không dùng iframe) · Tích hợp Gemini AI đọc & gửi lên ô Văn bản cấp trên
          </p>
        </div>

        {permissions.canPublishAnnouncement && (
          <button
            type="button"
            onClick={() => onOpenPublish('directive')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Tiếp nhận & AI tóm tắt lên Dashboard
          </button>
        )}
      </div>

      {/* 5 Portal Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-white border border-slate-200 rounded-2xl text-xs">
        {[
          { id: 'moet', label: '1. BỘ GIÁO DỤC VÀ ĐÀO TẠO' },
          { id: 'gialai_doet', label: '2. SỞ GD&ĐT GIA LAI' },
          { id: 'ubnd_hoainhon', label: '3. UBND PHƯỜNG HOÀI NHƠN' },
          { id: 'school', label: '4. VĂN BẢN NHÀ TRƯỜNG' },
          { id: 'archive', label: '5. TRA CỨU VÀ LƯU TRỮ' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as PortalTab)}
            className={`px-3.5 py-2 font-bold rounded-xl transition-colors cursor-pointer ${
              tab === t.id ? 'bg-[#123675] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Official Agency Source Card (Tabs 1-3) */}
      {activeSource && (
        <div className="bg-gradient-to-r from-[#0d2a5c] to-[#1a4fa0] text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-base font-extrabold">{activeSource.name}</h2>
            <p className="mt-1 text-xs text-blue-100 leading-relaxed">{activeSource.description}</p>
            <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-amber-200">
              {activeSource.topics.map((tp) => (
                <span key={tp}>· {tp}</span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={activeSource.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white text-[#0d2a5c] text-xs font-bold rounded-xl hover:bg-blue-50"
            >
              Mở Cổng thông tin gốc
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            {activeSource.key === 'moet' && (
              <a
                href={activeSource.lawLookupUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-amber-400 text-slate-900 text-xs font-bold rounded-xl hover:bg-amber-300"
              >
                Tra cứu Công văn BGD&ĐT
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Manual Document Intake Form (Never fakes scraped government docs) */}
      {tab !== 'archive' && permissions.canPublishAnnouncement && (
        <form onSubmit={handleSavePortalDoc} className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs items-end">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Số văn bản *</label>
            <input required value={docNumber} onChange={(e) => setDocNumber(e.target.value)} placeholder="VD: 312/SGDĐT-GDTH" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Loại văn bản</label>
            <select value={docType} onChange={(e) => setDocType(e.target.value as SchoolDocument['docType'])} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
              {['Công văn', 'Thông tư', 'Quyết định', 'Kế hoạch', 'Hướng dẫn', 'Thông báo', 'Báo cáo', 'Biên bản'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">Tên / Trích yếu văn bản *</label>
            <input required value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="Nhập trích yếu văn bản tiếp nhận từ nguồn chính thức..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <button type="submit" className="px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer">
            Lưu vào kho văn bản
          </button>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Ngày ban hành</label>
            <input type="date" value={issuedDate} onChange={(e) => setIssuedDate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div className="lg:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">Link nguồn văn bản (HTTPS)</label>
            <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder={activeSource?.officialUrl || 'https://...'} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div className="lg:col-span-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg cursor-pointer w-full justify-center">
              <FileUp className="w-3.5 h-3.5" />
              {fileName || 'Đính kèm Word / PDF / Excel / Ảnh'}
              <input
                type="file"
                accept=".doc,.docx,.pdf,.xlsx,.xls,.png,.jpg,.jpeg"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setFileName(f.name);
                    showToast('info', `Đã gắn tệp "${f.name}".`);
                  }
                }}
                className="hidden"
              />
            </label>
          </div>
        </form>
      )}

      {/* Search & Archive Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo số văn bản, tên văn bản, từ khóa, cơ quan..."
                className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg"
              />
            </div>
            {tab === 'archive' && (
              <select aria-label="Lọc cơ quan" value={agencyFilter} onChange={(e) => setAgencyFilter(e.target.value)} className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg">
                <option value="ALL">Tất cả cơ quan</option>
                <option value="moet">Bộ GD&ĐT</option>
                <option value="gialai_doet">Sở GD&ĐT Gia Lai</option>
                <option value="ubnd_hoainhon">UBND Phường Hoài Nhơn</option>
                <option value="school">Trường TH Hoài Nhơn</option>
              </select>
            )}
            <select aria-label="Lọc loại văn bản" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg">
              <option value="ALL">Tất cả loại văn bản</option>
              {['Công văn', 'Thông tư', 'Quyết định', 'Kế hoạch', 'Hướng dẫn', 'Thông báo', 'Báo cáo', 'Biên bản'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  tabDocs.map((d, i) => ({
                    STT: i + 1,
                    'Số hiệu': d.documentNumber,
                    'Loại': d.docType,
                    'Ngày ban hành': d.issuedDate,
                    'Cơ quan': d.issuingAgency,
                    'Trích yếu': d.summary,
                    'Nguồn': d.sourceUrl || '',
                  })),
                  'Kho_Van_Ban',
                  `Tra_cuu_Van_ban_${selectedSchoolYear}.xlsx`
                )
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Excel
            </button>
            <button
              type="button"
              onClick={() =>
                printOfficialSchoolReport({
                  title: 'DANH MỤC VĂN BẢN LƯU TRỮ CỔNG THÔNG TIN GIÁO DỤC',
                  schoolYear: selectedSchoolYear,
                  headers: ['STT', 'Số hiệu', 'Loại', 'Ngày BH', 'Cơ quan ban hành', 'Trích yếu nội dung'],
                  rows: tabDocs.map((d, i) => [i + 1, d.documentNumber, d.docType, d.issuedDate, d.issuingAgency, d.summary]),
                })
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-50 text-blue-800 border border-blue-200 font-semibold rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              In danh mục
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
              <tr>
                <th className="py-2.5 px-4">Số văn bản</th>
                <th className="py-2.5 px-3">Ngày BH</th>
                <th className="py-2.5 px-3">Cơ quan ban hành</th>
                <th className="py-2.5 px-3">Trích yếu văn bản</th>
                <th className="py-2.5 px-4 text-right">Nguồn & Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tabDocs.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono-num font-bold text-blue-800 whitespace-nowrap">
                    {d.documentNumber}
                    <div className="text-[11px] font-normal text-slate-500">{d.docType}</div>
                  </td>
                  <td className="py-3 px-3 font-mono-num text-slate-600 whitespace-nowrap">{d.issuedDate}</td>
                  <td className="py-3 px-3 font-semibold text-slate-800 whitespace-nowrap">{d.issuingAgency}</td>
                  <td className="py-3 px-3 text-slate-700">{d.summary}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {d.sourceUrl && isSafeExternalUrl(d.sourceUrl) && (
                      <a
                        href={d.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-blue-100 text-blue-800 font-semibold rounded-md"
                      >
                        Mở nguồn
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </td>
                </tr>
              ))}
              {tabDocs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Chưa có văn bản lưu trữ thuộc mục này. Bạn có thể mở cổng nguồn chính thức ở trên và nhập lưu văn bản mới.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
