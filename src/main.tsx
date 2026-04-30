import {Component, StrictMode, type PropsWithChildren} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

class RootErrorBoundary extends Component<PropsWithChildren, {error: Error | null}> {
  state: {error: Error | null} = {error: null};

  static getDerivedStateFromError(error: Error) {
    return {error};
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-gray-50 p-6 text-gray-800 font-sans">
          <h1 className="text-lg font-bold text-red-600">Demo 加载失败</h1>
          <pre className="mt-3 text-xs bg-white border border-gray-200 rounded-lg p-3 overflow-auto whitespace-pre-wrap">
            {this.state.error.message}
          </pre>
          <p className="mt-3 text-sm text-gray-600">
            若曾修改过本机账号数据，可在浏览器开发者工具 Application → Local Storage 中清除本项目条目后刷新；并确认已在项目目录执行{' '}
            <code className="bg-gray-100 px-1 rounded">npm run dev</code> 且访问终端里提示的本地地址（一般为{' '}
            <code className="bg-gray-100 px-1 rounded">http://localhost:3000/</code>）。
          </p>
        </div>
      );
    }
    // React 19 类型定义下 class 实例的 `props` 推断偶发缺失，此处显式收窄
    return (this as unknown as {props: PropsWithChildren}).props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </StrictMode>,
);
