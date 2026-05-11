import type {Metadata} from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '宝宝认知启蒙',
  description: '适合低龄宝宝的沉浸式中文认知闪卡',
  icons: {
    icon: '/icon.svg',
  },
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="zh-CN">
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
