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
import { useTheme } from '@/contexts/ThemeContext';
import GiftsClubTab from './GiftsClubTab';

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
      <GiftsClubTab
        isTestnet={isTestnet}
        isDark={isDark}
        colors={colors}
        initialNumber={searchParams.get('num') ?? searchParams.get('gifts')}
      />
    </Page>
  );
};

export default GiftDnsPage;