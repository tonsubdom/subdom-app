// tma/src/pages/GiftDnsPage/GiftDnsPage.tsx
//
// Самостоятельная страница «Gift+DNS» (концепт «Гифто-домен», итерация 1).
// Решение владельца продукта 2026-12-11: НЕ вкладка внутри блокчейн-профиля — страница
// начинается сразу с собственного заголовка GIFT + DNS, без шапки
// «Блокчейн-Профиль» и без лишнего переключателя вкладок сверху.
// Точка входа: карточка «Создать Gift+DNS» на IndexPage (пока внизу списка),
// диплинк /gift-dns?num=<номер> сразу загружает номер в рулетку.
// Без кошелькового гейта на роуте — просмотр рулетки свободный, гейт на
// кнопке реального действия («Влить в аватар») внутри GiftsClubTab.

import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTonWallet } from '@tonconnect/ui-react';

import { Page } from '@/components/Page';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useTheme } from '@/contexts/ThemeContext';
import GiftsClubTab from './GiftsClubTab';

// Локальный boundary: краш внутри Gift+DNS не роняет всё приложение в
// чёрный экран, а показывает сообщение + stack прямо на странице (можно
// снять скрин для диагностики). Остальная навигация остаётся рабочей.
function GiftErrorFallback({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;
  return (
    <div style={{ padding: 16, color: '#E5E5E5', fontFamily: 'monospace', fontSize: 12 }}>
      <p>Gift+DNS error:</p>
      <blockquote style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{msg}</blockquote>
      {stack && (
        <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 10, opacity: 0.8 }}>{stack}</pre>
      )}
    </div>
  );
}

// Палитра проекта (см. ProfileWidget.tsx / AvatarSecretPage.tsx themeColors):
// тёмная тема — золото на чёрном, светлая — голубой на белом.
const themeColors = {
  light: {
    accent: '#3B82F6',
    accentGradient: 'linear-gradient(135deg, #3B82F6 0%, #60A5FA 100%)',
    background: '#FFFFFF',
    cardBg: '#F9FAFB',
    text: '#1F2937',
    textSecondary: '#6B7280',
    border: '#E5E7EB',
    shadow: 'rgba(59, 130, 246, 0.35)',
  },
  dark: {
    accent: '#FFD700',
    accentGradient: 'linear-gradient(135deg, #FFD700 0%, #FFA500 100%)',
    background: '#121212',
    cardBg: '#1A1A1A',
    text: '#E5E5E5',
    textSecondary: '#9CA3AF',
    border: '#333333',
    shadow: 'rgba(255, 215, 0, 0.35)',
  },
};

export const GiftDnsPage: React.FC = () => {
  const { currentTheme } = useTheme();
  const isDark = currentTheme === 'dark';
  const colors = themeColors[isDark ? 'dark' : 'light'];
  const wallet = useTonWallet();
  const isTestnet = wallet?.account?.chain === '-3';
  const [searchParams] = useSearchParams();

  return (
    <Page back={true}>
      <ErrorBoundary fallback={GiftErrorFallback}>
        <GiftsClubTab
          isTestnet={isTestnet}
          isDark={isDark}
          colors={colors}
          initialNumber={searchParams.get('num') ?? searchParams.get('gifts')}
        />
      </ErrorBoundary>
    </Page>
  );
};

export default GiftDnsPage;