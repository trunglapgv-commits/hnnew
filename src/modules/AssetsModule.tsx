import React, { useState } from 'react';
import { Building2, Plus, Download, Wrench, Trash2 } from 'lucide-react';
import type { AssetItem } from '../types/school';
import { useSchool, type AssetsConditionFilter } from '../context/SchoolContext';
import { exportRowsToExcel } from '../utils/exportUtils';

const ASSET_CATEGORIES: AssetItem['category'][] = [
  'Phòng học',
  'Phòng chức năng',
  'Máy tính',
  'Máy chiếu',
  'Tivi',
  'Bàn ghế',
  'Thiết bị dạy học',
  'Thiết bị văn phòng',
  'Công trình',
  'Tài sản khác',
];

export function AssetsModule() {
  const {
    data,
    permissions,
    selectedSchoolYear,
    assetsConditionFilter,
    setAssetsConditionFilter,
    addAsset,
    updateAsset,
    deleteAsset,
  } = useSchool();
  const [campusFilter, setCampusFilter] = useState('ALL');
  const condFilter = assetsConditionFilter;
  const setCondFilter = setAssetsConditionFilter;

  const [name, setName] = useState('');
  const [category, setCategory] = useState<AssetItem['category']>('Thiết bị dạy học');
  const [campusId, setCampusId] = useState(data.campuses[0]?.id || 'cp-main');
  const [location, setLocation] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  const filtered = data.assets.filter((a) => {
    const campusOk = campusFilter === 'ALL' || a.campusId === campusFilter;
    const condOk =
      condFilter === 'ALL'
        ? true
        : condFilter === 'NEED_REPAIR'
          ? a.condition === 'Hư hỏng' || a.condition === 'Đang bảo trì'
          : a.condition === condFilter;
    return campusOk && condOk;
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !permissions.canManageAssets) return;
    const cp = data.campuses.find((c) => c.id === campusId) || data.campuses[0];
    await addAsset({
      assetCode: `TS-${String(data.assets.length + 1).padStart(3, '0')}`,
      name: name.trim(),
      category,
      campusId: cp.id,
      campusName: cp.name,
      location: location.trim() || cp.name,
      quantity: Number(quantity) || 1,
      condition: 'Tốt',
      maintenanceNote: note.trim() || 'Nhập mới đầu kỳ',
      lastCheckedDate: new Date().toISOString().slice(0, 10),
      schoolYear: selectedSchoolYear,
    });
    setName('');
    setLocation('');
    setNote('');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">08. Quản lý Cơ sở vật chất & Thiết bị</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổng: <strong className="font-mono-num">{data.assets.length}</strong> danh mục tài sản ·
            Hư hỏng: <strong className="font-mono-num text-rose-700">{data.assets.filter((a) => a.condition === 'Hư hỏng').length}</strong> ·
            Đang bảo trì: <strong className="font-mono-num text-amber-700">{data.assets.filter((a) => a.condition === 'Đang bảo trì').length}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            exportRowsToExcel(
              filtered.map((a, i) => ({
                STT: i + 1,
                'Mã TS': a.assetCode,
                'Tên tài sản': a.name,
                'Danh mục': a.category,
                'Điểm trường': a.campusName,
                'Vị trí': a.location,
                'Số lượng': a.quantity,
                'Tình trạng': a.condition,
                'Ghi chú bảo trì': a.maintenanceNote,
              })),
              'Co_So_Vat_Chat',
              `Kiem_ke_CSVC_${selectedSchoolYear}.xlsx`
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Xuất sổ tài sản Excel
        </button>
      </div>

      {/* Add Asset Form — RBAC gated */}
      {permissions.canManageAssets && (
        <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-end">
          <div className="lg:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">Tên phòng / thiết bị / tài sản *</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: Bảng tương tác thông minh, Máy in phòng VP..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Loại tài sản</label>
            <select value={category} onChange={(e) => setCategory(e.target.value as AssetItem['category'])} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
              {ASSET_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Điểm trường</label>
            <select value={campusId} onChange={(e) => setCampusId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
              {data.campuses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Số lượng</label>
            <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-semibold rounded-lg cursor-pointer">
            <Plus className="w-4 h-4" />
            Nhập tài sản
          </button>
          <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Vị trí đặt (VD: Phòng 2A, Dãy B)" className="lg:col-span-3 px-3 py-2 border border-slate-300 rounded-lg" />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú bảo hành, tình trạng..." className="lg:col-span-3 px-3 py-2 border border-slate-300 rounded-lg" />
        </form>
      )}

      {/* Filter & Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-700 flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-blue-800" />
            Danh mục tài sản theo điểm trường ({filtered.length})
          </span>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Lọc theo điểm trường" value={campusFilter} onChange={(e) => setCampusFilter(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white">
              <option value="ALL">Tất cả {data.campuses.length} điểm trường</option>
              {data.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select aria-label="Lọc theo tình trạng" value={condFilter} onChange={(e) => setCondFilter(e.target.value as AssetsConditionFilter)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white">
              <option value="ALL">Tất cả tình trạng</option>
              <option value="NEED_REPAIR">Cần sửa / Đang bảo trì</option>
              <option value="Tốt">Tốt</option>
              <option value="Đang bảo trì">Đang bảo trì</option>
              <option value="Hư hỏng">Hư hỏng</option>
              <option value="Thanh lý">Thanh lý</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Mã TS</th>
                <th className="py-2.5 px-4 font-semibold">Tên tài sản / Danh mục</th>
                <th className="py-2.5 px-3 font-semibold">Điểm trường / Vị trí</th>
                <th className="py-2.5 px-3 font-semibold">SL</th>
                <th className="py-2.5 px-3 font-semibold">Tình trạng (Báo hỏng / Bảo trì)</th>
                <th className="py-2.5 px-4 font-semibold">Lịch sử kiểm tra</th>
                {permissions.canDeleteRecords && (
                  <th className="py-2.5 px-3 font-semibold text-right">Xóa</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono-num font-bold text-blue-800">{a.assetCode}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900">{a.name}</div>
                    <div className="text-[11px] text-slate-500">{a.category}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-800">{a.campusName}</div>
                    <div className="text-[11px] text-slate-500">{a.location}</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">{a.quantity}</td>
                  <td className="py-2.5 px-3">
                    {permissions.canManageAssets ? (
                      <select
                        aria-label={`Tình trạng ${a.name}`}
                        value={a.condition}
                        onChange={(e) =>
                          updateAsset(a.id, {
                            condition: e.target.value as AssetItem['condition'],
                            lastCheckedDate: new Date().toISOString().slice(0, 10),
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg border font-semibold ${
                          a.condition === 'Tốt'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : a.condition === 'Hư hỏng'
                              ? 'bg-rose-50 border-rose-200 text-rose-800'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        <option value="Tốt">Tốt</option>
                        <option value="Đang bảo trì">Đang bảo trì</option>
                        <option value="Hư hỏng">Hư hỏng (Báo hỏng)</option>
                        <option value="Thanh lý">Thanh lý</option>
                      </select>
                    ) : (
                      <span
                        className={`inline-block px-2.5 py-1 rounded-lg border font-semibold ${
                          a.condition === 'Tốt'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : a.condition === 'Hư hỏng'
                              ? 'bg-rose-50 border-rose-200 text-rose-800'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        {a.condition}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">
                    <div className="flex items-center gap-1 text-[11px] font-mono-num text-slate-500">
                      <Wrench className="w-3 h-3" /> {a.lastCheckedDate}
                    </div>
                    <div>{a.maintenanceNote}</div>
                  </td>
                  {permissions.canDeleteRecords && (
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        aria-label={`Xóa tài sản ${a.name}`}
                        onClick={() => deleteAsset(a.id)}
                        className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
