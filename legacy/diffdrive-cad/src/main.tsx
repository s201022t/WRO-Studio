import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {error: null};
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {error};
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6">
          <div className="max-w-xl w-full bg-white border border-red-200 rounded-xl p-6 space-y-3 shadow-sm">
            <h1 className="text-base font-bold text-red-700">
              アプリの初期化中にエラーが発生しました
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              ブラウザのコンソールエラー内容と合わせてご確認ください。ページを再読み込みしても解消しない場合は、以下のメッセージを確認してください。
            </p>
            <pre className="text-xs font-mono bg-slate-950 text-red-300 p-3 rounded-lg overflow-auto max-h-60">
              {this.state.error.message}
              {this.state.error.stack ? `\n\n${this.state.error.stack}` : ''}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 cursor-pointer"
            >
              再読み込み
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
