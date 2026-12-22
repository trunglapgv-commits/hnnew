import React, { useState } from 'react';
import {
  Sparkles,
  ExternalLink,
  Copy,
  RefreshCw,
  Heart,
  Download,
  BookOpen,
  Wand2,
  Trash2,
  Loader2,
  Check,
} from 'lucide-react';
import {
  AI_PROMPT_CATEGORIES,
  AI_TOOLS_LIST,
  AI_WORKFLOW_GUIDES,
} from '../data/initialData';
import { useSchool } from '../context/SchoolContext';
import { buildTemplatePrompt, isSafeExternalUrl } from '../utils/schoolLogic';

export function AiToolsModule() {
  const { data, saveAiPrompt, deleteAiPrompt, showToast } = useSchool();
  const [subTab, setSubTab] = useState<'tools' | 'prompt' | 'guides'>('tools');
  const [toolFilter, setToolFilter] = useState<'ALL' | 'Quản trị' | 'Bài giảng'>('ALL');

  // Prompt Builder state
  const [category, setCategory] = useState(AI_PROMPT_CATEGORIES[3]); // Giáo án
  const [topic, setTopic] = useState('');
  const [objective, setObjective] = useState('');
  const [audience, setAudience] = useState('Học sinh tiểu học');
  const [grade, setGrade] = useState('Khối 3');
  const [subject, setSubject] = useState('Tiếng Việt');
  const [duration, setDuration] = useState('35 phút (1 tiết)');
  const [style, setStyle] = useState('Chuẩn mực sư phạm, trực quan, sinh động');
  const [requirements, setRequirements] = useState('');
  const [generatedPrompt, setGeneratedPrompt] = useState('');
  const [enhancing, setEnhancing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredTools = AI_TOOLS_LIST.filter(
    (t) => toolFilter === 'ALL' || t.category === toolFilter
  );

  const copyText = async (text: string, idKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(idKey);
      showToast('success', 'Đã sao chép câu lệnh AI vào bộ nhớ tạm.');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      showToast('error', 'Trình duyệt không hỗ trợ sao chép tự động. Vui lòng chọn văn bản và nhấn Ctrl+C.');
    }
  };

  const handleBuildTemplate = () => {
    if (!topic.trim()) {
      showToast('error', 'Vui lòng nhập Chủ đề trước khi tạo Prompt.');
      return;
    }
    const text = buildTemplatePrompt({
      category,
      topic: topic.trim(),
      objective: objective.trim(),
      audience: audience.trim(),
      grade,
      subject: subject.trim(),
      duration: duration.trim(),
      style: style.trim(),
      requirements: requirements.trim(),
    });
    setGeneratedPrompt(text);
    showToast('success', 'Đã khởi tạo Prompt chuẩn sư phạm.');
  };

  const handleEnhanceWithGemini = async () => {
    if (!topic.trim()) {
      showToast('error', 'Vui lòng nhập Chủ đề trước khi nhờ Gemini AI tối ưu Prompt.');
      return;
    }
    setEnhancing(true);
    try {
      const res = await fetch('/api/ai/enhance-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          topic,
          objective,
          audience,
          grade,
          subject,
          duration,
          style,
          requirements,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast('error', json.error || 'Không thể gọi Gemini AI.');
        return;
      }
      setGeneratedPrompt(json.prompt);
      showToast('success', 'Gemini AI đã tối ưu câu lệnh chuyên sâu.');
    } catch {
      showToast('error', 'Lỗi kết nối máy chủ Gemini AI.');
    } finally {
      setEnhancing(false);
    }
  };

  const handleExportPromptTxt = () => {
    if (!generatedPrompt.trim()) return;
    const blob = new Blob([generatedPrompt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Prompt_AI_${category.replace(/\s+/g, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header & 3 Sub-Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-700" />
            10. Hệ sinh thái Công cụ AI Giáo dục
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            12 công cụ AI tuyển chọn (mở trực tiếp tab mới an toàn) · Tạo lệnh Prompt · Quy trình ứng dụng thực tế
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
          {[
            { id: 'tools', label: '1. 12 CÔNG CỤ AI', icon: Sparkles },
            { id: 'prompt', label: '2. TẠO LỆNH AI', icon: Wand2 },
            { id: 'guides', label: '3. QUY TRÌNH & TRA CỨU', icon: BookOpen },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as 'tools' | 'prompt' | 'guides')}
              className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                subTab === tab.id ? 'bg-[#123675] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: 12 AI TOOLS (3-Column Card Grid) */}
      {subTab === 'tools' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
              {[
                { key: 'ALL', label: 'Tất cả (12)' },
                { key: 'Quản trị', label: 'Quản trị (6)' },
                { key: 'Bài giảng', label: 'Bài giảng (6)' },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setToolFilter(f.key as 'ALL' | 'Quản trị' | 'Bài giảng')}
                  className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                    toolFilter === f.key
                      ? 'bg-[#123675] text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500">
              Nhấn MỞ để truy cập công cụ trong tab trình duyệt mới, không làm mất phiên EDU – HOÀI NHƠN
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTools.map((tool) => {
              const safeUrl = isSafeExternalUrl(tool.url) ? tool.url : '#';
              return (
                <article
                  key={tool.id}
                  data-testid={`ai-tool-card-${tool.id}`}
                  className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-5 flex flex-col justify-between transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-11 h-11 rounded-xl text-white font-extrabold text-sm flex items-center justify-center shrink-0"
                          style={{ backgroundColor: tool.accentColor }}
                        >
                          {tool.badgeCode}
                        </div>
                        <div>
                          <div className="text-[11px] font-mono-num font-bold text-slate-400">
                            {String(tool.id).padStart(2, '0')} · {tool.category}
                          </div>
                          <h2 className="text-sm font-extrabold text-slate-900">{tool.name}</h2>
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-slate-600 leading-relaxed">{tool.description}</p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono-num text-slate-400 truncate">
                      {tool.url.replace(/^https:\/\//, '')}
                    </span>
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#123675] hover:bg-[#0d2a5c] text-white text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      MỞ
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: PROMPT BUILDER */}
      {subTab === 'prompt' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs">
            <h2 className="text-sm font-extrabold text-slate-900">Thiết lập thông số tạo lệnh (Prompt AI)</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Danh mục ứng dụng (16 lĩnh vực)</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {AI_PROMPT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Chủ đề / Tên bài / Tên văn bản *</label>
                <input
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="VD: Bài Tập đọc lớp 3 – Quê hương em, hoặc Báo cáo sơ kết HKI..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Mục tiêu cần đạt</label>
                <input
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  placeholder="VD: Phát triển năng lực đọc hiểu, tích hợp hoạt động nhóm..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Đối tượng</label>
                <input value={audience} onChange={(e) => setAudience(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Khối lớp</label>
                <select value={grade} onChange={(e) => setGrade(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="Toàn trường">Toàn trường</option>
                  <option value="Khối 1">Khối 1</option>
                  <option value="Khối 2">Khối 2</option>
                  <option value="Khối 3">Khối 3</option>
                  <option value="Khối 4">Khối 4</option>
                  <option value="Khối 5">Khối 5</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Môn học / Lĩnh vực</label>
                <input value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Thời lượng</label>
                <input value={duration} onChange={(e) => setDuration(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Phong cách trình bày</label>
                <input value={style} onChange={(e) => setStyle(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Yêu cầu cụ thể bổ sung</label>
                <textarea
                  rows={2}
                  value={requirements}
                  onChange={(e) => setRequirements(e.target.value)}
                  placeholder="VD: Trình bày dạng bảng 3 cột, kèm phiếu bài tập phân hóa..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={handleBuildTemplate}
                className="px-4 py-2 bg-[#123675] hover:bg-[#0d2a5c] text-white font-bold rounded-lg cursor-pointer"
              >
                Tạo Prompt chuẩn
              </button>
              <button
                type="button"
                disabled={enhancing}
                onClick={handleEnhanceWithGemini}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-bold rounded-lg cursor-pointer"
              >
                {enhancing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Tối ưu bằng Gemini AI
              </button>
              <button
                type="button"
                onClick={() => {
                  setTopic('');
                  setObjective('');
                  setRequirements('');
                  setGeneratedPrompt('');
                }}
                className="inline-flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Làm mới
              </button>
            </div>
          </div>

          {/* Right Output & Favorites */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-900">Nội dung Prompt (Có thể chỉnh sửa trực tiếp)</h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!generatedPrompt}
                    onClick={() => copyText(generatedPrompt, 'main-prompt')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 disabled:opacity-40 text-blue-800 font-semibold rounded-lg cursor-pointer"
                  >
                    {copiedId === 'main-prompt' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    Sao chép
                  </button>
                  <button
                    type="button"
                    disabled={!generatedPrompt}
                    onClick={() =>
                      saveAiPrompt({
                        category,
                        topic: topic || category,
                        promptText: generatedPrompt,
                        isFavorite: true,
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-700 font-semibold rounded-lg cursor-pointer"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    Lưu yêu thích
                  </button>
                  <button
                    type="button"
                    disabled={!generatedPrompt}
                    onClick={handleExportPromptTxt}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 font-semibold rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Xuất .txt
                  </button>
                </div>
              </div>

              <textarea
                rows={9}
                value={generatedPrompt}
                onChange={(e) => setGeneratedPrompt(e.target.value)}
                placeholder="Câu lệnh Prompt sau khi tạo sẽ hiển thị tại đây. Giáo viên có thể sửa lại chi tiết rồi sao chép sang công cụ AI mong muốn..."
                className="w-full p-3.5 border border-slate-300 rounded-xl text-sm leading-relaxed"
              />

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-slate-500 font-semibold">Mở nhanh công cụ AI:</span>
                {AI_TOOLS_LIST.slice(2, 8).map((t) => (
                  <a
                    key={t.id}
                    href={t.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-800 rounded-md font-semibold"
                  >
                    {t.name}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            </div>

            {/* Saved Favorite Prompts */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">
                Thư viện Prompt đã lưu ({data.savedPrompts.length})
              </h3>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {data.savedPrompts.map((p) => (
                  <div key={p.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-blue-800">
                        {p.category} · {p.topic}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => copyText(p.promptText, p.id)}
                          className="px-2 py-1 bg-white border border-slate-200 rounded text-[11px] font-semibold text-slate-700 hover:text-blue-800 cursor-pointer"
                        >
                          {copiedId === p.id ? 'Đã chép' : 'Sao chép'}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteAiPrompt(p.id)}
                          aria-label="Xóa Prompt đã lưu"
                          className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-slate-600 line-clamp-2">{p.promptText}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: WORKFLOWS & GUIDES */}
      {subTab === 'guides' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {AI_WORKFLOW_GUIDES.map((wf, idx) => (
            <article key={wf.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-mono-num font-bold text-blue-800">
                    QUY TRÌNH {String(idx + 1).padStart(2, '0')}
                  </div>
                  <h2 className="text-sm font-extrabold text-slate-900 mt-0.5">{wf.title}</h2>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Công cụ đề xuất: <strong>{wf.recommendedTools.join(' · ')}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(wf.samplePrompt, wf.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold rounded-lg shrink-0 cursor-pointer"
                >
                  {copiedId === wf.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  Chép Prompt mẫu
                </button>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-slate-700">
                {wf.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 leading-relaxed">
                <strong className="text-slate-900 block mb-1">Prompt mẫu:</strong>
                {wf.samplePrompt}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
