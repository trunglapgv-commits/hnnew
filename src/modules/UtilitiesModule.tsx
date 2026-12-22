import React, { useState } from 'react';
import { Calendar, Phone, Calculator, BookOpen, Clock, Search, Building, Plus } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';

interface RoomBooking {
  id: string;
  room: string;
  date: string;
  slot: string;
  host: string;
  purpose: string;
}

export function UtilitiesModule() {
  const { data, selectedSchoolYear, currentUser, showToast, utilitiesTab, setUtilitiesTab } =
    useSchool();
  const tab = utilitiesTab;
  const setTab = setUtilitiesTab;
  const [dirQuery, setDirQuery] = useState('');

  // Quick calculator
  const [expr, setExpr] = useState('');
  const [calcResult, setCalcResult] = useState('0');

  // Meeting room booking state
  const [bookings, setBookings] = useState<RoomBooking[]>([
    { id: 'b1', room: 'Phòng Hội đồng (Điểm chính)', date: '2026-12-22', slot: '07:30 – 09:00', host: 'Ban giám hiệu', purpose: 'Họp giao ban đầu tuần 17' },
    { id: 'b2', room: 'Phòng Tin học – STEM', date: '2026-12-24', slot: '14:00 – 16:00', host: 'Tổ Chuyên môn 4', purpose: 'Chuyên đề ứng dụng học liệu số' },
  ]);
  const [roomName, setRoomName] = useState('Phòng Hội đồng (Điểm chính)');
  const [bookDate, setBookDate] = useState('2026-12-25');
  const [bookSlot, setBookSlot] = useState('14:00 – 16:00');
  const [bookPurpose, setBookPurpose] = useState('');

  const filteredStaff = data.staff.filter((s) => {
    const q = dirQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      s.fullName.toLowerCase().includes(q) ||
      s.teamName.toLowerCase().includes(q) ||
      s.phone.includes(q) ||
      s.email.toLowerCase().includes(q)
    );
  });

  const evaluateArithmetic = (input: string): number => {
    let pos = 0;
    const parseExpr = (): number => {
      let left = parseTerm();
      while (pos < input.length && (input[pos] === '+' || input[pos] === '-')) {
        const op = input[pos++];
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };
    const parseTerm = (): number => {
      let left = parseFactor();
      while (pos < input.length && (input[pos] === '*' || input[pos] === '/')) {
        const op = input[pos++];
        const right = parseFactor();
        left = op === '*' ? left * right : left / right;
      }
      return left;
    };
    const parseFactor = (): number => {
      if (input[pos] === '+') {
        pos++;
        return parseFactor();
      }
      if (input[pos] === '-') {
        pos++;
        return -parseFactor();
      }
      if (input[pos] === '(') {
        pos++;
        const val = parseExpr();
        if (input[pos] !== ')') throw new Error('Unclosed parenthesis');
        pos++;
        return val;
      }
      const start = pos;
      let hasDot = false;
      while (pos < input.length && ((input[pos] >= '0' && input[pos] <= '9') || input[pos] === '.')) {
        if (input[pos] === '.') {
          if (hasDot) throw new Error('Invalid number');
          hasDot = true;
        }
        pos++;
      }
      if (start === pos) throw new Error('Expected number');
      return Number(input.slice(start, pos));
    };
    const result = parseExpr();
    if (pos !== input.length) throw new Error('Unexpected token');
    return result;
  };

  const handleCalculate = () => {
    const cleaned = expr.replace(/\s+/g, '');
    if (!cleaned || !/^[0-9+\-*/().]+$/.test(cleaned)) {
      setCalcResult('Biểu thức không hợp lệ');
      return;
    }
    try {
      const val = evaluateArithmetic(cleaned);
      setCalcResult(Number.isFinite(val) ? String(Math.round(val * 10000) / 10000) : 'Lỗi chia 0');
    } catch {
      setCalcResult('Lỗi cú pháp');
    }
  };

  const handleBookRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookPurpose.trim()) return;
    setBookings((prev) => [
      {
        id: `bk-${Date.now()}`,
        room: roomName,
        date: bookDate,
        slot: bookSlot,
        host: currentUser?.fullName || 'Giáo viên',
        purpose: bookPurpose.trim(),
      },
      ...prev,
    ]);
    setBookPurpose('');
    showToast('success', `Đã đăng ký sử dụng ${roomName} ngày ${bookDate}.`);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">11. Tiện ích Nội bộ Nhà trường</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Danh bạ CBGVNV · Thời khóa biểu & Lịch trực · Quản lý phòng họp · Kho học liệu số · Máy tính nhanh
          </p>
        </div>
        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl text-xs">
          {[
            { id: 'directory', label: 'Danh bạ & Tra cứu', icon: Phone },
            { id: 'timetable', label: 'Thời khóa biểu & Lịch trực', icon: Calendar },
            { id: 'rooms', label: 'Phòng họp', icon: Building },
            { id: 'library', label: 'Kho học liệu số & Thư viện', icon: BookOpen },
            { id: 'calc', label: 'Máy tính nhanh', icon: Calculator },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 font-semibold rounded-lg cursor-pointer ${
                tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'directory' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={dirQuery}
              onChange={(e) => setDirQuery(e.target.value)}
              placeholder="Tra cứu nhanh tên, số điện thoại, email, tổ chuyên môn..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {filteredStaff.map((s) => (
              <div key={s.id} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div className="font-bold text-slate-900 text-sm">{s.fullName}</div>
                <div className="text-blue-800 font-semibold">{s.position} · {s.teamName}</div>
                <div className="font-mono-num text-slate-700 pt-1">SĐT: {s.phone}</div>
                <div className="text-slate-500 truncate">Email: {s.email}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'timetable' && (
        <div className="grid lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-800" />
              Khung Lịch năm học {selectedSchoolYear}
            </h2>
            <ul className="space-y-2 text-slate-700">
              <li className="p-3 bg-slate-50 rounded-lg"><strong>Khai giảng & Học kỳ I:</strong> 05/09/2026 – 15/01/2027 (18 tuần thực học)</li>
              <li className="p-3 bg-slate-50 rounded-lg"><strong>Kiểm tra cuối Học kỳ I:</strong> 28/12/2026 – 08/01/2027</li>
              <li className="p-3 bg-slate-50 rounded-lg"><strong>Học kỳ II:</strong> 18/01/2027 – 25/05/2027 (17 tuần thực học)</li>
              <li className="p-3 bg-slate-50 rounded-lg"><strong>Tổng kết năm học & Xét hoàn thành CTTH:</strong> Trước 31/05/2027</li>
            </ul>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-800" />
              Lịch trực Ban giám hiệu & Tổ Văn phòng tuần hiện tại
            </h2>
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2">Thứ</th>
                  <th className="py-2">Lãnh đạo trực</th>
                  <th className="py-2">Hành chính / Bảo vệ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  ['Thứ 2', 'Nguyễn Trung Lập', 'Bùi Thanh Tâm'],
                  ['Thứ 3', 'Trần Thị Bích Hạnh', 'Trương Thị Kim Chi'],
                  ['Thứ 4', 'Nguyễn Trung Lập', 'Bùi Thanh Tâm'],
                  ['Thứ 5', 'Trần Thị Bích Hạnh', 'Trương Thị Kim Chi'],
                  ['Thứ 6', 'Nguyễn Trung Lập', 'Bùi Thanh Tâm'],
                ].map(([d, l, s]) => (
                  <tr key={d}>
                    <td className="py-2 font-bold text-blue-800">{d}</td>
                    <td className="py-2 font-semibold text-slate-800">{l}</td>
                    <td className="py-2 text-slate-600">{s}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'rooms' && (
        <div className="space-y-4 text-xs">
          <form onSubmit={handleBookRoom} className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <select value={roomName} onChange={(e) => setRoomName(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
              <option value="Phòng Hội đồng (Điểm chính)">Phòng Hội đồng (Điểm chính)</option>
              <option value="Phòng họp Đảng ủy">Phòng họp Đảng ủy</option>
              <option value="Phòng Tin học – STEM">Phòng Tin học – STEM</option>
              <option value="Phòng Thư viện đa năng">Phòng Thư viện đa năng</option>
            </select>
            <input type="date" value={bookDate} onChange={(e) => setBookDate(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
            <input value={bookSlot} onChange={(e) => setBookSlot(e.target.value)} placeholder="Khung giờ" className="px-3 py-2 border border-slate-300 rounded-lg" />
            <input required value={bookPurpose} onChange={(e) => setBookPurpose(e.target.value)} placeholder="Nội dung cuộc họp / chuyên đề *" className="px-3 py-2 border border-slate-300 rounded-lg" />
            <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#123675] text-white font-semibold rounded-lg cursor-pointer">
              <Plus className="w-3.5 h-3.5" />
              Đặt phòng họp
            </button>
          </form>
          <div className="grid sm:grid-cols-2 gap-3">
            {bookings.map((b) => (
              <div key={b.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <div className="flex items-center justify-between text-blue-800 font-bold">
                  <span>{b.room}</span>
                  <span className="font-mono-num">{b.date} · {b.slot}</span>
                </div>
                <div className="font-semibold text-slate-900">{b.purpose}</div>
                <div className="text-slate-500">Đơn vị/Người đặt: {b.host}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'library' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {[
            { title: 'Kho Giáo án GDPT 2018 (Khối 1–5)', count: '145 học liệu', desc: 'Kế hoạch bài dạy chuẩn Công văn 2345 các môn Văn hóa, Tin học, Tiếng Anh.' },
            { title: 'Ngân hàng Đề kiểm tra Thông tư 27', count: '68 bộ đề', desc: 'Ma trận đề 3 mức độ giữa kỳ và cuối kỳ có đáp án chi tiết.' },
            { title: 'Thư viện Sáng kiến kinh nghiệm nhà trường', count: '34 SKKN', desc: 'Tuyển tập sáng kiến đạt giải cấp Phường và cấp Tỉnh của giáo viên trường.' },
            { title: 'Học liệu số STEM & Video bài giảng', count: '52 bài giảng', desc: 'Bài trình chiếu Gamma, Canva, video thí nghiệm khoa học tiểu học.' },
            { title: 'Mẫu biểu hành chính – Văn thư chuẩn NĐ 30', count: '24 biểu mẫu', desc: 'Mẫu công văn, quyết định, biên bản họp tổ, biên bản sinh hoạt chi bộ.' },
            { title: 'Tài liệu Phổ cập giáo dục & Xóa mù chữ', count: '12 bộ hồ sơ', desc: 'Biểu mẫu điều tra phổ cập tiểu học phường Hoài Nhơn.' },
          ].map((item) => (
            <div key={item.title} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <div className="text-[11px] font-bold text-blue-800">{item.count}</div>
              <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
              <p className="text-slate-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'calc' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md space-y-3 text-xs">
          <h2 className="text-sm font-bold text-slate-900">Máy tính tính tỷ lệ & điểm số nhanh</h2>
          <input
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCalculate()}
            placeholder="Nhập phép tính, VD: (70 / 82) * 100"
            className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg"
          />
          <div className="flex items-center justify-between bg-slate-900 text-white rounded-xl p-4">
            <span className="text-slate-400">Kết quả:</span>
            <span className="text-xl font-mono-num font-bold text-amber-300">{calcResult}</span>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={handleCalculate} className="flex-1 py-2 bg-[#123675] text-white font-semibold rounded-lg cursor-pointer">
              Tính kết quả
            </button>
            <button type="button" onClick={() => { setExpr(''); setCalcResult('0'); }} className="px-4 py-2 bg-slate-100 rounded-lg font-semibold cursor-pointer">
              Xóa
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
