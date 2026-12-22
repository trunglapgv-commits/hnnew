import React from 'react';
import { SCHOOL_LOGO_URL, SCHOOL_NAME } from '../types/school';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Đã xảy ra lỗi hệ thống.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('EDU – HOÀI NHƠN ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8 text-center shadow-sm">
            <img
              src={SCHOOL_LOGO_URL}
              alt={SCHOOL_NAME}
              className="w-16 h-16 mx-auto mb-4 rounded-full object-contain aspect-square"
            />
            <h1 className="text-lg font-bold text-slate-900">Đã xảy ra sự cố hiển thị</h1>
            <p className="mt-2 text-sm text-slate-600 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 px-5 py-2.5 bg-blue-900 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 transition-colors"
            >
              Tải lại hệ thống
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
