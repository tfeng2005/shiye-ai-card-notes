import { Component, type ErrorInfo, type ReactNode, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { initializeApp } from '@/core/db';

class RootErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // 不输出用户输入、API Key 或请求体；只显示可恢复的界面。
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <div className="flex h-dvh items-center justify-center bg-[#f6f4ef] px-6">
          <div className="max-w-md rounded-3xl border border-[#e7e1d6] bg-white/85 p-7 text-center shadow-[0_18px_50px_rgba(40,35,25,0.08)]">
            <div className="font-serif text-2xl font-semibold text-[#253041]">界面遇到了问题</div>
            <p className="mt-2 text-sm leading-7 text-[#747c89]">
              你的本地数据仍然保存在浏览器中。刷新页面后可以继续使用；如果问题持续出现，请先导出备份。
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-xl bg-[#4f46e5] px-4 py-2 text-sm font-medium text-white"
            >
              刷新页面
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

async function boot(): Promise<void> {
  const rootElement = document.getElementById('root');
  if (!rootElement) return;
  try {
    await initializeApp();
    if ('storage' in navigator && typeof navigator.storage.persist === 'function') {
      // 降低浏览器在存储压力下清理数据的概率；结果不保证，不阻塞启动。
      void navigator.storage.persist().catch(() => undefined);
    }
    createRoot(rootElement).render(
      <StrictMode>
        <RootErrorBoundary>
          <App />
        </RootErrorBoundary>
      </StrictMode>,
    );
  } catch {
    rootElement.innerHTML = `
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#f6f4ef;font-family:system-ui,sans-serif;color:#263142;">
        <div style="max-width:460px;background:#fffdf9;border:1px solid #e7e1d6;border-radius:24px;padding:28px;text-align:center;box-shadow:0 18px 50px rgba(40,35,25,0.08);">
          <div style="font-family:Georgia,'Songti SC',serif;font-size:24px;font-weight:600;">暂时无法打开拾页</div>
          <p style="margin:12px 0 0;font-size:14px;line-height:1.8;color:#747c89;">浏览器的本地数据库不可用，或者被隐私设置阻止。请确认浏览器允许网站数据（IndexedDB），然后刷新页面。</p>
          <button onclick="location.reload()" style="margin-top:20px;border:0;border-radius:12px;background:#4f46e5;color:#fff;padding:10px 18px;font-size:14px;">刷新重试</button>
        </div>
      </div>
    `;
  }
}

if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const registerWorker = () => {
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined);
  };
  if (document.readyState === 'complete') registerWorker();
  else window.addEventListener('load', registerWorker, { once: true });
}

void boot();
