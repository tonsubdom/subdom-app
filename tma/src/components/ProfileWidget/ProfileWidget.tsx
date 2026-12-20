// components/ProfileWidget/ProfileWidget.tsx
// Версия с фильтрами в дропдауне, переключателем вида карточек и увеличенной высотой

// import React, { useState, useEffect, useMemo } from "react";
// import {
//   useTonAddress,
//   useTonWallet,
//   TonConnectButton
// } from "@tonconnect/ui-react";
// import { useTheme } from '@/contexts/ThemeContext';
// import { useLanguage } from '@/contexts/LanguageContext';
// import { useUser } from '@/contexts/UserContext';
// import TonLogo from '@/components/Header/ton.svg';

// import { fromNano } from 'ton-core';

// // Импортируем компоненты и утилиты
// import SearchAndFilters from '@/components/SearchAndFilters/SearchAndFilters';

// import {
//   FilterState,
//   SortOption,
//   Zone,
//   Subdomain,
//   Auction
// } from '@/types/profile-widget-filters.types';

// import {
//   getFilteredData,
//   getZoneType
// } from '@/utils/profile-widget-filter.utils';

// // ИМПОРТИРУЕМ ХУК ДЛЯ РАБОТЫ С ЗОНАМИ ИЗ БАЗЫ
// import { useZones } from '@/hooks/useZones';

// // Добавляем импорт API
// import { apiService } from '@/services/api';
// import PaymentAttemptsSection from "../PaymentAttemptsSection";

// const ProfileWidget: React.FC = () => {
//   const [isExpanded, setIsExpanded] = useState<boolean>(false);
//   const wallet = useTonWallet();
//   const address = useTonAddress();
//   const isTestnet = wallet?.account?.chain === "-3";

//   // Получаем тему из ThemeContext
//   const { currentTheme } = useTheme();
//   const isDark = currentTheme === 'dark';

//   // Получаем язык и переводы
//   const { t } = useLanguage();

//   // Используем хуки для работы с данными
//   const { user, refreshUser , connectWallet} = useUser();

//   // ИСПОЛЬЗУЕМ ХУК ДЛЯ РАБОТЫ С ЗОНАМИ ИЗ БАЗЫ
//   const {
//     allZones,
//     loading: zonesLoading,
//     error: zonesError,
//     refreshZones
//   } = useZones();

//   // UI state
//   const [domain, setDomain] = useState<string | null>(null);
//   // const [, setDomainLoading] = useState<boolean>(false);
//   const [activeTab, setActiveTab] = useState<'zones' | 'subdomains' | 'auctions' | 'info'>("zones");
//   const [activeAuctions, setActiveAuctions] = useState<Auction[]>([]);
//   const [auctionsLoading, setAuctionsLoading] = useState<boolean>(false);
//   const [subdomains, setSubdomains] = useState<Subdomain[]>([]);
//   const [subdomainsLoading, setSubdomainsLoading] = useState<boolean>(false);
//   const [subdomainsError, setSubdomainsError] = useState<string | null>(null);

//   //  состояние для баланса:
//   const [balance, setBalance] = useState<string>('0');

//   // СОСТОЯНИЯ ДЛЯ ФИЛЬТРОВ И ПОИСКА
//   const [searchQuery, setSearchQuery] = useState<string>('');
//   const [filters, setFilters] = useState<FilterState>({
//     zoneLengths: [],
//     subdomainLengths: [],
//     auctionStatuses: [],
//     zoneTypes: []
//   });
//   const [sortBy, setSortBy] = useState<SortOption>('name_asc');

//   // ====== НОВОЕ: состояние дропдауна фильтров ======
//   const [filtersOpen, setFiltersOpen] = useState<boolean>(false);

//   // ====== НОВОЕ: переключатель вида карточек 'list' | 'swipe' ======
//   const [cardView, setCardView] = useState<'list' | 'swipe'>('list');
//   const [swipeIndex, setSwipeIndex] = useState<number>(0);

//   // Ref для верхнего блока с фильтрами
//   // const headerRef = useRef<HTMLDivElement>(null);

//   // Цвета для темы - синие в светлой, золотые в темной
//   const themeColors = {
//     light: {
//       primary: "linear-gradient(135deg, #3B82F6 0%, #60A5FA 100%)",
//       accent: "#3B82F6",
//       background: "#FFFFFF",
//       text: "#1F2937",
//       border: "#E5E7EB",
//       secondaryBg: "#F9FAFB",
//       shadow: "rgba(59, 130, 246, 0.4)",
//       cyberpunk: "#3B82F6",
//       gold: "#FFD700",
//       blue: "#3B82F6",
//       link: "#3B82F6",
//       inputBg: "#FFFFFF",
//       inputBorder: "#D1D5DB",
//       inputText: "#1F2937",
//       dropdownBg: "#FFFFFF",
//       dropdownBorder: "#E5E7EB"
//     },
//     dark: {
//       primary: "linear-gradient(135deg, #FFD700 0%, #FFA500 100%)",
//       accent: "#FFD700",
//       background: "#121212",
//       text: "#E5E5E5",
//       border: "#333333",
//       secondaryBg: "#1A1A1A",
//       shadow: "rgba(255, 215, 0, 0.4)",
//       cyberpunk: "#FFD700",
//       gold: "#FFD700",
//       blue: "#00FFFF",
//       link: "#00FFFF",
//       inputBg: "#1A1A1A",
//       inputBorder: "#444444",
//       inputText: "#E5E5E5",
//       dropdownBg: "#1A1A1A",
//       dropdownBorder: "#444444"
//     }
//   };

//   const colors = themeColors[isDark ? "dark" : "light"];

//   const checkAuctionTimerEnd = (time: Date) => {
//     const nowDate = new Date();
//     if (nowDate > time) {
//       return false;
//     } else {
//       return true;
//     }
//   };

//   const fetchBalanceSimple = async () => {
//     if (!address) {
//       setBalance('0');
//       return;
//     }

//     try {
//       const baseUrl = isTestnet
//         ? 'https://testnet.toncenter.com/api/v3/addressInformation'
//         : 'https://toncenter.com/api/v3/addressInformation';

//       // API ключ для testnet
//       const apiKey = import.meta.env.VITE_TONCENTER_API_KEY; // Добавьте mainnet ключ если нужно

//       // Создаем URL с API ключом
//       const url = new URL(baseUrl);
//       url.searchParams.append('address', address);
//       url.searchParams.append('use_v2', 'true');

//       if (apiKey) {
//         url.searchParams.append('api_key', apiKey);
//       }

//       console.log(`📡 Запрос баланса для адреса: ${address} с API ключом`);

//       const response = await fetch(url.toString());

//       if (!response.ok) {
//         if (response.status === 429) {
//           console.error('❌ Rate limit exceeded (429) при запросе баланса');
//           setBalance('0');
//           return;
//         }
//         if (response.status === 500) {
//           console.error('❌ Internal server error (500) при запросе баланса');
//           setBalance('0');
//           return;
//         }
//         throw new Error(`HTTP error: ${response.status}`);
//       }

//       const data = await response.json();

//       if (data?.balance) {
//         const balanceInTON = fromNano(data.balance);
//         setBalance(parseFloat(balanceInTON).toFixed(2));
//         console.log(`✅ Баланс получен: ${parseFloat(balanceInTON).toFixed(2)} TON`);
//       } else {
//         setBalance('0');
//         console.log('ℹ️ Баланс не найден, установлен 0');
//       }

//     } catch (error) {
//       console.error('❌ Ошибка получения баланса:', error);
//       setBalance('0');
//     }
//   };

//   // Обновите функции навигации в ProfileWidget: 1

//   const handleAddSubdomain = () => {
//     setIsExpanded(false); // Сворачиваем виджет
//     setTimeout(() => {
//       if (typeof window !== 'undefined') {
//         window.location.href = `/#/add-subdomain`;
//       }
//     }, 300); // Небольшая задержка для анимации
//   };

//   const handleManage = () => {
//     setIsExpanded(false); // Сворачиваем виджет
//     setTimeout(() => {
//       if (typeof window !== 'undefined') {
//         window.location.href = `/manage#/manage`;
//       }
//     }, 300);
//   };

//   const handleMarket = () => {
//     setIsExpanded(false); // Сворачиваем виджет
//     setTimeout(() => {
//       if (typeof window !== 'undefined') {
//         window.location.href = `/#/market`;
//       }
//     }, 300);
//   };

//   // // Также обновите handleGoToAuction:
//   // const handleGoToAuction = (auctionName: string) => {
//   //   console.log('Перейти к аукциону:', auctionName);
//   //   setIsExpanded(false); // Сворачиваем виджет
//   //   setTimeout(() => {
//   //     if (typeof window !== 'undefined') {
//   //       window.location.href = `/#/add-subdomain`;
//   //     }
//   //   }, 300);
//   // };

//   // Функция для загрузки субдоменов пользователя с информацией о зонах
//   const loadSubdomains = async () => {
//     if (!address) return;

//     setSubdomainsLoading(true);
//     setSubdomainsError(null);

//     try {
//       console.log('📡 Загружаем субдомены для адреса:', address);
//       // Используем apiService вместо прямого fetch
//       const userSubdomains = await apiService.getUserSubdomains(address);
//       console.log('✅ Субдомены загружены:', userSubdomains.length);

//       // Добавляем информацию о зонах к субдоменам
//       const subdomainsWithZones = userSubdomains.map((subdomain: Subdomain) => {
//         const zone = allZones.find(z => z.id === subdomain.zoneId);
//         return {
//           ...subdomain,
//           zone: zone || undefined
//         };
//       });

//       setSubdomains(subdomainsWithZones || []);
//     } catch (error: any) {
//       console.error('❌ Ошибка загрузки субдоменов:', error);
//       setSubdomainsError(error.message || 'Ошибка загрузки субдоменов');
//     } finally {
//       setSubdomainsLoading(false);
//     }
//   };

//   // Загрузка активных аукционов
//   const loadActiveAuctions = async () => {
//     if (!address) return;

//     setAuctionsLoading(true);
//     try {
//       // Используем субдомены со статусом 'auction'
//       const auctionSubdomains = subdomains.filter(sub => sub.status === 'auction');
//       setActiveAuctions(auctionSubdomains.map(sub => ({
//         name: sub.name,
//         bid: `${sub.lastBid ? (sub.lastBid / 1_000_000_000).toFixed(2) : '0.00'} TON`,
//         ends: sub.auctionEndTime || '2024-04-01',
//         lastBidder: sub.lastBidder,
//         lastBid: sub.lastBid,
//         subdomain: sub
//       })));
//     } catch (error) {
//       console.error('Ошибка загрузки аукционов:', error);
//     } finally {
//       setAuctionsLoading(false);
//     }
//   };

//   const fetchDomain = async () => {
//     if (!wallet || !address) return;

//     try {
//       const hexAddress = wallet.account.address;
//       const modeFetchDomainUrl = isTestnet ? 'testnet.toncenter.com' : 'toncenter.com';

//       // API ключ для testnet
//       const apiKey = import.meta.env.VITE_TONCENTER_API_KEY; // Добавьте mainnet ключ если нужно

//       // Создаем URL с API ключом
//       const url = new URL(`https://${modeFetchDomainUrl}/api/v3/dns/records`);
//       url.searchParams.append('wallet', hexAddress);
//       url.searchParams.append('limit', '100');
//       url.searchParams.append('offset', '0');

//       if (apiKey) {
//         url.searchParams.append('api_key', apiKey);
//       }

//       console.log(`📡 Запрос домена для адреса: ${hexAddress} с API ключом`);

//       const response = await fetch(url.toString());

//       if (!response.ok) {
//         if (response.status === 429) {
//           console.error('❌ Rate limit exceeded (429) при запросе домена');
//           setDomain(null);
//           return;
//         }
//         throw new Error('Failed to fetch DNS records');
//       }

//       const data = await response.json();

//       const domainFromRecords = data.records?.find(
//         (record: any) => record.nft_item_owner === hexAddress
//       )?.domain;

//       const domainFromAddressBook = Object.values(data.address_book as Record<string, { user_friendly: string; domain?: string }>)
//         .find((entry: { user_friendly: string; domain?: string }) => entry.user_friendly === address)?.domain;

//       const foundDomain = domainFromRecords || domainFromAddressBook || null;

//       if (foundDomain) {
//         console.log(`✅ Найден домен: ${foundDomain}`);
//         setDomain(foundDomain);
//       } else {
//         console.log('ℹ️ Домен не найден');
//         setDomain(null);
//       }
//     } catch (error) {
//       console.error('Error fetching domain:', error);
//       setDomain(null);
//     }
//   };

//   useEffect(() => {
//     const loadData = async () => {
//       if (!address) return;

//       try {

//         apiService.setNetwork(isTestnet);
//         // Если пользователя нет в контексте, подключаем
//         await connectWallet(address, domain || '');

//         // Загружаем домен и баланс последовательно с задержкой
//         console.log('🔄 Начинаем загрузку данных профиля...');

//         // Сначала домен
//         await fetchDomain();

//         // Задержка 500ms между запросами
//         await new Promise(resolve => setTimeout(resolve, 500));

//         // Затем баланс
//         await fetchBalanceSimple();

//         // Задержка перед загрузкой зон и субдоменов
//         await new Promise(resolve => setTimeout(resolve, 500));

//         // Загружаем зоны и субдомены параллельно
//         await Promise.all([
//           refreshZones(),
//           loadSubdomains()
//         ]);

//         console.log('✅ Все данные профиля загружены');

//       } catch (error) {
//         console.error('❌ Ошибка загрузки данных:', error);
//       }
//     };

//     loadData();
//   }, [address, isTestnet]); // Только адрес как зависимость

//   useEffect(() => {
//     if (!address) return;

//     // Обновляем баланс при монтировании
//     fetchBalanceSimple();

//     // Устанавливаем интервал для обновления баланса каждые 15 секунд (вместо 10)
//     const intervalId = setInterval(fetchBalanceSimple, 15000);

//     // Очистка интервала при размонтировании
//     return () => clearInterval(intervalId);
//   }, [address]);

//   // Отдельный эффект для обновления аукционов
//   useEffect(() => {
//     if (subdomains.length > 0) {
//       loadActiveAuctions();
//     }
//   }, [subdomains]);

//   // Отдельный эффект для обновления информации о зонах в субдоменах
//   useEffect(() => {
//     if (allZones.length > 0 && subdomains.length > 0) {
//       const updatedSubdomains = subdomains.map(subdomain => {
//         const zone = allZones.find(z => z.id === subdomain.zoneId);
//         return {
//           ...subdomain,
//           zone: zone || undefined
//         };
//       });
//       setSubdomains(updatedSubdomains);
//     }
//   }, [allZones]);

//   // ====== НОВОЕ: сброс индекса при смене таба или фильтров ======
//   useEffect(() => {
//     setSwipeIndex(0);
//   }, [activeTab, searchQuery, filters]);

//   // 8. Вспомогательная функция для форматирования баланса:
//   const formatBalance = (balance: string) => {
//     const num = parseFloat(balance);
//     if (num >= 1000) {
//       return `${(num / 1000).toFixed(1)}k `;
//     }
//     return `${balance} `;
//   };

//   // Функция для получения статуса зоны
//   const getZoneStatusInfo = (zone: any) => {
//     if ((zone as any).status) {
//   switch ((zone as any).status.toLowerCase()) {
//         case 'active':
//           return { status: 'Active', color: '#4caf50', description: 'Активная зона' };
//         case 'inactive':
//           return { status: 'Inactive', color: '#9ca3af', description: 'Неактивная зона' };
//         case 'ready':
//           return { status: 'Ready', color: '#ff9800', description: 'Готова к использованию' };
//       }
//     }
//     // Определяем тип зоны
//     const isProxy = zone.proxy === 1 || zone.proxy === 'Proxy' || zone.proxy === 'proxy' || zone.proxy === '1';
//     const isSbt = zone.proxy === 0 || zone.proxy === 'SBT' || zone.proxy === 'sbt' || zone.proxy === '0';

//     if (isProxy) {
//       // Для Proxy зон всегда "Infinity"
//       return { status: 'Infinity', color: '#000000ff', description: 'Бесконечная зона' };
//     }

//     if (isSbt) {
//       // Для SBT зон проверяем наличие collectionAddress
//       if (!zone.collectionAddress) {
//         return { status: 'inactive', color: '#9ca3af', description: 'Collection не настроен' };
//       }

//       // Проверяем количество субдоменов
//       if (zone.subdomainsAmount > 0) {
//         return { status: 'Active', color: '#4caf50', description: 'Субдомены созданы' };
//       }

//       return { status: 'Active', color: '#4caf50', description: 'Готова к использованию' };
//     }

//     return { status: 'Unknown', color: '#9ca3af', description: 'Неизвестный тип зоны' };
//   };

//   // Функция для получения статуса субдомена
//   const getSubdomainStatusInfo = (subdomain: Subdomain) => {
//     switch (subdomain.status) {
//       case 'active':
//         return { status: 'Active', color: '#4caf50', description: 'Активный' };
//       case 'inactive':
//         return { status: 'Inactive', color: '#9ca3af', description: 'Неактивный' };
//       case 'auction':
//         return { status: 'Auction', color: '#ff9800', description: 'На аукционе' };
//       case 'claimed':
//         return { status: 'Claimed', color: '#3b82f6', description: 'Получен' };
//       default:
//         return { status: 'Unknown', color: '#9ca3af', description: 'Неизвестный' };
//     }
//   };

//   // Получаем отфильтрованные и отсортированные данные
//   const getFilteredZones = () => {
//     const userZones = getUserZones;
//     return getFilteredData('zones', userZones, searchQuery, filters, sortBy);
//   };

//   const getFilteredSubdomains = () => {
//     return getFilteredData('subdomains', subdomains, searchQuery, filters, sortBy);
//   };

//   const getFilteredAuctions = () => {
//     return getFilteredData('auctions', activeAuctions, searchQuery, filters, sortBy);
//   };

//   // Функция для создания ссылки tonviewer с учетом тестовой сети
//   const createTonViewerLink = (addr: string) => {
//     const baseUrl = isTestnet ? 'https://testnet.tonviewer.com' : 'https://tonviewer.com';
//     return `${baseUrl}/${addr}`;
//   };

//   // Функция для обновления всех данных
//   const refreshAllData = async () => {
//     if (!address) return;

//     try {
//       console.log('🔄 Обновляем все данные...');
//       await Promise.all([
//         refreshUser(),
//         refreshZones(),
//         loadSubdomains()
//       ]);

//       console.log('✅ Все данные обновлены');
//     } catch (error) {
//       console.error('❌ Ошибка обновления данных:', error);
//     }
//   };

//   // Обновляем функцию getZoneTypeInfo для использования новой утилиты
//   // Функция для получения типа зоны с лейблом и цветом
//   const getZoneTypeInfo = (zone: Zone) => {
//     const zoneType = getZoneType(zone);

//     switch (zoneType) {
//       case 'proxy':
//         return {
//           type: 'proxy',
//           label: '🌐 Proxy',
//           color: '#4caf50',
//           description: 'Общая зона для всех пользователей'
//         };
//       case 'sbt':
//         return {
//           type: 'sbt',
//           label: '🔒 SBT',
//           color: '#3b82f6',
//           description: 'Персональная зона владельца'
//         };
//       default:
//         return {
//           type: 'unknown',
//           label: '❓ Unknown',
//           color: '#9ca3af',
//           description: 'Неизвестный тип зоны'
//         };
//     }
//   };

//   // Функция для получения зон пользователя (МЕМОИЗИРОВАННАЯ)
//   const getUserZones = useMemo(() => {
//     if (!address) return [];

//     // УБРАТЬ ВСЕ console.log ОТСЮДА!

//     // Для Proxy зон показываем только те, которые создал пользователь
//     const userProxyZones = allZones.filter(zone => {
//       const zoneType = getZoneType(zone);
//       const isProxy = zoneType === 'proxy';
//       const isUserZone = zone.owner === address;

//       return isProxy && isUserZone;
//     });

//     // Для SBT зон показываем только те, где owner === address
//     const userSbtZones = allZones.filter(zone => {
//       const zoneType = getZoneType(zone);
//       const isSbt = zoneType === 'sbt';
//       const isUserOwner = zone.owner === address;

//       return isSbt && isUserOwner;
//     });

//     return [...userProxyZones, ...userSbtZones];
//   }, [address, allZones]); // ← Ключевое: useMemo с зависимостями

//   // Обновить использование в рендере:

//   // Проверка, является ли субдомен SBT (нельзя продавать)
//   const isSbtSubdomain = (subdomain: Subdomain) => {
//     if (!subdomain.zone) return false;
//     const zoneType = getZoneType(subdomain.zone);
//     return zoneType === 'sbt';
//   };

//   const handleGoToAuction = (auctionName: string) => {
//     console.log('Перейти к аукциону:', auctionName);
//     if (typeof window !== 'undefined') {
//       window.location.href = `/#/add-subdomain`;
//     }
//   };

//   // Стили кнопок для карточек
//   const cardButtonStyle = {
//     background: isDark ? colors.gold : colors.blue,
//     color: isDark ? '#000' : '#fff',
//     border: 'none',
//     outline: 'none',
//     padding: '10px 10px',
//     borderRadius: '4px',
//     fontSize: '12px',
//     fontWeight: '600',
//     fontFamily: 'monospace',
//     textTransform: 'uppercase',
//     letterSpacing: '0.5px',
//     boxShadow: `0 0 4px ${colors.shadow}`,
//     transition: 'all 0.2s ease',
//     cursor: 'pointer',
//     position: 'relative' as const,
//     overflow: 'hidden',
//     textAlign: 'center' as const,
//     marginLeft: '4px',
//     flexShrink: 0,
//   };

//   const tabButtonStyle = (isActive: boolean) => ({
//     flex: 1,
//     padding: "10px 8px",
//     border: "none",
//     background: "none",
//     cursor: "pointer",
//     fontSize: "11px",
//     fontWeight: "600",
//     fontFamily: 'monospace',
//     color: isActive ? colors.cyberpunk : colors.text,
//     borderBottom: isActive ? `2px solid ${colors.cyberpunk}` : "none",
//     transition: "all 0.3s",
//     textTransform: 'uppercase',
//     letterSpacing: '0.5px'
//   });

//   // ====== НОВОЕ: стили для иконок переключателя вида ======
//   const viewToggleBaseStyle: React.CSSProperties = {
//     background: 'none',
//     border: `1px solid ${colors.border}`,
//     borderRadius: '4px',
//     color: colors.text,
//     cursor: 'pointer',
//     padding: '5px',
//     display: 'flex',
//     alignItems: 'center',
//     justifyContent: 'center',
//     fontSize: '14px',
//     transition: 'all 0.2s',
//     width: '28px',
//     height: '28px',
//   };

//   const viewToggleActiveStyle: React.CSSProperties = {
//     ...viewToggleBaseStyle,
//     background: colors.cyberpunk,
//     border: `1px solid ${colors.cyberpunk}`,
//     color: isDark ? '#000' : '#fff',
//   };

//   // ====== НОВОЕ: рендер-функции для карточек (используются и в list, и в swipe) ======
//   const renderZoneCard = (zone: Zone) => {
//     const zoneType = getZoneTypeInfo(zone);
//     const zoneStatus = getZoneStatusInfo(zone);
//     return (
//       <div
//         key={zone.id}
//         style={{
//           padding: "12px",
//           border: `1px solid ${colors.border}`,
//           borderRadius: "8px",
//           fontSize: "13px",
//           backgroundColor: colors.secondaryBg,
//           fontFamily: 'monospace',
//           position: 'relative' as const,
//         }}
//       >
//         <div
//           style={{
//             display: 'grid',
//             gridTemplateColumns: '1fr 1fr',
//             alignItems: "center",
//             marginBottom: "8px",
//             gap: '18px'
//           }}
//         >
//           <div
//             style={{
//               display: "flex",
//               flexDirection: 'column',
//               gap: 8,
//               alignItems: "flex-start",
//               justifyContent: 'flex-start',
//               flexWrap: 'wrap',
//               marginLeft: '12px'
//             }}
//           >
//             <div
//               style={{
//                 fontWeight: "600",
//                 color: colors.text,
//                 fontSize: "16px",
//                 wordBreak: 'break-word'
//               }}
//             >
//               .{zone.name}
//             </div>
//             <div className="labelWrapperRow" style={{display: 'flex', gap: '4px'}}>
//               <div
//                 style={{
//                   padding: "4px 8px",
//                   borderRadius: "4px",
//                   backgroundColor: zoneType.color,
//                   color: "white",
//                   fontSize: "11px",
//                   fontWeight: "600",
//                 }}
//               >
//                 {zoneType.label}
//               </div>
//               <div
//                 style={{
//                   padding: "4px 8px",
//                   borderRadius: "4px",
//                   backgroundColor: zoneStatus.color,
//                   color: "white",
//                   fontSize: "11px",
//                   fontWeight: "600",
//                 }}
//               >
//                 {zoneStatus.status}
//               </div>
//             </div>
//           </div>
//           <div style={{ display: 'flex', justifyContent: 'space-between', flexDirection: 'column' }}>
//             <div>
//               {zone.id && (
//                 <p
//                   style={{
//                     margin: "4px 0",
//                     color: colors.text,
//                     opacity: 0.7,
//                     fontSize: "11px",
//                   }}
//                 >
//                   ID: {zone.id}
//                 </p>
//               )}
//               <p
//                 style={{
//                   margin: "4px 0",
//                   color: colors.text,
//                   opacity: 0.7,
//                   fontSize: "11px",
//                 }}
//               >
//                 {t('created')}: {new Date(zone.createdAt).toLocaleDateString()}
//               </p>
//               <p
//                 style={{
//                   margin: "4px 0",
//                   color: colors.text,
//                   opacity: 0.7,
//                   fontSize: "11px",
//                 }}
//               >
//                 {t('subdomainsAmount')}: {zone.subdomainsAmount}
//               </p>
//               {zone.collectionAddress && (
//                 <p style={{ margin: "4px 0", color: colors.text, opacity: 0.7, fontSize: "11px" }}>
//                   {t('marketCollection')}: <a
//                     href={createTonViewerLink(zone.collectionAddress)}
//                     target="_blank"
//                     rel="noopener noreferrer"
//                     style={{ color: colors.link, textDecoration: 'none' }}
//                     onMouseOver={(e) => e.currentTarget.style.textDecoration = 'underline'}
//                     onMouseOut={(e) => e.currentTarget.style.textDecoration = 'none'}
//                   >
//                     {zone.collectionAddress.slice(0, 4)}...{zone.collectionAddress.slice(-4)}
//                   </a>
//                 </p>
//               )}
//             </div>
//           </div>
//         </div>

//         {zone.status !== 'inactive' && (
//           <div style={{
//             width: '100%',
//             display: 'grid',
//             gridTemplateColumns: '1fr 1fr',
//             marginTop: '12px',
//             gap: '12px'
//           }}>
//             <button
//               onClick={(e) => {
//                 e.stopPropagation();
//                 handleAddSubdomain();
//               }}
//               style={cardButtonStyle}
//               onMouseOver={(e) => {
//                 e.currentTarget.style.transform = "translateY(-1px)";
//                 e.currentTarget.style.boxShadow = `0 2px 8px ${colors.shadow}`;
//               }}
//               onMouseOut={(e) => {
//                 e.currentTarget.style.transform = "translateY(0)";
//                 e.currentTarget.style.boxShadow = `0 0 4px ${colors.shadow}`;
//               }}
//             >
//               {t('createSubdomain')}
//             </button>
//             <button
//               onClick={(e) => {
//                 e.stopPropagation();
//                 handleManage();
//               }}
//               style={cardButtonStyle}
//               onMouseOver={(e) => {
//                 e.currentTarget.style.transform = "translateY(-1px)";
//                 e.currentTarget.style.boxShadow = `0 2px 8px ${colors.shadow}`;
//               }}
//               onMouseOut={(e) => {
//                 e.currentTarget.style.transform = "translateY(0)";
//                 e.currentTarget.style.boxShadow = `0 0 4px ${colors.shadow}`;
//               }}
//             >
//               {t('manageDomain')}
//             </button>
//           </div>
//         )}
//       </div>
//     );
//   };

//   const renderSubdomainCard = (subdomain: Subdomain) => {
//     const statusInfo = getSubdomainStatusInfo(subdomain);
//     const isSbt = isSbtSubdomain(subdomain);
//     return (
//       <div
//         key={subdomain.id}
//         style={{
//           padding: "12px",
//           border: `1px solid ${colors.border}`,
//           borderRadius: "8px",
//           fontSize: "13px",
//           backgroundColor: colors.secondaryBg,
//           fontFamily: 'monospace',
//           position: 'relative' as const,
//         }}
//       >
//         <div
//           style={{
//             display: 'grid',
//             gridTemplateColumns: '1fr 1fr',
//             alignItems: "center",
//             marginBottom: "8px",
//             gap: '18px'
//           }}
//         >
//           <div
//             style={{
//               display: "flex",
//               flexDirection: 'column',
//               gap: 12,
//               alignItems: "flex-start",
//               marginLeft: '12px',
//               justifyContent: 'flex-start'
//             }}
//           >
//             <div
//               style={{
//                 fontWeight: "600",
//                 color: colors.text,
//                 fontSize: "16px",
//                 wordBreak: 'break-word'
//               }}
//             >
//               {subdomain.name}
//             </div>
//             <div className="labelWrapperRow" style={{display: 'flex', gap: '4px'}}>
//               {isSbt && (
//                 <div
//                   style={{
//                     padding: "4px 8px",
//                     borderRadius: "4px",
//                     backgroundColor: '#3b82f6',
//                     color: "white",
//                     fontSize: "11px",
//                     fontWeight: "600",
//                   }}
//                 >
//                   🔒 SBT
//                 </div>
//               )}
//               <div
//                 style={{
//                   padding: "4px 8px",
//                   borderRadius: "4px",
//                   backgroundColor: statusInfo.color,
//                   color: "white",
//                   fontSize: "11px",
//                   fontWeight: "600",
//                 }}
//               >
//                 {statusInfo.status}
//               </div>
//             </div>
//           </div>
//           <div style={{ display: 'flex', justifyContent: 'space-between' }}>
//             <div style={{ flex: 1 }}>
//               <p
//                 style={{
//                   margin: "4px 0",
//                   color: colors.text,
//                   opacity: 0.7,
//                   fontSize: "11px",
//                 }}
//               >
//                 {t('created')}: {new Date(subdomain.createdAt).toLocaleDateString()}
//               </p>
//               <p
//                 style={{
//                   margin: "4px 0",
//                   color: colors.text,
//                   opacity: 0.7,
//                   fontSize: "11px",
//                 }}
//               >
//                 {t('price')}: {(subdomain.mintPrice).toFixed(2)} <img
//                   src={TonLogo}
//                   alt="TON"
//                   style={{
//                     width: '16px',
//                     height: '16px'
//                   }}
//                 />
//               </p>
//               {subdomain.zoneId && (
//                 <p
//                   style={{
//                     margin: "4px 0",
//                     color: colors.text,
//                     opacity: 0.7,
//                     fontSize: "11px",
//                   }}
//                 >
//                   {t('zoneId')}: {subdomain.zoneId}
//                 </p>
//               )}
//               {subdomain.address && (
//                 <p style={{ margin: "4px 0", color: colors.text, opacity: 0.7, fontSize: "11px" }}>
//                   {t('address')}: <a
//                     href={createTonViewerLink(subdomain.address)}
//                     target="_blank"
//                     rel="noopener noreferrer"
//                     style={{ color: colors.link, textDecoration: 'none' }}
//                     onMouseOver={(e) => e.currentTarget.style.textDecoration = 'underline'}
//                     onMouseOut={(e) => e.currentTarget.style.textDecoration = 'none'}
//                   >
//                     {subdomain.address.slice(0, 4)}...{subdomain.address.slice(-4)}
//                   </a>
//                 </p>
//               )}
//               {subdomain.status === 'auction' && subdomain.lastBid && (
//                 <p
//                   style={{
//                     margin: "4px 0",
//                     color: colors.text,
//                     opacity: 0.7,
//                     fontSize: "11px",
//                   }}
//                 >
//                   {t('currentBid')}: <span style={{color: colors.cyberpunk, textDecoration: 'none'}}>{(subdomain.lastBid / 1_000_000_000).toFixed(2)} <img
//                     src={TonLogo}
//                     alt="TON"
//                     style={{
//                       width: '16px',
//                       height: '16px'
//                     }}
//                   /></span>
//                 </p>
//               )}
//             </div>
//           </div>
//         </div>

//         {subdomain.status === 'auction' && (
//           <div style={{
//             width: '100%',
//             display: 'grid',
//             gridTemplateColumns: '1fr 1fr',
//             marginTop: '12px',
//             gap: '12px'
//           }}>
//             <button
//               onClick={() => handleGoToAuction(subdomain.name)}
//               style={cardButtonStyle}
//               onMouseOver={(e) => {
//                 e.currentTarget.style.transform = "translateY(-1px)";
//                 e.currentTarget.style.boxShadow = `0 2px 8px ${colors.shadow}`;
//               }}
//               onMouseOut={(e) => {
//                 e.currentTarget.style.transform = "translateY(0)";
//                 e.currentTarget.style.boxShadow = `0 0 4px ${colors.shadow}`;
//               }}
//             >
//               {t('goTo')}
//             </button>
//           </div>
//         )}

//         {subdomain.status !== 'auction' && subdomain.status !== 'inactive' && (
//           <div style={{
//             width: '100%',
//             display: 'grid',
//             gridTemplateColumns: '1fr 1fr',
//             marginTop: '12px',
//             gap: '12px'
//           }}>
//             <button
//               onClick={(e) => {
//                 e.stopPropagation();
//                 handleManage();
//               }}
//               style={cardButtonStyle}
//               onMouseOver={(e) => {
//                 e.currentTarget.style.transform = "translateY(-1px)";
//                 e.currentTarget.style.boxShadow = `0 2px 8px ${colors.shadow}`;
//               }}
//               onMouseOut={(e) => {
//                 e.currentTarget.style.transform = "translateY(0)";
//                 e.currentTarget.style.boxShadow = `0 0 4px ${colors.shadow}`;
//               }}
//             >
//               {t('manage')}
//             </button>
//             {!isSbt && (
//               <button
//                 onClick={(e) => {
//                   e.stopPropagation();
//                   handleMarket();
//                 }}
//                 style={cardButtonStyle}
//                 onMouseOver={(e) => {
//                   e.currentTarget.style.transform = "translateY(-1px)";
//                   e.currentTarget.style.boxShadow = `0 2px 8px ${colors.shadow}`;
//                 }}
//                 onMouseOut={(e) => {
//                   e.currentTarget.style.transform = "translateY(0)";
//                   e.currentTarget.style.boxShadow = `0 0 4px ${colors.shadow}`;
//                 }}
//               >
//                 {t('sell')}
//               </button>
//             )}
//           </div>
//         )}
//       </div>
//     );
//   };

//   const renderAuctionCard = (auction: Auction, idx: number) => {
//     const endDate = new Date(auction.ends);
//     const now = new Date();
//     const isEnded = endDate < now;
//     const formatDate = (date: Date) => {
//       return date.toLocaleDateString('ru-RU', {
//         day: '2-digit',
//         month: '2-digit',
//         year: 'numeric',
//         hour: '2-digit',
//         minute: '2-digit'
//       });
//     };
//     return (
//       <div
//         key={idx}
//         style={{
//           padding: "12px",
//           border: `1px solid ${colors.border}`,
//           borderRadius: "8px",
//           fontSize: "13px",
//           backgroundColor: colors.secondaryBg,
//           fontFamily: 'monospace',
//           position: 'relative' as const,
//           minHeight: '140px'
//         }}
//       >
//         <div
//           style={{
//             display: "flex",
//             justifyContent: "space-between",
//             alignItems: "center",
//             marginBottom: "8px",
//           }}
//         >
//           <div
//             style={{
//               display: "flex",
//               gap: 12,
//               alignItems: "center",
//             }}
//           >
//             <div
//               style={{
//                 fontWeight: "600",
//                 color: colors.text,
//                 fontSize: "16px",
//               }}
//             >
//               {auction.name}
//             </div>
//             <div
//               style={{
//                 padding: "4px 8px",
//                 borderRadius: "4px",
//                 backgroundColor: colors.cyberpunk,
//                 color: isDark ? "black" : "white",
//                 fontSize: "11px",
//                 fontWeight: "600",
//               }}
//             >
//               {auction.bid}
//             </div>
//           </div>
//         </div>

//         <div style={{ display: 'flex', justifyContent: 'space-between' }}>
//           <div style={{ flex: 1 }}>
//             {(() => {
//               return (
//                 <p
//                   style={{
//                     margin: "4px 0",
//                     color: isEnded ? colors.text : colors.cyberpunk,
//                     opacity: 0.7,
//                     fontSize: "11px",
//                   }}
//                 >
//                   {isEnded ? `${t('ended')}` : `${t('ends')}`}: {formatDate(endDate)}
//                 </p>
//               );
//             })()}

//             {auction.lastBidder && (
//               <p
//                 style={{
//                   margin: "4px 0", color: colors.text, opacity: 0.7, fontSize: "11px"
//                 }}
//               >
//                 {t('bidder')}: <a
//                   href={createTonViewerLink(auction.lastBidder)}
//                   target="_blank"
//                   rel="noopener noreferrer"
//                   style={{ color: colors.link, textDecoration: 'none' }}
//                   onMouseOver={(e) => e.currentTarget.style.textDecoration = 'underline'}
//                   onMouseOut={(e) => e.currentTarget.style.textDecoration = 'none'}
//                 >
//                   {auction.lastBidder.slice(0, 6)}...
//                   {auction.lastBidder.slice(-4)}
//                 </a>
//               </p>
//             )}
//           </div>
//         </div>

//         {/* Кнопка в нижнем ряду слева */}
//         <div style={{
//           position: 'absolute' as const,
//           bottom: '12px',
//           left: '12px',
//           display: 'flex',
//           gap: '8px'
//         }}>
//           {checkAuctionTimerEnd(new Date(auction.ends)) ?
//             <button
//               onClick={() => handleGoToAuction(String(auction.subdomain?.zoneId ?? ""), auction.name.split(".")[0])}
//               style={cardButtonStyle}
//               onMouseOver={(e) => {
//                 e.currentTarget.style.transform = "translateY(-1px)";
//                 e.currentTarget.style.boxShadow = `0 2px 8px ${colors.shadow}`;
//               }}
//               onMouseOut={(e) => {
//                 e.currentTarget.style.transform = "translateY(0)";
//                 e.currentTarget.style.boxShadow = `0 0 4px ${colors.shadow}`;
//               }}
//             >
//               {t('take')}
//             </button>
//             :
//             <button
//               onClick={() => handleGoToAuction(String(auction.subdomain?.zoneId ?? ""), auction.name.split(".")[0])}
//               style={cardButtonStyle}
//               onMouseOver={(e) => {
//                 e.currentTarget.style.transform = "translateY(-1px)";
//                 e.currentTarget.style.boxShadow = `0 2px 8px ${colors.shadow}`;
//               }}
//               onMouseOut={(e) => {
//                 e.currentTarget.style.transform = "translateY(0)";
//                 e.currentTarget.style.boxShadow = `0 0 4px ${colors.shadow}`;
//               }}
//             >
//               {t('goTo')}
//             </button>
//           }
//         </div>
//       </div>
//     );
//   };

//   // ====== НОВОЕ: получение данных для swipe-режима ======
//   const getSwipeItems = (): { items: any[]; renderer: (item: any, idx: number) => JSX.Element } => {
//     if (activeTab === 'zones') return { items: getFilteredZones(), renderer: (item) => renderZoneCard(item) };
//     if (activeTab === 'subdomains') return { items: getFilteredSubdomains(), renderer: (item) => renderSubdomainCard(item) };
//     if (activeTab === 'auctions') return { items: getFilteredAuctions(), renderer: (item, idx) => renderAuctionCard(item, idx) };
//     return { items: [], renderer: () => <></> };
//   };

//   const { items: swipeItems, renderer: swipeRenderer } = getSwipeItems();

//   // ====================================================================
//   // RENDER
//   // ====================================================================
//   return (
//     <>
//       {!isExpanded && (
//         <div
//           onClick={() => setIsExpanded(true)}
//           style={{
//             position: "fixed",
//             bottom: "80px",
//             left: "20px",
//             width: "60px",
//             height: "60px",
//             borderRadius: "50%",
//             background: colors.primary,
//             boxShadow: `0 4px 12px ${colors.shadow}`,
//             cursor: "pointer",
//             display: "flex",
//             alignItems: "center",
//             justifyContent: "center",
//             zIndex: 998,
//             transition: "all 0.3s ease",
//           }}
//           onMouseOver={(e) => {
//             e.currentTarget.style.transform = "scale(1.1)";
//             e.currentTarget.style.boxShadow = `0 6px 20px ${colors.shadow}`;
//           }}
//           onMouseOut={(e) => {
//             e.currentTarget.style.transform = "scale(1)";
//             e.currentTarget.style.boxShadow = `0 4px 12px ${colors.shadow}`;
//           }}
//           title="Профиль"
//         >
//           <svg
//             width="32"
//             height="32"
//             viewBox="0 0 24 24"
//             fill="none"
//             stroke={isDark ? "black" : "white"}
//             strokeWidth="2"
//             strokeLinecap="round"
//             strokeLinejoin="round"
//           >
//             <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
//             <circle cx="12" cy="7" r="4"></circle>
//           </svg>
//         </div>
//       )}

//       <div
//         style={{
//           position: "fixed",
//           bottom: "20px",
//           left: isExpanded ? "15px" : "calc(15px - 420px)",
//           transition: "left 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)",
//           width: "min(400px, calc(100% - 30px))",
//           height: "100%",
//           minHeight: "200px",
//           maxHeight: "95vh",  // <--- УВЕЛИЧЕНО с 90vh
//           backgroundColor: colors.background,
//           borderRadius: "12px",
//           boxShadow: "0 5px 40px rgba(0, 0, 0, 0.2)",
//           zIndex: 999,
//           display: "flex",
//           flexDirection: "column",
//           overflow: "hidden",
//           border: `1px solid ${colors.border}`,
//         }}
//       >
//         {/* HEADER */}
//         <div
//           style={{
//             display: "flex",
//             justifyContent: "space-between",
//             alignItems: "center",
//             padding: "12px 12px",
//             background: colors.primary,
//             color: isDark ? "black" : "white",
//             borderBottom: `1px solid ${colors.border}`,
//           }}
//         >
//           <div>
//             <h3 style={{ margin: "0 0 4px 0", fontSize: "16px", fontFamily: 'monospace' }}>
//               👤 {t('profile')}
//             </h3>
//             <div className="addressModeRow" style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
//               <p style={{ margin: 0, fontSize: "12px", opacity: 0.9 }}>
//                 {address
//                   ? `${t('connected')}: ${address.slice(0, 6)}...${address.slice(-4)}`
//                   : t('connectWalletForHistory')}
//               </p>
//               {wallet && (
//                 <div style={{
//                   fontSize: '11px',
//                   fontWeight: '700',
//                   padding: '4px 8px',
//                   borderRadius: '6px',
//                   background: isTestnet ? '#f59e0b' : '#10b981',
//                   color: '#fff',
//                   display: 'flex',
//                   alignItems: 'center',
//                   gap: '4px',
//                   textTransform: 'uppercase',
//                   letterSpacing: '0.5px'
//                 }}>
//                   <span style={{ fontSize: '10px' }}>
//                     {isTestnet ? '🟡' : '🟢'}
//                   </span>
//                   <span>{isTestnet ? 'Testnet' : 'Mainnet'}</span>
//                 </div>
//               )}
//             </div>
//           </div>

//           <button
//             onClick={() => setIsExpanded(false)}
//             style={{
//               background: "none",
//               border: "none",
//               color: isDark ? "black" : "white",
//               fontSize: "24px",
//               cursor: "pointer",
//               padding: "0",
//               width: "32px",
//               height: "32px",
//               display: "flex",
//               alignItems: "center",
//               justifyContent: "center",
//               transition: "transform 0.2s",
//             }}
//             title="Закрыть"
//             onMouseOver={(e) =>
//               (e.currentTarget.style.transform = "scale(1.2)")
//             }
//             onMouseOut={(e) => (e.currentTarget.style.transform = "scale(1)")}
//           >
//             ✕
//           </button>
//         </div>

//         {/* CONTENT */}
//         <div
//           style={{
//             padding: "16px 16px",
//             display: "flex",
//             flexDirection: "column",
//             gap: "12px",
//             flex: 1,
//             minHeight: 0,
//             overflow: 'hidden'
//           }}
//         >
//           {/* user info */}
//           <div
//             style={{
//               display: "flex",
//               justifyContent: "space-between",
//               alignItems: "flex-start",
//               gap: "10px",
//             }}
//           >
//             <div
//               style={{
//                 display: "flex",
//                 alignItems: "center",
//                 justifyContent: 'flex-start',
//                 gap: "16px",
//                 flex: 1,
//               }}
//             >
//               <div
//                 style={{
//                   width: "50px",
//                   height: "50px",
//                   borderRadius: "50%",
//                   background: colors.primary,
//                   display: "flex",
//                   alignItems: "center",
//                   justifyContent: "center",
//                   boxShadow: `0 4px 12px ${colors.shadow}`,
//                 }}
//               >
//                 <svg
//                   width="33"
//                   height="33"
//                   viewBox="0 0 24 24"
//                   fill={isDark ? "black" : "white"}
//                   stroke={isDark ? "black" : "white"}
//                   strokeWidth="1.5"
//                   strokeLinecap="round"
//                   strokeLinejoin="round"
//                 >
//                   <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
//                   <circle cx="12" cy="7" r="4"></circle>
//                 </svg>
//               </div>
//               <div className="domainAndBalance" style={{display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center'}}>
//                 <p
//                   style={{
//                     margin: "0",
//                     fontSize: "16px",
//                     fontWeight: "600",
//                     color: colors.text,
//                     fontFamily: 'monospace'
//                   }}
//                 >
//                   {address
//                     ? `${domain || 'Connected'}`
//                     : ''}
//                 </p>
//                 <div className="amountWithLogo" style={{display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '4px'}}>
//                   <p
//                     style={{
//                       margin: "0",
//                       fontSize: "14px",
//                       fontWeight: "300",
//                       color: colors.text,
//                       fontFamily: 'monospace'
//                     }}
//                   >
//                     {address
//                       ? formatBalance(balance)
//                       : `${t('guest')}`}
//                   </p>
//                   {address ?  <img
//                     src={TonLogo}
//                     alt="TON"
//                     style={{
//                       width: '16px',
//                       height: '16px'
//                     }}
//                   /> : ''}
//                 </div>
//               </div>
//             </div>

//             <div
//               style={{
//                 display: "flex",
//                 flexDirection: "column",
//                 gap: "12px",
//                 flex: 1,
//                 alignItems: "center",
//               }}
//             >
//               <TonConnectButton />
//             </div>
//           </div>

//           {/* tabs & content */}
//           {address ? (
//             <>
//               <div
//                 style={{
//                   width: "100%",
//                   display: "flex",
//                   gap: "4px",
//                   borderBottom: `1px solid ${colors.border}`,
//                 }}
//               >
//                 <button
//                   onClick={() => setActiveTab("zones")}
//                   style={tabButtonStyle(activeTab === "zones")}
//                 >
//                   🌐 {t('zones')}
//                 </button>
//                 <button
//                   onClick={() => setActiveTab("subdomains")}
//                   style={tabButtonStyle(activeTab === "subdomains")}
//                 >
//                   🔗 {t('subdomains')}
//                 </button>
//                 <button
//                   onClick={() => setActiveTab("auctions")}
//                   style={tabButtonStyle(activeTab === "auctions")}
//                 >
//                   ⚡ {t('auctions')}
//                 </button>
//                 <button
//                   onClick={() => setActiveTab("info")}
//                   style={tabButtonStyle(activeTab === "info")}
//                 >
//                   ℹ️ {t('info')}
//                 </button>
//               </div>

//               {/* ====== НОВОЕ: ПАНЕЛЬ ИКОНОК ФИЛЬТР + ПЕРЕКЛЮЧАТЕЛЬ ВИДА (только не на info) ====== */}
//               {activeTab !== 'info' && (
//                 <div style={{
//                   display: 'flex',
//                   justifyContent: 'space-between',
//                   alignItems: 'center',
//                   padding: '0 4px',
//                   position: 'relative',
//                   zIndex: 100,
//                 }}>
//                   {/* Иконка фильтра с дропдауном */}
//                   <div style={{ position: 'relative' }}>
//                     <button
//                       onClick={() => setFiltersOpen(!filtersOpen)}
//                       title={t('filters') || 'Фильтры'}
//                       style={{
//                         background: filtersOpen ? `rgba(${isDark ? '255,215,0' : '59,130,246'}, 0.15)` : 'none',
//                         border: `1px solid ${filtersOpen ? colors.cyberpunk : colors.border}`,
//                         borderRadius: '6px',
//                         color: filtersOpen ? colors.cyberpunk : colors.text,
//                         cursor: 'pointer',
//                         padding: '6px 10px',
//                         display: 'flex',
//                         alignItems: 'center',
//                         gap: '6px',
//                         fontSize: '12px',
//                         fontFamily: 'monospace',
//                         transition: 'all 0.2s',
//                       }}
//                     >
//                       <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
//                         <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
//                       </svg>
//                       {t('filters') || 'Filter'}
//                     </button>

//                     {filtersOpen && (
//                       <>
//                         <div
//                           onClick={() => setFiltersOpen(false)}
//                           style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 997 }}
//                         />
//                         <div style={{
//                           position: 'absolute',
//                           top: '100%',
//                           left: 0,
//                           marginTop: '8px',
//                           zIndex: 998,
//                           width: '320px',
//                           maxWidth: 'calc(100vw - 80px)',
//                           background: colors.dropdownBg,
//                           border: `1px solid ${colors.dropdownBorder}`,
//                           borderRadius: '8px',
//                           boxShadow: `0 8px 30px ${colors.shadow}`,
//                           padding: '12px',
//                         }}>
//                           <SearchAndFilters
//                             searchQuery={searchQuery}
//                             setSearchQuery={setSearchQuery}
//                             filters={filters}
//                             setFilters={setFilters}
//                             sortBy={sortBy}
//                             setSortBy={setSortBy}
//                             activeTab={activeTab}
//                             colors={colors}
//                             isDark={isDark}
//                           />
//                         </div>
//                       </>
//                     )}
//                   </div>

//                   {/* Счётчик + переключатели вида */}
//                   <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
//                     <span style={{
//                       fontSize: '11px',
//                       color: colors.text,
//                       opacity: 0.7,
//                       fontFamily: 'monospace'
//                     }}>
//                       {activeTab === 'zones' && `${getFilteredZones().length}/${getUserZones.length}`}
//                       {activeTab === 'subdomains' && `${getFilteredSubdomains().length}/${subdomains.length}`}
//                       {activeTab === 'auctions' && `${getFilteredAuctions().length}/${activeAuctions.length}`}
//                     </span>

//                     {/* List view */}
//                     <button
//                       onClick={() => setCardView('list')}
//                       style={cardView === 'list' ? viewToggleActiveStyle : viewToggleBaseStyle}
//                       title={t('listView') || 'Список'}
//                     >
//                       <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
//                         <line x1="8" y1="6" x2="21" y2="6"></line>
//                         <line x1="8" y1="12" x2="21" y2="12"></line>
//                         <line x1="8" y1="18" x2="21" y2="18"></line>
//                         <line x1="3" y1="6" x2="3.01" y2="6"></line>
//                         <line x1="3" y1="12" x2="3.01" y2="12"></line>
//                         <line x1="3" y1="18" x2="3.01" y2="18"></line>
//                       </svg>
//                     </button>

//                     {/* Swipe view */}
//                     <button
//                       onClick={() => setCardView('swipe')}
//                       style={cardView === 'swipe' ? viewToggleActiveStyle : viewToggleBaseStyle}
//                       title={t('swipeView') || 'Лента'}
//                     >
//                       <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
//                         <rect x="2" y="4" width="20" height="16" rx="2"></rect>
//                         <polygon points="10 8 6 12 10 16"></polygon>
//                         <polygon points="14 8 18 12 14 16"></polygon>
//                       </svg>
//                     </button>
//                   </div>
//                 </div>
//               )}

//               {/* ====== LIST VIEW ====== */}
//               {cardView === 'list' && (
//                 <>
//                   {/* ЗОНЫ */}
//                   {activeTab === "zones" && (
//                     <div
//                       style={{
//                         display: "flex",
//                         flexDirection: "column",
//                         gap: "12px",
//                         overflowY: "auto",
//                         flex: 1,
//                         minHeight: 0,
//                         paddingRight: "6px",
//                       }}
//                     >
//                       {zonesLoading ? (
//                         <div style={{ textAlign: 'center', padding: '20px' }}>
//                           <p style={{ color: colors.text }}>{t('loadingZones')}...</p>
//                         </div>
//                       ) : zonesError ? (
//                         <div style={{ textAlign: 'center', padding: '20px', color: '#f87171' }}>
//                           <p>{t('error')}: {zonesError}</p>
//                         </div>
//                       ) : getFilteredZones().length === 0 ? (
//                         <div style={{ textAlign: 'center', padding: '20px', color: colors.text, opacity: 0.7 }}>
//                           <p>
//                             {searchQuery || filters.zoneLengths.length > 0
//                               ? `${t('noZonesMatchingFilters')}`
//                               : `${t('noZones')}`}
//                           </p>
//                           <button
//                             onClick={() => window.location.href = '#/create-collection'}
//                             style={{
//                               background: colors.primary,
//                               color: isDark ? '#000' : '#fff',
//                               border: 'none',
//                               outline: 'none',
//                               padding: '8px 16px',
//                               borderRadius: '6px',
//                               fontSize: '12px',
//                               fontWeight: '600',
//                               fontFamily: 'monospace',
//                               textTransform: 'uppercase',
//                               letterSpacing: '0.5px',
//                               boxShadow: `0 0 8px ${colors.shadow}`,
//                               transition: 'all 0.3s ease',
//                               cursor: 'pointer',
//                               marginTop: '10px'
//                             }}
//                           >
//                             {t('createFirstZone')}
//                           </button>
//                         </div>
//                       ) : (
//                         getFilteredZones().map((zone) => renderZoneCard(zone))
//                       )}
//                     </div>
//                   )}

//                   {/* СУБДОМЕНЫ */}
//                   {activeTab === "subdomains" && (
//                     <div
//                       style={{
//                         display: "flex",
//                         flexDirection: "column",
//                         gap: "12px",
//                         overflowY: "auto",
//                         flex: 1,
//                         minHeight: 0,
//                         paddingRight: "6px",
//                       }}
//                     >
//                       {subdomainsLoading ? (
//                         <div style={{ textAlign: 'center', padding: '20px' }}>
//                           <p style={{ color: colors.text }}>{t('loadingSubdomains')}...</p>
//                         </div>
//                       ) : subdomainsError ? (
//                         <div style={{ textAlign: 'center', padding: '20px', color: '#f87171' }}>
//                           <p>{t('error')}: {subdomainsError}</p>
//                         </div>
//                       ) : getFilteredSubdomains().length === 0 ? (
//                         <div style={{ textAlign: 'center', padding: '20px', color: colors.text, opacity: 0.7 }}>
//                           <p>
//                             {searchQuery || filters.zoneLengths.length > 0 || filters.subdomainLengths.length > 0
//                               ? `${t('noSubdomainsMatchingFilters')}`
//                               : `${t('noSubdomains')}`}
//                           </p>
//                           <button
//                             onClick={() => window.location.href = '#/add-subdomain'}
//                             style={{
//                               background: colors.primary,
//                               color: isDark ? '#000' : '#fff',
//                               border: 'none',
//                               outline: 'none',
//                               padding: '8px 16px',
//                               borderRadius: '6px',
//                               fontSize: '12px',
//                               fontWeight: '600',
//                               fontFamily: 'monospace',
//                               textTransform: 'uppercase',
//                               letterSpacing: '0.5px',
//                               boxShadow: `0 0 8px ${colors.shadow}`,
//                               transition: 'all 0.3s ease',
//                               cursor: 'pointer',
//                               marginTop: '10px'
//                             }}
//                           >
//                             {t('createFirstSubdomain')}
//                           </button>
//                         </div>
//                       ) : (
//                         getFilteredSubdomains().map((subdomain) => renderSubdomainCard(subdomain))
//                       )}
//                     </div>
//                   )}

//                   {/* АУКЦИОНЫ */}
//                   {activeTab === "auctions" && (
//                     <div
//                       style={{
//                         display: "flex",
//                         flexDirection: "column",
//                         gap: "12px",
//                         overflowY: "auto",
//                         flex: 1,
//                         minHeight: 0,
//                         paddingRight: "6px",
//                       }}
//                     >
//                       {auctionsLoading ? (
//                         <div style={{ textAlign: 'center', padding: '20px' }}>
//                           <p style={{ color: colors.text }}>{t('loadingAuctions')}...</p>
//                         </div>
//                       ) : getFilteredAuctions().length === 0 ? (
//                         <div style={{ textAlign: 'center', padding: '20px', color: colors.text, opacity: 0.7 }}>
//                           <p>
//                             {searchQuery
//                               ? `${t('noAuctionsMatchingFilters')}`
//                               : `${t('noAuctions')}` }
//                           </p>
//                           <button
//                             onClick={() => window.location.href = '/add-subdomain'}
//                             style={{
//                               background: colors.primary,
//                               color: isDark ? '#000' : '#fff',
//                               border: 'none',
//                               outline: 'none',
//                               padding: '8px 16px',
//                               borderRadius: '6px',
//                               fontSize: '12px',
//                               fontWeight: '600',
//                               fontFamily: 'monospace',
//                               textTransform: 'uppercase',
//                               letterSpacing: '0.5px',
//                               boxShadow: `0 0 8px ${colors.shadow}`,
//                               transition: 'all 0.3s ease',
//                               cursor: 'pointer',
//                               marginTop: '10px'
//                             }}
//                           >
//                             {t('createAuction')}
//                           </button>
//                         </div>
//                       ) : (
//                         getFilteredAuctions().map((auction, idx) => renderAuctionCard(auction, idx))
//                       )}
//                     </div>
//                   )}
//                 </>
//               )}

//               {/* ====== SWIPE VIEW (общий для zones/subdomains/auctions) ====== */}
//               {activeTab !== 'info' && cardView === 'swipe' && (
//                 <div style={{
//                   display: "flex",
//                   flexDirection: "column",
//                   alignItems: "center",
//                   flex: 1,
//                   minHeight: 0,
//                   overflow: 'hidden',
//                   position: 'relative',
//                 }}>
//                   {swipeItems.length === 0 ? (
//                     <div style={{ textAlign: 'center', padding: '20px', color: colors.text, opacity: 0.7, marginTop: '40px' }}>
//                       <p>{t('noItems') || 'Нет элементов для отображения'}</p>
//                     </div>
//                   ) : (
//                     <>
//                       <div style={{
//                         flex: 1,
//                         display: 'flex',
//                         alignItems: 'center',
//                         justifyContent: 'center',
//                         width: '100%',
//                         overflow: 'hidden',
//                         position: 'relative',
//                       }}>
//                         {/* Левая стрелка */}
//                         {swipeItems.length > 1 && (
//                           <button
//                             onClick={() => setSwipeIndex(prev => (prev - 1 + swipeItems.length) % swipeItems.length)}
//                             style={{
//                               position: 'absolute',
//                               left: 0,
//                               top: '50%',
//                               transform: 'translateY(-50%)',
//                               background: 'none',
//                               border: 'none',
//                               color: colors.cyberpunk,
//                               fontSize: '28px',
//                               cursor: 'pointer',
//                               zIndex: 10,
//                               padding: '8px',
//                             }}
//                             aria-label="Previous"
//                           >
//                             ◀
//                           </button>
//                         )}

//                         {/* Карточка */}
//                         <div style={{
//                           width: '90%',
//                           maxWidth: '340px',
//                           transition: 'transform 0.3s ease',
//                         }}>
//                           {swipeItems[swipeIndex] && swipeRenderer(swipeItems[swipeIndex], swipeIndex)}
//                         </div>

//                         {/* Правая стрелка */}
//                         {swipeItems.length > 1 && (
//                           <button
//                             onClick={() => setSwipeIndex(prev => (prev + 1) % swipeItems.length)}
//                             style={{
//                               position: 'absolute',
//                               right: 0,
//                               top: '50%',
//                               transform: 'translateY(-50%)',
//                               background: 'none',
//                               border: 'none',
//                               color: colors.cyberpunk,
//                               fontSize: '28px',
//                               cursor: 'pointer',
//                               zIndex: 10,
//                               padding: '8px',
//                             }}
//                             aria-label="Next"
//                           >
//                             ▶
//                           </button>
//                         )}
//                       </div>

//                       {/* Индикатор (точки) */}
//                       {swipeItems.length > 1 && (
//                         <div style={{ display: 'flex', gap: '6px', padding: '8px 0 4px' }}>
//                           {swipeItems.map((_, i) => (
//                             <div
//                               key={i}
//                               onClick={() => setSwipeIndex(i)}
//                               style={{
//                                 width: '8px',
//                                 height: '8px',
//                                 borderRadius: '50%',
//                                 background: i === swipeIndex ? colors.cyberpunk : colors.border,
//                                 cursor: 'pointer',
//                                 transition: 'background 0.2s',
//                               }}
//                             />
//                           ))}
//                         </div>
//                       )}
//                     </>
//                   )}
//                 </div>
//               )}

//               {/* INFO TAB */}
//               {activeTab === "info" && (
//                 <div className="scrollPartWrapper" style={{overflow: 'scroll', height: '100%'}}>
//                   <div>
//                     <p style={{ margin: "0 0 12px 0", fontSize: "13px", color: colors.text, fontWeight: "600", fontFamily: 'monospace' }}>
//                       📊 {t('statistics')}:
//                     </p>
//                     <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "13px", color: colors.text, opacity: 0.8, fontFamily: 'monospace' }}>

//                       {/* Основные счетчики */}
//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('totalZones')}:</span>
//                         <span style={{ fontWeight: "600", color: colors.cyberpunk }}>
//                           {user?.zones || 0}
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('proxyZones')}:</span>
//                         <span style={{ fontWeight: "600", color: '#4caf50' }}>
//                           {user?.proxyZones || 0}
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('sbtZones')}:</span>
//                         <span style={{ fontWeight: "600", color: '#3b82f6' }}>
//                           {user?.sbtZones || 0}
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('totalSubdomains')}:</span>
//                         <span style={{ fontWeight: "600", color: colors.cyberpunk }}>
//                           {user?.subdomains || 0}
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('proxySubdomains')}:</span>
//                         <span style={{ fontWeight: "600", color: '#4caf50' }}>
//                           {user?.proxySubdomains || 0}
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('sbtSubdomains')}:</span>
//                         <span style={{ fontWeight: "600", color: '#3b82f6' }}>
//                           {user?.sbtSubdomains || 0}
//                         </span>
//                       </div>

//                       {/* Активные аукционы */}
//                       <div style={{ display: "flex", justifyContent: "space-between", marginTop: '12px', paddingTop: '12px', borderTop: `1px solid ${colors.border}` }}>
//                         <span>{t('activeAuctions')}:</span>
//                         <span style={{ fontWeight: "600", color: colors.cyberpunk }}>
//                           {activeAuctions.length}
//                         </span>
//                       </div>

//                       {/* Оплаченные попытки */}
//                       <div style={{ display: "flex", justifyContent: "space-between", marginTop: '12px', paddingTop: '12px', borderTop: `1px solid ${colors.border}` }}>
//                         <span style={{ fontWeight: "600" }}>{t('totalPaidAttempts')}:</span>
//                         <span style={{ fontWeight: "600", color: colors.cyberpunk }}>
//                           {(() => {
//                             if (!user?.totalPaidAttempts) return 0;
//                             const attempts = user.totalPaidAttempts;
//                             const proxyTotal = Object.values(attempts.proxy || {}).reduce((a, b) => a + b, 0);
//                             const sbtTotal = Object.values(attempts.sbt || {}).reduce((a, b) => a + b, 0);
//                             return proxyTotal + sbtTotal;
//                           })()}
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('proxyPaidAttempts')}:</span>
//                         <span style={{ fontWeight: "600", color: '#4caf50' }}>
//                           {(() => {
//                             if (!user?.totalPaidAttempts) return 0;
//                             return Object.values(user.totalPaidAttempts.proxy || {}).reduce((a, b) => a + b, 0);
//                           })()}
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('sbtPaidAttempts')}:</span>
//                         <span style={{ fontWeight: "600", color: '#3b82f6' }}>
//                           {(() => {
//                             if (!user?.totalPaidAttempts) return 0;
//                             return Object.values(user.totalPaidAttempts.sbt || {}).reduce((a, b) => a + b, 0);
//                           })()}
//                         </span>
//                       </div>

//                       {/* Траты */}
//                       <div style={{ display: "flex", justifyContent: "space-between", marginTop: '12px', paddingTop: '12px', borderTop: `1px solid ${colors.border}` }}>
//                         <span style={{ fontWeight: "600" }}>{t('totalZoneSpending')}:</span>
//                         <span style={{ fontWeight: "600", color: colors.cyberpunk }}>
//                           {user?.totalZoneSpending?.toFixed(2) || '0.00'} <img
//                             src={TonLogo}
//                             alt="TON"
//                             style={{
//                               width: '16px',
//                               height: '16px'
//                             }}
//                           />
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('proxyZoneSpending')}:</span>
//                         <span style={{ fontWeight: "600", color: '#4caf50' }}>
//                           {user?.totalProxyZoneSpending?.toFixed(2) || '0.00'} <img
//                             src={TonLogo}
//                             alt="TON"
//                             style={{
//                               width: '16px',
//                               height: '16px'
//                             }}
//                           />
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('sbtZoneSpending')}:</span>
//                         <span style={{ fontWeight: "600", color: '#3b82f6' }}>
//                           {user?.totalSbtZoneSpending?.toFixed(2) || '0.00'} <img
//                             src={TonLogo}
//                             alt="TON"
//                             style={{
//                               width: '16px',
//                               height: '16px'
//                             }}
//                           />
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('totalSubdomainSpending')}:</span>
//                         <span style={{ fontWeight: "600", color: colors.cyberpunk }}>
//                           {user?.totalSubdomainSpending?.toFixed(2) || '0.00'} <img
//                             src={TonLogo}
//                             alt="TON"
//                             style={{
//                               width: '16px',
//                               height: '16px'
//                             }}
//                           />
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('proxySubdomainSpending')}:</span>
//                         <span style={{ fontWeight: "600", color: '#4caf50' }}>
//                           {user?.totalProxySubdomainSpending?.toFixed(2) || '0.00'} <img
//                             src={TonLogo}
//                             alt="TON"
//                             style={{
//                               width: '16px',
//                               height: '16px'
//                             }}
//                           />
//                         </span>
//                       </div>

//                       <div style={{ display: "flex", justifyContent: "space-between" }}>
//                         <span>{t('sbtSubdomainSpending')}:</span>
//                         <span style={{ fontWeight: "600", color: '#3b82f6' }}>
//                           {user?.totalSbtSubdomainSpending?.toFixed(2) || '0.00'} <img
//                             src={TonLogo}
//                             alt="TON"
//                             style={{
//                               width: '16px',
//                               height: '16px'
//                             }}
//                           />
//                         </span>
//                       </div>

//                       {/* Прибыль */}
//                       <div style={{ display: "flex", justifyContent: "space-between", marginTop: '12px', paddingTop: '12px', borderTop: `1px solid ${colors.border}` }}>
//                         <span style={{ fontWeight: "600" }}>{t('totalProfit')}:</span>
//                         <span style={{ fontWeight: "600", color: '#10b981' }}>
//                           {user?.totalProfit?.toFixed(2) || '0.00'} <img
//                             src={TonLogo}
//                             alt="TON"
//                             style={{
//                               width: '16px',
//                               height: '16px'
//                             }}
//                           />
//                         </span>
//                       </div>

//                       {/* Дата регистрации */}
//                       <div style={{ display: "flex", justifyContent: "space-between", marginTop: '12px', paddingTop: '12px', borderTop: `1px solid ${colors.border}` }}>
//                         <span>{t('registrationDate')}:</span>
//                         <span style={{ fontWeight: "600", color: colors.cyberpunk }}>
//                           {user?.registrationDate
//                             ? new Date(user.registrationDate).toLocaleDateString("ru-RU")
//                             : user?.createdAt
//                             ? new Date(user.createdAt).toLocaleDateString("ru-RU")
//                             : "-"}
//                         </span>
//                       </div>

//                       {/* Блок с оплаченными попытками */}
//                       <PaymentAttemptsSection
//                         address={address}
//                         colors={colors}
//                         isDark={isDark}
//                       />
//                     </div>
//                   </div>
//                 </div>
//               )}

//               <div
//                 style={{
//                   paddingTop: "12px",
//                   borderTop: `1px solid ${colors.border}`,
//                   fontSize: "11px",
//                   color: colors.text,
//                   opacity: 0.6,
//                   textAlign: "center",
//                   lineHeight: "1.5",
//                   fontFamily: 'monospace',
//                   display: "flex",
//                   flexDirection: "column",
//                   justifyContent: "end",
//                 }}
//               >
//                 <button
//                   onClick={refreshAllData}
//                   style={{
//                     background: 'none',
//                     border: 'none',
//                     color: colors.cyberpunk,
//                     cursor: 'pointer',
//                     fontSize: '12px',
//                     textDecoration: 'underline',
//                     fontFamily: 'monospace',
//                     marginTop: '5px',
//                     fontWeight: '900',
//                   }}
//                 >
//                   🔄 {t('refreshData')}
//                 </button>
//               </div>
//             </>
//           ) : (
//             <div
//               style={{
//                 padding: "20px",
//                 backgroundColor: colors.secondaryBg,
//                 borderRadius: "8px",
//                 textAlign: "center",
//               }}
//             >
//               <div style={{ fontSize: "48px", marginBottom: "12px" }}>🔐</div>
//               <p
//                 style={{
//                   margin: "0 0 8px 0",
//                   fontSize: "14px",
//                   fontWeight: "600",
//                   color: colors.text,
//                   fontFamily: 'monospace'
//                 }}
//               >
//                 {t('accessRestricted')}
//               </p>
//               <p
//                 style={{
//                   margin: "0",
//                   fontSize: "12px",
//                   color: colors.text,
//                   opacity: 0.7,
//                   lineHeight: "1.5",
//                 }}
//               >
//                 {t('connectWalletForHistory')}
//               </p>
//             </div>
//           )}
//         </div>
//       </div>

//       {isExpanded && (
//         <div
//           onClick={() => setIsExpanded(false)}
//           style={{
//             position: "fixed",
//             top: 0,
//             left: 0,
//             right: 0,
//             bottom: 0,
//             backgroundColor: "rgba(0,0,0,0.3)",
//             zIndex: 998,
//           }}
//         />
//       )}

//       <style>{`
//         :global(.ton-connect-button) {
//           width: 100%;
//           padding: 10px 12px !important;
//           background: ${colors.primary} !important;
//           border: none !important;
//           border-radius: 8px !important;
//           color: ${isDark ? 'black' : 'white'} !important;
//           font-weight: 600 !important;
//           font-size: 13px !important;
//           cursor: pointer !important;
//           transition: all 0.3s ease !important;
//           box-shadow: 0 4px 12px ${colors.shadow} !important;
//           font-family: monospace !important;
//           textTransform: uppercase !important;
//           letterSpacing: 0.5px !important;
//         }

//         :global(.ton-connect-button:hover) {
//           background: ${colors.accent} !important;
//           box-shadow: 0 6px 20px ${colors.shadow} !important;
//           transform: translateY(-2px) !important;
//         }

//         /* Стили для кнопок в карточках при наведении */
//         button[style*="background: linear-gradient"]:hover {
//           transform: translateY(-2px) !important;
//           box-shadow: 0 4px 12px ${colors.shadow} !important;
//           filter: brightness(1.1);
//         }

//         button[style*="background: linear-gradient"]:active {
//           transform: translateY(0) !important;
//           boxShadow: 0 2px 6px ${colors.shadow} !important;
//         }
//       `}</style>
//     </>
//   );
// };

// export default ProfileWidget;

// components/ProfileWidget/ProfileWidget.tsx
// ФИНАЛЬНАЯ ВЕРСИЯ: зоны/субдомены/аукционы — ончейн (через useBlockchainItems)
// Info-блок — бэкенд (useUser)
//
// ⚠️ Импорты useZones / apiService сохранены ради info-блока — НЕ УДАЛЯТЬ.

import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  useTonAddress,
  useTonWallet,
  useTonConnectUI,
  TonConnectButton,
} from "@tonconnect/ui-react";
import { retrieveLaunchParams } from "@telegram-apps/sdk-react";
import { useDispatch } from "react-redux";
import { AppDispatch } from "@/store/store";
import { setWalletRecord } from "@/store/dns/dnsRecordsSlice";
import { useTheme } from "@/contexts/ThemeContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useUser } from "@/contexts/UserContext";
import TonLogo from "@/components/Header/ton.svg";

import { fromNano } from "ton-core";

import SearchAndFilters from "@/components/SearchAndFilters/SearchAndFilters";
import {
  FilterState,
  ActiveStatusFilter,
  SortOption,
  Zone,
  Subdomain,
  Auction,
} from "@/types/profile-widget-filters.types";
import {
  getFilteredData,
  getZoneType,
} from "@/utils/profile-widget-filter.utils";

// ====== [NEW] БЛОКЧЕЙН-СЕРВИС ======
import { useBlockchainItems } from "@/services/blockchainItems/blockchain-items-context.tsx";
import {
  SimpleCollection,
  SimpleEnrichedItem,
  ItemType,
} from "@/services/blockchainItems/blockchain-items-types";
import { cleanZoneDisplayName, isZoneMarkedInactive, rememberZoneName, getRememberedZoneName } from "@/services/blockchainItems/blockchain-items-utils";
import { decodeDomainForDisplay } from "@/utils/domainPunycode";
import { getAuctionInfo } from "@/pages/AddSubdomainPage/flipTimer/getAuctionInfo";
import { getAuctionBidHistory } from "@/pages/AddSubdomainPage/flipTimer/getAuctionBidHistory";
import { mapWithConcurrency } from "@/utils/concurrency";
import { toncenterScanSemaphore } from "@/utils/toncenterScanSemaphore";
import { createAuctionUrl } from "@/utils/urlParams";
import { MiniAppLinks } from "@/utils/miniAppLinks";
import { tonDnsPreviewImage } from "@/store/nft/actions";
import { useBlockchainScanUi } from "@/hooks/useBlockchainLoadProgress";

// ====== [KEEP] БЭКЕНД ДЛЯ INFO-БЛОКА ======
// import { useZones } from "@/hooks/useZones";
import { apiService } from "@/services/api";
import PaymentAttemptsSection from "../PaymentAttemptsSection";
import { convertUserFriendlyToRaw, getZoneImageUrl, resolveDomainToWalletAddress } from "@/utils/tonUtils";
import { TransactionService } from "@/services/transactionService";
import { computeEscrowAddress, buildEscrowDeposit, buildTransferItem, buildTransferItems, buildSingleSaleDeployAndList, computeSingleSaleAddress, buildBulkSaleDeploy, buildBulkSaleListItems, computeBulkSaleAddress, MIN_SALE_PRICE_TON, BULK_SALE_MAX_ITEMS } from "@/services/payloadBuilder";
import { NETWORK_CONFIGS } from "@/services/blockchainItems/toncenter-api-config";
import { Address, Cell, toNano } from "@ton/core";

// Рамки теста — 1 час до self-refund покупателя, если площадка не
// отреагировала на заявку (см. Log.md 2026-09-22, перед продакшеном стоит
// увеличить).
const BENEFICIARY_ESCROW_TIMEOUT_SECONDS = 3600;
import { ScanProgressLoader } from "@/components/ScanProgressLoader";
import {
  resolveDomainNftAddress,
  fetchAllOwnerDnsText,
} from "@/services/ownerMetaService";
import { ShowSnackbar } from "@/components/ShowSnackbar";
import { LupaButton } from "@/components/LupaButton/LupaButton";
import { EscrowDeadlineBadge } from "@/components/EscrowDeadlineBadge";
import { MIN_ESCROW_DEPOSIT_TON } from "@/services/payloadBuilder";
import { ShareButton } from "@/components/ShareButton/ShareButton";
import { TutorialTooltip } from "@/components/Tutorial/TutorialTooltip";
import { useTutorial } from "@/contexts/TutorialContext";
import { OPEN_PROFILE_WIDGET_EVENT, CLOSE_PROFILE_WIDGET_EVENT } from "@/components/SearchWidget/SearchWidget";
import { hapticImpact } from "@/utils/haptics";

// ====================================================================
// КОНСТАНТЫ
// ====================================================================

const API_PAYLOAD_URL = import.meta.env.VITE_API_SC_PAYLOAD_URL || "";

// ====================================================================
// АДАПТЕР: SimpleCollection → Zone
// ====================================================================

/**
 * Превращает ончейн-коллекцию (SimpleCollection) в Zone для UI.
 * Тип (proxy/sbt) уже проставлен в col.type через getCollectionType по code_hash.
 * creator_address заполняется через getCollectionCreator в сервисе.
 * item_count — количество итемов (подсчитывается на стороне сервиса).
 */

// const collectionToZone = (col: SimpleCollection): Zone => {
//   const zoneName = (col.name || "")
//     .replace(" DNS Domains", "")
//     .replace(" Proxy Domains", "")
//     .toLowerCase();

//   return {
//     id: col.address.slice(0, 10),
//     name: zoneName.endsWith(".ton") ? zoneName : `${zoneName}.ton`,
//     address: col.address,
//     owner: col.creator_address || col.owner_address,
//     collectionAddress: col.address,
//     createdAt: col.lastUpdated || new Date().toISOString(),
//     subdomainsAmount: col.item_count || 0,
//     proxy: col.type === "proxy" ? 1 : 0,
//     status: "active",
//     image: col.metadata?.token_info?.[0]?.image || col.image,
//     description: col.metadata?.token_info?.[0]?.description || col.description,
//     zoneLength: zoneName.length,
//   } as any as Zone;
// };

const collectionToZone = (col: SimpleCollection): Zone => {
  const rawName = col.name || "";
  console.log(
    `🔍 collectionToZone: raw="${rawName}", address=${col.address.slice(0, 10)}`
  );

  let zoneName = cleanZoneDisplayName(rawName).toLowerCase();

  // Два РАЗНЫХ источника данных отдают два РАЗНЫХ вида "мусора" для ещё не
  // проиндексированной/только что пересозданной коллекции: бэкенд-кэш
  // (platformCacheClient.ts) отдаёт настоящую пустую строку, а прямой
  // конвертер с toncenter (convertToSimpleCollection в
  // blockchain-items-utils.ts) при пустых метаданных возвращает буквальный
  // литерал 'Без названия' — НЕПУСТУЮ строку, которая раньше не ловилась
  // проверкой на пустоту и вдобавок затирала уже сохранённое хорошее имя в
  // localStorage-кэше (см. rememberZoneName ниже). Оба случая считаем
  // "именем ещё нет" и не даём затереть remembered-кэш.
  const cleanedBase = zoneName.replace(/\.ton$/, "");
  const isPlaceholderName = !cleanedBase || cleanedBase === "без названия";

  // Свежесозданная/только что пересозданная коллекция иногда приходит с
  // toncenter с ещё не проиндексированными метаданными — раньше это давало
  // голое ".ton" в карточке (см. пересоздание SBT→Proxy на одном домене).
  // Настоящее имя уже известно СРАЗУ в момент деплоя (см. rememberZoneName
  // в CreateCollectionPage) и лежит в персистентном localStorage-кэше
  // независимо от toncenter — юзер не видит вообще никакого шва, пока
  // индексация не подтянется сама. Адрес как плейсхолдер — только самый
  // последний фолбэк, если даже локальной памяти об этой коллекции нет
  // (например, зона создана на другом устройстве/до этого фикса).
  if (isPlaceholderName) {
    // col.domain извлекается из collection_content.uri
    // (extractDomainAndZone/extractDomainFromUri) и доступен НЕЗАВИСИМО от
    // индексации toncenter и от того, на каком устройстве создавалась
    // зона — в отличие от remembered (localStorage, только это же
    // устройство/браузер). Проверено вживую на зоне EQDin7Zk...AUF6V4S
    // (is_indexed: false у toncenter) — col.domain уже отдавал "ator.ton",
    // а фолбэк раньше прыгал сразу на хеш адреса, не заглянув сюда.
    const remembered = getRememberedZoneName(col.address);
    zoneName = remembered
      ? remembered.toLowerCase()
      : col.domain
      ? col.domain.toLowerCase()
      : `${col.address.slice(-6).toLowerCase()}.ton`;
  } else {
    rememberZoneName(col.address, zoneName.endsWith(".ton") ? zoneName : `${zoneName}.ton`);
  }

  console.log(
    `   zoneName="${zoneName}", endsWith('.ton')=${zoneName.endsWith(".ton")}`
  );

  const finalName = zoneName.endsWith(".ton") ? zoneName : `${zoneName}.ton`;
  const isProxy = col.type === "proxy";

  return {
    id: col.address.slice(0, 10),
    name: finalName,
    address: col.address,
    owner: col.creator_address || col.owner_address,
    collectionAddress: col.address,
    createdAt: col.created_at || col.lastUpdated || new Date().toISOString(),
    subdomainsAmount: col.item_count || 0,
    proxy: isProxy ? 1 : 0,
    // Раньше всегда хардкожено "active" — теперь читает реальный маркер
    // "[INACTIVE]", который change_content дописывает в название коллекции
    // на настоящей деактивации (см. isZoneMarkedInactive, Log.md 2026-08-11).
    status: isZoneMarkedInactive(rawName) ? "inactive" : "active",
    // getZoneImageUrl строит URL детерминированно из имени+типа зоны (не
    // ждёт индексации toncenter-метаданных) — фолбэк на случай, если
    // col.metadata/col.image ещё пустые сразу после (пере)деплоя коллекции.
    image:
      col.metadata?.token_info?.[0]?.image ||
      col.image ||
      getZoneImageUrl({ name: finalName, proxy: isProxy ? 1 : 0 }),
    description: col.metadata?.token_info?.[0]?.description || col.description,
    zoneLength: zoneName.replace(/\.ton$/, "").length,
    siteResolves: col.siteResolves,
  } as any as Zone;
};

// ====================================================================
// АДАПТЕР: SimpleEnrichedItem → Subdomain
// ====================================================================

const enrichedItemToSubdomain = (item: SimpleEnrichedItem): Subdomain => {
  const subName = item.domain.split(".")[0] || "";

  return {
    id: item.address,
    name: item.domain,
    zoneId: item.zone,
    address: item.address,
    owner_address: item.owner_address,
    collectionAddress: item.collection_address,
    // item.created_at — реальное время минта (первая транзакция NFT-адреса),
    // известно не для всех итемов сразу (бэкфилл на кроулере идёт постепенно,
    // по одному новому айтему за проход — см. crawler.ts). Фолбэк на
    // lastUpdated только пока это не узнано, не как основной источник —
    // раньше тут всегда было lastUpdated, из-за чего дата создания "ползла"
    // на каждый проход кроулера и выглядела сегодняшней.
    createdAt: item.created_at || item.lastUpdated,
    status: item.on_sale ? "auction" : "active",
    mintPrice: 0,
    lastBid: undefined,
    lastBidder: undefined,
    auctionEndTime: undefined,
    type: item.type,
    metadata: item.metadata,
    subdomainLength: subName.length, // <-- NEW
    zoneLength: item.zone.replace(".ton", "").length, // <-- NEW
    siteResolves: item.siteResolves,
  } as any as Subdomain;
};

// ====================================================================
// СТАТИЧНЫЕ ТАБЛИЦЫ ЦЕН — для post-factum подсчёта трат в INFO-блоке.
// Значения синхронны с CreateCollectionPage.calculateZonePrice (зоны) и
// AddSubdomainPage.mapPrices/flat 0.5 TON (субдомены). Дубликат таблицы —
// уже устоявшийся в проекте паттерн (та же таблица продублирована и в
// PaymentAttemptsSection.tsx), общий модуль заводить не стали.
// ====================================================================

const ZONE_PRICE_PROXY: Record<number, number> = {
  4: 100,
  5: 50,
  6: 40,
  7: 30,
  8: 20,
};
const ZONE_PRICE_SBT: Record<number, number> = {
  4: 5,
  5: 2.5,
  6: 2,
  7: 1.5,
  8: 1,
};
const getZonePrice = (length: number, isProxy: boolean): number => {
  const table = isProxy ? ZONE_PRICE_PROXY : ZONE_PRICE_SBT;
  return table[length] ?? (isProxy ? 10 : 0.5);
};

// Аукционные proxy-субдомены: реальную цену продажи (последний бид) для уже
// заклейменного итема на чейне достать нельзя — get_auction_info отдаёт
// пустой/невалидный стек после клейма (см. AddSubdomainPage/getAuctionInfo.ts).
// Раз "моими" субдомены становятся только после клейма, живой лукап почти
// всегда провалится — считаем сразу по стартовой цене длины, без лишних
// сетевых запросов (это ещё и то самое "не тормозить процессы на старте").
const SUBDOMAIN_PRICE_PROXY: Record<number, number> = {
  1: 30,
  2: 20,
  3: 10,
  4: 5,
  5: 2.5,
  6: 1,
};
const SBT_SUBDOMAIN_PRICE = 0.5;
const getSubdomainPrice = (length: number, isProxy: boolean): number => {
  if (!isProxy) return SBT_SUBDOMAIN_PRICE;
  return SUBDOMAIN_PRICE_PROXY[length] ?? 0.5;
};

// "Прибыль" (доход с чужих ставок на proxy-зонах юзера) считается отдельно от
// profitStats — по истории транзакций (последний бид = выигрышный), не по
// статичной таблице. Локальный потолок этого конкретного скана — реальный
// кросс-компонентный лимит теперь toncenterScanSemaphore (см. импорт выше и
// AUCTION_CHECK_CONCURRENCY ниже) — делится с ActiveAuctions.tsx и вторым
// сканом этого же файла, а не бьёт в потолок ключа независимо от них.
const PROFIT_CHECK_CONCURRENCY = 10;

// ====================================================================
// ОНЧЕЙН-АУКЦИОНЫ
// ====================================================================

// Локальный потолок воркеров этого скана. get_auction_info — это 2
// последовательных v2-запроса на айтем; раньше цикл был последовательным
// (await в for-of) — на ~80 субдоменах давало ~27 сек. Реальный лимит на
// ВСЕ toncenter-сканы разом (этот + ActiveAuctions.tsx + PROFIT_CHECK выше)
// — toncenterScanSemaphore, см. Log.md 2026-09-04.
const AUCTION_CHECK_CONCURRENCY = 10;

const loadAuctionsFromBlockchain = async (
  subdomains: Subdomain[],
  isTestnet: boolean,
  currentUserAddress: string,
  onProgress?: (done: number, total: number, found: number) => void
): Promise<Auction[]> => {
  let foundSoFar = 0;
  const normalizedUser = currentUserAddress
    ? convertUserFriendlyToRaw(currentUserAddress)
    : "";

  const results = await mapWithConcurrency(
    subdomains,
    AUCTION_CHECK_CONCURRENCY,
    async (sub): Promise<Auction | null> => {
      try {
        const collectionAddress = (sub as any).collectionAddress as
          | string
          | undefined;
        if (!collectionAddress || !sub.name) return null;

        const subName = sub.name.split(".")[0];
        const info = await getAuctionInfo(
          subName,
          collectionAddress,
          isTestnet
        );

        if (!info) return null;

        // Истёкший, но ещё не заклейменный лот — показываем только если
        // текущий юзер и есть победитель (см. тот же принцип в
        // ActiveAuctions.tsx), иначе он больше не актуален ни для кого.
        if (!info.isActive) {
          const isMine =
            !!normalizedUser &&
            !!info.maxBidderOwner &&
            convertUserFriendlyToRaw(info.maxBidderOwner) === normalizedUser;
          if (!isMine) return null;
        }

        foundSoFar += 1;
        return {
          name: sub.name,
          bid: `${(Number(info.maxBid) / 1e9).toFixed(2)} TON`,
          ends: new Date(info.timestamp * 1000).toISOString(),
          lastBidder: info.maxBidderOwner || undefined,
          lastBid: Number(info.maxBid),
          subdomain: sub,
          isActive: info.isActive,
        };
      } catch {
        // не на аукционе — пропускаем
        return null;
      }
    },
    (done, total) => onProgress?.(done, total, foundSoFar),
    toncenterScanSemaphore
  );

  return results.filter((a): a is Auction => a !== null);
};

// ====================================================================
// URL КАРТИНКИ СУБДОМЕНА (swipe-режим)
// ====================================================================

/**
 * Формирует URL картинки субдомена для swipe-режима.
 * Тип определяем по полю type (ItemType), которое проставлено
 * через getItemType по code_hash.  Никаких догадок по URI.
 */
const getSubdomainImage = (subdomain: Subdomain): string | undefined => {
  if (!subdomain.name || !subdomain.zoneId) return undefined;

  // subdomain.zoneId — сырое имя коллекции с ончейна (row.zoneName из
  // краулера), по дизайну содержит суффикс вида "Worker DNS Domains" (см.
  // builder-api-master metadata-роуты) — голый .replace(".ton", "") его не
  // трогал, и грязная строка летела прямо в URL генерации картинки.
  const zoneName = cleanZoneDisplayName(String(subdomain.zoneId))
    .toLowerCase()
    .replace(/\.ton$/i, "");
  const subName = subdomain.name.split(".")[0];
  const itemType: ItemType = (subdomain as any).type || "proxy_subdomain";

  if (itemType === "sbt_subdomain") {
    return `${API_PAYLOAD_URL}/api/v1/sbt-subdomain/metadata/ton/${zoneName}/${subName}.png`;
  }
  return `${API_PAYLOAD_URL}/api/v1/subdomain/metadata/ton/${zoneName}/${subName}.png`;
};

// ====================================================================
// КОМПОНЕНТ
// ====================================================================

const ProfileWidget: React.FC = () => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  // SearchWidget не имеет прямого доступа к этому стейту (свой, локальный) —
  // просит открыть виджет профиля через событие вместо контекста/redux.
  useEffect(() => {
    const handler = () => setIsExpanded(true);
    window.addEventListener(OPEN_PROFILE_WIDGET_EVENT, handler);
    return () => window.removeEventListener(OPEN_PROFILE_WIDGET_EVENT, handler);
  }, []);

  // Обратное — см. CLOSE_PROFILE_WIDGET_EVENT: компоненты, живущие внутри
  // развёрнутой панели (LupaButton на карточках зон/субдоменов), но
  // навигирующие на другую страницу, просят панель закрыться, иначе она
  // (zIndex 999) остаётся поверх новой страницы.
  useEffect(() => {
    const handler = () => setIsExpanded(false);
    window.addEventListener(CLOSE_PROFILE_WIDGET_EVENT, handler);
    return () => window.removeEventListener(CLOSE_PROFILE_WIDGET_EVENT, handler);
  }, []);

  const wallet = useTonWallet();
  const address = useTonAddress();
  const isTestnet = wallet?.account?.chain === "-3";
  const [tonConnectUI] = useTonConnectUI();
  const dispatch = useDispatch<AppDispatch>();

  const [snackbar, setSnackbar] = useState<React.ReactElement | null>(null);
  const showSnackbar = (
    message: string,
    type: "success" | "error" = "success"
  ) => {
    setSnackbar(
      <ShowSnackbar
        message={message}
        type={type}
        onClose={() => setSnackbar(null)}
      />
    );
  };

  const { currentTheme } = useTheme();
  const isDark = currentTheme === "dark";
  const { t } = useLanguage();

  // ====== [KEEP] Бэкенд-хуки (для info-блока) ======
  const { user, refreshUser, connectWallet } = useUser();
  // const {
  //   allZones,
  //   loading: zonesLoading,
  //   error: zonesError,
  //   refreshZones,
  // } = useZones();

  // ====== [NEW] Блокчейн-хук ======
  const {
    proxyCollections,
    sbtCollections,
    proxySubdomains: allProxySubdomains,
    sbtSubdomains: allSBTSubdomains,
    userProxySubdomains,
    userSBTSubdomains,
    loadAllData,
    ensureData,
    isLoading: blockchainLoading,
    error: blockchainError,
  } = useBlockchainItems();

  // Живой прогресс первичной загрузки (коллекции -> итемы), см. loading-progress-bus.ts.
  const blockchainScanUi = useBlockchainScanUi();

  // UI state
  const [domain, setDomain] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    "zones" | "subdomains" | "auctions" | "info"
  >("zones");
  const [activeAuctions, setActiveAuctions] = useState<Auction[]>([]);
  const [auctionsLoading, setAuctionsLoading] = useState<boolean>(false);
  const [auctionsScanProgress, setAuctionsScanProgress] = useState<{
    done: number;
    total: number;
    found: number;
  }>({ done: 0, total: 0, found: 0 });
  const [subdomains, setSubdomains] = useState<Subdomain[]>([]);
  const [_subdomainsLoading, setSubdomainsLoading] = useState<boolean>(false);
  const [_subdomainsError, setSubdomainsError] = useState<string | null>(null);
  const [balance, setBalance] = useState<string>("0");

  // Фильтры
  const [searchQuery, setSearchQuery] = useState<string>("");
  // activeStatuses ("Активные/Неактивные") персистится в localStorage — тот
  // же паттерн, что и SBT_MANUAL_INACTIVE_KEY выше. Без этого выбор фильтра
  // слетал на каждый ремаунт ProfileWidget (переключение вкладок и т.п.),
  // юзер жаловался, что список каждый раз грузится заново без фильтра.
  // Остальные поля FilterState намеренно не персистятся — жалоба была
  // только про этот фильтр.
  const ACTIVE_STATUS_FILTER_KEY = "subdom_profile_active_status_filter";
  const loadActiveStatuses = (): ActiveStatusFilter[] => {
    try {
      const raw = localStorage.getItem(ACTIVE_STATUS_FILTER_KEY);
      return raw ? (JSON.parse(raw) as ActiveStatusFilter[]) : [];
    } catch {
      return [];
    }
  };
  const [filters, setFilters] = useState<FilterState>(() => ({
    zoneLengths: [],
    subdomainLengths: [],
    auctionStatuses: [],
    zoneTypes: [],
    activeStatuses: loadActiveStatuses(),
  }));
  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_STATUS_FILTER_KEY, JSON.stringify(filters.activeStatuses));
    } catch {
      // localStorage недоступен (приватный режим и т.п.) — фильтр просто не переживёт ремаунт
    }
  }, [filters.activeStatuses]);
  const [sortBy, setSortBy] = useState<SortOption>("name_asc");
  const PROFILE_PAGE_SIZE = 10;
  const [listPage, setListPage] = useState<number>(0);
  const [filtersOpen, setFiltersOpen] = useState<boolean>(false);
  // Дропдаун фильтров раньше жил как обычный position:absolute ребёнок внутри
  // прокручиваемой панели виджета (className="scrollPartWrapper", overflow:
  // scroll) — обрезался её границами и/или уезжал за левый край экрана на
  // узких мобильных вьюпортах (та же причина, что уже чинили в LupaButton —
  // см. комментарий там). Портал в document.body + fixed-позиция с клампом
  // по viewport, тот же паттерн.
  const filtersButtonRef = useRef<HTMLDivElement>(null);
  const [filtersDropdownPos, setFiltersDropdownPos] = useState<{ top: number; left: number } | null>(null);
  const [cardView, setCardView] = useState<"list" | "swipe">("list");
  const [swipeIndex, setSwipeIndex] = useState<number>(0);

  // Цвета темы
  const themeColors = {
    light: {
      primary: "linear-gradient(135deg, #3B82F6 0%, #60A5FA 100%)",
      accent: "#3B82F6",
      background: "#FFFFFF",
      text: "#1F2937",
      border: "#E5E7EB",
      secondaryBg: "#F9FAFB",
      shadow: "rgba(59, 130, 246, 0.4)",
      cyberpunk: "#3B82F6",
      gold: "#FFD700",
      blue: "#3B82F6",
      link: "#3B82F6",
      inputBg: "#FFFFFF",
      inputBorder: "#D1D5DB",
      inputText: "#1F2937",
      dropdownBg: "#FFFFFF",
      dropdownBorder: "#E5E7EB",
    },
    dark: {
      primary: "linear-gradient(135deg, #FFD700 0%, #FFA500 100%)",
      accent: "#FFD700",
      background: "#121212",
      text: "#E5E5E5",
      border: "#333333",
      secondaryBg: "#1A1A1A",
      shadow: "rgba(255, 215, 0, 0.4)",
      cyberpunk: "#FFD700",
      gold: "#FFD700",
      blue: "#00FFFF",
      link: "#00FFFF",
      inputBg: "#1A1A1A",
      inputBorder: "#444444",
      inputText: "#E5E5E5",
      dropdownBg: "#1A1A1A",
      dropdownBorder: "#444444",
    },
  };
  const colors = themeColors[isDark ? "dark" : "light"];

  // ====== [KEEP] СУЩЕСТВУЮЩИЕ УТИЛИТЫ (без изменений) ======

  const checkAuctionTimerEnd = (time: Date) => new Date() <= time;

  const fetchBalanceSimple = async () => {
    if (!address) {
      setBalance("0");
      return;
    }
    try {
      const apiBase = import.meta.env.VITE_API_BASE_URL || '';
      const network = isTestnet ? 'testnet' : 'mainnet';
      const baseUrl = `${apiBase}/api/toncenter-proxy/${network}/api/v3/addressInformation`;
      const url = new URL(baseUrl, window.location.origin);
      url.searchParams.append("address", address);
      url.searchParams.append("use_v2", "true");
      const response = await fetch(url.toString());
      if (!response.ok) {
        setBalance("0");
        return;
      }
      const data = await response.json();
      if (data?.balance) {
        setBalance(parseFloat(fromNano(data.balance)).toFixed(2));
      } else {
        setBalance("0");
      }
    } catch {
      setBalance("0");
    }
  };

  // Все переходы внутри виджета шли через window.location.href — в Safari
  // такое присвоение иногда триггерит полную перезагрузку документа даже
  // при смене только hash-части, что рвёт TonConnect-сессию и сбрасывает
  // Redux/кэш ончейн-данных на каждый клик. navigateHash делает то же самое
  // через SPA-роутер (без reload); принимает готовые hash-URL вида "/#/..."
  // (тот же формат, что возвращает createAuctionUrl) и режет префикс "/#".
  const navigate = useNavigate();
  const navigateHash = (hashUrl: string) => navigate(hashUrl.replace(/^\/?#/, ""));
  const tutorial = useTutorial();
  // profile_saved теперь блок 3 (после domain_answered/zone_selected/
  // subdomain_created) — реордер обучалки, см. TutorialContext.tsx.
  const tutorialStep1Active =
    tutorial.active &&
    tutorial.isStepDone('domain_answered') &&
    tutorial.isStepDone('zone_selected') &&
    tutorial.isStepDone('subdomain_created') &&
    !tutorial.isStepDone('profile_saved');

  // Блок 5 обучалки: тур по 4 вкладкам (индексы 0-3) + финальная подсказка
  // про чат (индекс 4) — на последнем шаге "Далее" закрывает блок и
  // resumeStep() увидит все TUTORIAL_STEPS пройденными и выдаст награду.
  const tutorialBlock5Active =
    tutorial.active && tutorial.isStepDone('catalog_focused') && !tutorial.isStepDone('profile_tabs_toured');
  const [tutorialTourStep, setTutorialTourStep] = useState(0);
  const TUTORIAL_TAB_ORDER: Array<'zones' | 'subdomains' | 'auctions' | 'info'> = ['zones', 'subdomains', 'auctions', 'info'];

  // ProfileWidget персистентный (не размонтируется при смене аккаунта) —
  // без этого сброса локальный индекс суб-тура "вкладки профиля" переживал
  // переключение кошелька и стартовал новый тур не с первой вкладки.
  useEffect(() => {
    setTutorialTourStep(0);
  }, [address]);

  useEffect(() => {
    if (tutorialBlock5Active && tutorialTourStep < TUTORIAL_TAB_ORDER.length) {
      setActiveTab(TUTORIAL_TAB_ORDER[tutorialTourStep]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tutorialBlock5Active, tutorialTourStep]);

  const handleTutorialTourNext = async () => {
    if (tutorialTourStep < TUTORIAL_TAB_ORDER.length) {
      setTutorialTourStep((i) => i + 1);
    } else {
      await tutorial.recordStep('profile_tabs_toured');
      tutorial.resumeStep();
      setTutorialTourStep(0);
    }
  };

  // zoneName передаём с карточки конкретной зоны — сразу открывает
  // add-subdomain с этой зоной предвыбранной (см. selectZoneFromParams в
  // AddSubdomainPage.tsx), а не пустую форму без параметров.
  const handleAddSubdomain = (zoneName?: string) => {
    setIsExpanded(false);
    setTimeout(() => {
      navigateHash(zoneName ? createAuctionUrl({ zone: zoneName }) : `/#/add-subdomain`);
    }, 300);
  };
  // address передаём с карточки конкретного домена/субдомена — сразу
  // открывает ManageDomainPage с этим адресом подставленным в поле "Other"
  // и автопроверкой (см. ЭФФЕКТ 3 в ManageDomainPage.tsx), а не пустую форму.
  const handleManage = (address?: string) => {
    setIsExpanded(false);
    setTimeout(() => {
      navigateHash(
        address ? `/#/manage?address=${encodeURIComponent(address)}` : `/#/manage`
      );
    }, 300);
  };
  const handleMarket = () => {
    setIsExpanded(false);
    setTimeout(() => {
      navigateHash(`/#/market`);
    }, 300);
  };
  // domainName/address передаём с карточки конкретной зоны/субдомена —
  // открывает AvatarSecretPage сразу с этим доменом, без ручного ввода/поиска.
  // address в приоритете: resolveDomainNftAddress бьёт в tonapi.io/v2/dns/,
  // который знает только корневые .ton-домены — субдомены там не резолвятся
  // вообще, поэтому для них резолв по имени всегда падал в "домен не найден".
  // Когда адрес уже известен (с карточки), резолвим напрямую по нему, в обход
  // tonapi.
  const handleOpenAvatarSecret = (domainName?: string, address?: string) => {
    setIsExpanded(false);
    setTimeout(() => {
      const params = new URLSearchParams();
      if (address) params.set("address", address);
      if (domainName) params.set("domain", domainName);
      const query = params.toString();
      navigateHash(query ? `/#/avatar-secret?${query}` : `/#/avatar-secret`);
    }, 300);
  };
  // domainName передаём с карточки конкретной зоны/субдомена — сразу
  // подставляет имя в поле привязки bagID на CreateTorrentPage (см. эффект
  // чтения query-параметра там), а не пустую форму.
  const handleCreateTorrent = (domainName?: string) => {
    setIsExpanded(false);
    setTimeout(() => {
      navigateHash(
        domainName ? `/#/create-torrent?domain=${encodeURIComponent(domainName)}` : `/#/create-torrent`
      );
    }, 300);
  };
  // subdomain.zoneId — вопреки названию, это НЕ идентификатор, а сырое имя
  // коллекции с ончейна с суффиксом вида "Materials DNS Domains" (см. тот же
  // паттерн в getSubdomainImage выше) — если сунуть его прямо в zone-параметр
  // диплинка, AddSubdomainPage не находит такую зону в списке (там зоны
  // хранятся под чистым "materials.ton"), select остаётся пустым и вылетает
  // "Зона не найдена". Раньше это не заметили, потому что handleGoToAuction
  // звали именно так почти везде без очистки.
  const cleanZoneId = (zoneId: string): string => {
    // Формат должен точь-в-точь совпадать с allZones[].name — тот всегда
    // заканчивается на ".ton" (см. collectionToZone в AddSubdomainPage.tsx),
    // а не наоборот, как было тут раньше — отрезание .ton вместо
    // дописывания ломало ровно тот же select точно так же, только с другим
    // текстом ошибки ("materials" вместо "Materials DNS Domains").
    const cleaned = cleanZoneDisplayName(zoneId).toLowerCase();
    return cleaned.endsWith(".ton") ? cleaned : `${cleaned}.ton`;
  };
  const handleGoToAuction = (zoneName: string, subdomainName: string) => {
    if (typeof window === "undefined") return;
    // Та же схема, что и переход "Перейти" из ActiveAuctions в AddSubdomainPage:
    // зона/субдомен уходят в URL, страница сама подхватывает их на маунте
    // (см. getAuctionParamsFromUrl в AddSubdomainPage.tsx) и сразу проверяет итем.
    setIsExpanded(false);
    setTimeout(() => {
      navigateHash(createAuctionUrl({ zone: zoneName, subdomain: subdomainName }));
    }, 300);
  };

  // isStale — гейт от гонки между перекрывающимися вызовами (address/isTestnet
  // меняются быстрее, чем успевает отработать предыдущий fetch): без него более
  // медленный старый запрос мог применить свой результат (в т.ч. null) поверх
  // уже актуального, только что записанного domain, и профиль на секунду
  // показывал "нет данных", хотя домен на самом деле уже был найден.
  // Возвращает резолвнутый домен напрямую (не только пишет в state) — так
  // вызывающий код (основной эффект загрузки ниже) может использовать
  // реальное значение сразу же, не читая обратно ещё не применившийся
  // state сразу после setDomain (React batching).
  const fetchDomain = async (isStale?: () => boolean): Promise<string | null> => {
    if (!wallet || !address) return null;
    try {
      const hexAddress = wallet.account.address;
      const apiBase = import.meta.env.VITE_API_BASE_URL || '';
      const network = isTestnet ? 'testnet' : 'mainnet';
      const url = new URL(`${apiBase}/api/toncenter-proxy/${network}/api/v3/dns/records`, window.location.origin);
      url.searchParams.append("wallet", hexAddress);
      url.searchParams.append("limit", "100");
      url.searchParams.append("offset", "0");
      const response = await fetch(url.toString());
      if (isStale?.()) return null;
      if (!response.ok) {
        setDomain(null);
        return null;
      }
      const data = await response.json();
      if (isStale?.()) return null;
      const domainFromRecords = data.records?.find(
        (record: any) => record.nft_item_owner === hexAddress
      )?.domain;
      const domainFromAddressBook = Object.values(
        data.address_book as Record<
          string,
          { user_friendly: string; domain?: string }
        >
      ).find((entry: any) => entry.user_friendly === address)?.domain;
      const resolved = domainFromRecords || domainFromAddressBook || null;
      setDomain(resolved);
      return resolved;
    } catch {
      if (!isStale?.()) setDomain(null);
      return null;
    }
  };

  // ====== ПРИВЯЗКА АДРЕСА КОШЕЛЬКА К ДОМЕНУ (шаг 1 подсказки настройки) ======
  // Юзер жмёт "Привязать адрес" → вводит свой домен/субдомен → мы резолвим
  // его в NFT-адрес и шлём ту же транзакцию смены wallet DNS-записи, что и
  // handleSaveWalletAddress в ManageDomainPage. Свой адрес кошелька не
  // спрашиваем — он уже известен (address). После успеха — fetchDomain()
  // заново: domain обновится и тот же useEffect [domain,...] выше сам
  // подтянет аватар/описание, если они уже были записаны на этот домен
  // раньше (например через ton_site_builder_bot) — юзер увидит картинку
  // сразу же, без перезахода.
  const [showLinkAddressForm, setShowLinkAddressForm] = useState(false);
  const [linkDomainInput, setLinkDomainInput] = useState("");
  const [linkAddressInProgress, setLinkAddressInProgress] = useState(false);

  const handleLinkAddress = async () => {
    const domainLabel = linkDomainInput.trim().replace(/^\./, "");
    if (!domainLabel) {
      showSnackbar(t("addressPlaceholder") || "Введите домен", "error");
      return;
    }
    if (!address || !tonConnectUI) {
      showSnackbar(t("walletNotConnected") || "Кошелёк не подключён", "error");
      return;
    }

    setLinkAddressInProgress(true);
    try {
      const resolved = await resolveDomainNftAddress(domainLabel, isTestnet);
      if (!resolved?.nftAddress) {
        showSnackbar(t("zoneToggleNoCollectionAddress") || "Не удалось найти этот домен", "error");
        return;
      }

      const result = await dispatch(
        setWalletRecord({
          dnsItemAddress: resolved.nftAddress,
          userWalletAddress: address,
          tonConnectUI,
          isTestnet,
        })
      );

      if (setWalletRecord.fulfilled.match(result)) {
        showSnackbar(t("proxyDeployedSuccessfully") || "Адрес привязан", "success");
        setShowLinkAddressForm(false);
        setLinkDomainInput("");
        await fetchDomain();
      } else {
        showSnackbar(String(result.payload || t("transactionNotConfirmed") || "Ошибка транзакции"), "error");
      }
    } catch (error: any) {
      showSnackbar(error?.message || t("zoneToggleError") || "Ошибка транзакции", "error");
    } finally {
      setLinkAddressInProgress(false);
    }
  };

  const formatBalance = (bal: string) => {
    const num = parseFloat(bal);
    return num >= 1000 ? `${(num / 1000).toFixed(1)}k ` : `${bal} `;
  };

  const createTonViewerLink = (addr: string) => {
    const baseUrl = isTestnet
      ? "https://testnet.tonviewer.com"
      : "https://tonviewer.com";
    return `${baseUrl}/${addr}`;
  };

  // ====== [NEW] ЗОНЫ ПОЛЬЗОВАТЕЛЯ — ИЗ БЛОКЧЕЙНА ======

  // const getUserZones = useMemo((): Zone[] => {
  //   if (!address) return [];

  //   const proxyZones = proxyCollections
  //     .filter((col) => (col.creator_address || col.owner_address) === address)
  //     .map((col) => collectionToZone(col));

  //   const sbtZones = sbtCollections
  //     .filter((col) => (col.creator_address || col.owner_address) === address)
  //     .map((col) => collectionToZone(col));

  //   return [...proxyZones, ...sbtZones];
  // }, [address, proxyCollections, sbtCollections]);

  const getUserZones = useMemo((): Zone[] => {
    if (!address) return [];

    // Нормализуем адрес: user-friendly → raw (0:...)
    const normalizedAddress = convertUserFriendlyToRaw(address).toLowerCase();

    console.log("🔍 getUserZones filter:", {
      userFriendly: address,
      normalized: normalizedAddress,
    });

    const proxyZones = proxyCollections
      .filter((col) => {
        const creator = (
          col.creator_address ||
          col.owner_address ||
          ""
        ).toLowerCase();
        const matches = creator === normalizedAddress;
        if (col.creator_address) {
          console.log(
            `  proxy col ${col.name}: creator=${col.creator_address} vs user=${normalizedAddress} → ${matches}`
          );
        }
        return matches;
      })
      .map((col) => collectionToZone(col));

    const sbtZones = sbtCollections
      .filter((col) => {
        const creator = (
          col.creator_address ||
          col.owner_address ||
          ""
        ).toLowerCase();
        const matches = creator === normalizedAddress;
        if (col.creator_address) {
          console.log(
            `  sbt col ${col.name}: creator=${col.creator_address} vs user=${normalizedAddress} → ${matches}`
          );
        }
        return matches;
      })
      .map((col) => collectionToZone(col));

    const result = [...proxyZones, ...sbtZones];
    console.log(`✅ getUserZones: найдено ${result.length} зон`);
    return result;
  }, [address, proxyCollections, sbtCollections]);

  // ====== ДУБЛИ SBT-ЗОН (только SBT — proxy деактивировать нельзя) ======
  // Юзер подтвердил: кнопка деактивации нужна только для задваивающихся
  // SBT-коллекций (proxy-зоны никогда не деактивируются вручную — это
  // отдельная on-chain сущность без такого состояния). SimpleCollection не
  // даёт last_transaction_lt (в отличие от SimpleEnrichedItem, см.
  // getInactiveZoneAddresses в blockchain-items-utils.ts) — используем
  // createdAt (col.lastUpdated) как ближайший доступный прокси-сигнал
  // "какая свежее".
  const autoInactiveSbtZoneAddresses = useMemo(() => {
    const sbtOnly = getUserZones.filter((z) => Number(z.proxy) === 0);
    const byName = new Map<string, Zone[]>();
    for (const zone of sbtOnly) {
      const name = zone.name.trim().toLowerCase();
      const group = byName.get(name);
      if (group) group.push(zone);
      else byName.set(name, [zone]);
    }
    const inactive = new Set<string>();
    for (const group of byName.values()) {
      if (group.length < 2) continue;
      // Сначала "полнота данных" (есть картинка — значит запись реально
      // дошла до кроулера/ончейна), и только потом createdAt как тай-брейк.
      // Без этого приоритета осиротевшая sparse-запись из create-trigger
      // апсерта (см. Log.md 2026-08-09, баг с дублем адреса разного формата)
      // побеждает по времени — у неё нет chainCreatedAt, и collectionToZone
      // откатывается на lastSyncedAt (момент апсерта сразу после деплоя),
      // который всегда позже настоящего времени ончейн-создания.
      const sorted = [...group].sort((a, b) => {
        const aRich = a.image ? 1 : 0;
        const bRich = b.image ? 1 : 0;
        if (aRich !== bRich) return bRich - aRich;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      for (const stale of sorted.slice(1)) inactive.add(stale.address);
    }
    return inactive;
  }, [getUserZones]);

  // Локальный UI-оверрайд для ручной пометки зоны неактивной (когда
  // авто-детект дублей её не поймал) — персистится в localStorage. Только
  // ОДНОСТОРОННИЙ: контракт SBT-коллекции допускает change_content ровно
  // один раз (факт про сам контракт, не баг), реактивации через ту же
  // ручку не существует — поэтому обратного "активировать" оверрайда
  // больше нет, см. AskUserQuestion-решение 2026-08-01.
  const SBT_MANUAL_INACTIVE_KEY = "subdom_manually_inactive_sbt_zones";
  const loadAddrSet = (key: string): Set<string> => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  };
  // Оставлено только для чтения — старые записи ещё с тех пор, когда клик
  // "Деактивировать" оптимистично помечал зону неактивной локально (до того,
  // как выяснилось, что change_content вызывает только адрес площадки).
  // Новых записей сюда больше не пишется, см. confirmSbtZoneToggle.
  const [manuallyInactiveSbtZones] = useState<Set<string>>(() =>
    loadAddrSet(SBT_MANUAL_INACTIVE_KEY)
  );

  // Клик по "Деактивировать" открывает модалку подтверждения (та же идея,
  // что UnlinkConfirmationModal в CreateCollectionPage.tsx) — сама транзакция
  // уходит только по подтверждению, см. confirmSbtZoneToggle. Кнопка
  // показывается только для ещё активных зон — реактивации не существует
  // (см. комментарий выше про однократный change_content).
  const [sbtToggleConfirm, setSbtToggleConfirm] = useState<{
    zone: Zone;
  } | null>(null);
  const [sbtToggleInProgress, setSbtToggleInProgress] = useState(false);

  // change_content на SBT-коллекции может вызвать только сам адрес площадки —
  // юзерский кошелёк такую транзакцию отправить не может (проверено вживую).
  // Поэтому клик здесь не шлёт транзакцию сам, а создаёт заявку в очередь
  // (pending_admin_actions на бэкенде), которую владелец площадки исполняет
  // из AdminPanelPage своим же TonConnect. См. AskUserQuestion-решение
  // 2026-08-03: без серверного приватного ключа, автоматику обсудим позже.
  const confirmSbtZoneToggle = async () => {
    if (!sbtToggleConfirm || !wallet || !address) return;
    const { zone } = sbtToggleConfirm;
    if (!zone.collectionAddress) {
      showSnackbar(
        t("zoneToggleNoCollectionAddress") || "У зоны нет адреса коллекции",
        "error"
      );
      return;
    }

    setSbtToggleInProgress(true);
    try {
      const result = await apiService.createPendingAction({
        actionType: "deactivate_zone",
        targetType: "zone",
        targetAddress: zone.address,
        targetCollectionAddress: zone.collectionAddress,
        targetName: zone.name,
        requestedBy: address,
      });
      if (!result.success) {
        throw new Error(result.message || "не удалось создать заявку");
      }

      setPendingDeactivationAddresses((prev) => {
        const next = new Set(prev);
        next.add(zone.address.toLowerCase());
        return next;
      });
      showSnackbar(
        t("zoneDeactivationQueued") ||
          "Заявка на деактивацию отправлена — площадка исполнит её вручную",
        "success"
      );
      setSbtToggleConfirm(null);
    } catch (error: any) {
      console.error("❌ Ошибка постановки заявки на деактивацию SBT-зоны:", error);
      showSnackbar(
        error?.message || t("zoneToggleError") || "Ошибка транзакции",
        "error"
      );
    } finally {
      setSbtToggleInProgress(false);
    }
  };

  const inactiveSbtZoneAddresses = useMemo(() => {
    const merged = new Set(autoInactiveSbtZoneAddresses);
    manuallyInactiveSbtZones.forEach((a) => merged.add(a));
    return merged;
  }, [autoInactiveSbtZoneAddresses, manuallyInactiveSbtZones]);

  // Заявки на деактивацию, ожидающие исполнения адресом площадки из админки
  // (change_content может вызвать только он, не юзерский кошелёк — см.
  // confirmSbtZoneToggle). Пока заявка pending — на карточке "в процессе"
  // вместо того, чтобы врать про уже случившуюся деактивацию.
  const [pendingDeactivationAddresses, setPendingDeactivationAddresses] =
    useState<Set<string>>(new Set());

  useEffect(() => {
    const loadPendingDeactivations = () => {
      apiService
        .getPendingActionsMap("deactivate_zone")
        .then((map) => setPendingDeactivationAddresses(new Set(Object.keys(map))))
        .catch(() => {});
    };
    // Раньше грузилось один раз при монтировании — если админ исполнял
    // заявку (или чистил осиротевшие дубликаты того же домена, см. фикс
    // /complete на бэкенде) пока вкладка юзера уже открыта, лейбл "в
    // процессе" на карточке зоны не обновлялся без ручного перезахода.
    // Юзер поймал именно этот случай вживую — карточка "слепо" держала
    // состояние с момента монтирования вместо проверки в моменте.
    loadPendingDeactivations();
    const intervalId = setInterval(loadPendingDeactivations, 30_000);
    return () => clearInterval(intervalId);
  }, []);

  // ====== Продажа бенефициарства (Market -> Коллекции) ======
  // Оплата — депозит в одноразовый эскроу-контракт (см. escrow.fc), смену
  // partner_addr на зоне исполняет площадка через ту же очередь
  // pending_admin_actions, что и деактивацию (см. BeneficiariesTab.tsx в
  // MarketPage — там же browsing чужих листингов/офферов; тут — управление
  // своими).
  //
  // address (useTonAddress()) — friendly-формат (регистрозависимый, с
  // чек-суммой). Нормализация в raw+lowercase для БД/сравнений теперь
  // делается централизованно внутри apiService (normalizeAddress,
  // см. utils/tonUtils.ts) для каждого beneficiary-метода — тут просто
  // передаём address как есть, не дублируя конвертацию на этом уровне.

  const [myBeneficiaryListings, setMyBeneficiaryListings] = useState<Map<string, any>>(new Map());
  const [listingModalZone, setListingModalZone] = useState<Zone | null>(null);
  const [listingPriceInput, setListingPriceInput] = useState("");
  const [listingBusy, setListingBusy] = useState(false);

  // "Передать" (Transfer) на карточке proxy-субдомена — прямой TEP-62
  // transfer итема на указанный адрес, в обход Market/эскроу (не нужен для
  // SBT — там кнопки нет вообще, см. renderSubdomainCard).
  const [transferModalSubdomain, setTransferModalSubdomain] = useState<Subdomain | null>(null);
  const [transferAddressInput, setTransferAddressInput] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  // Двухшаговое подтверждение: сначала резолвим ввод (адрес ИЛИ домен типа
  // "7707.ton" — юзер прямо попросил принимать и так, чтобы не заставлять
  // копировать длинный адрес) в конкретный адрес и показываем его юзеру,
  // отправка реальной транзакции — только вторым кликом по уже показанному
  // адресу. Смена текста инпута сбрасывает резолв — нельзя подтвердить
  // устаревший адрес от прошлого ввода.
  const [transferResolved, setTransferResolved] = useState<string | null>(null);
  const [transferResolving, setTransferResolving] = useState(false);

  // После успешного transfer субдомен больше не принадлежит юзеру, но
  // getUserSubdomainsFromBlockchain пересчитывается только на следующем
  // полном рефреше (до ~30 мин по TTL/циклу краулера) — без этого карточка
  // продолжала бы висеть в "моих субдоменах" как ни в чём не бывало. Плавно
  // убираем её из локального состояния сразу же (fade+collapse), а не просто
  // резко дёргаем список.
  const [vanishingSubdomainAddresses, setVanishingSubdomainAddresses] = useState<Set<string>>(new Set());

  const removeSubdomainWithAnimation = (subdomainAddress: string) => {
    setVanishingSubdomainAddresses((prev) => new Set(prev).add(subdomainAddress));
    setTimeout(() => {
      setSubdomains((prev) => prev.filter((s) => s.address !== subdomainAddress));
      setVanishingSubdomainAddresses((prev) => {
        const next = new Set(prev);
        next.delete(subdomainAddress);
        return next;
      });
    }, 320);
  };

  // Массовый Transfer — режим выбора карточек (long-press по карточке proxy-
  // субдомена переводит грид в режим множественного выбора, см. уточнение
  // юзера в Kanban Backlog 2026-11-21). SBT-карточки не выбираются — у них и
  // одиночной кнопки "Передать" нет (SBT непередаваемы по дизайну).
  const [bulkSelectionMode, setBulkSelectionMode] = useState(false);
  const [bulkSelectedAddresses, setBulkSelectedAddresses] = useState<Set<string>>(new Set());
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const toggleBulkSelected = (subdomainAddress: string) => {
    setBulkSelectedAddresses((prev) => {
      const next = new Set(prev);
      if (next.has(subdomainAddress)) {
        next.delete(subdomainAddress);
      } else {
        next.add(subdomainAddress);
      }
      return next;
    });
  };

  const handleCardLongPressStart = (subdomainAddress: string) => {
    clearLongPressTimer();
    longPressTimerRef.current = setTimeout(() => {
      setBulkSelectionMode(true);
      setBulkSelectedAddresses((prev) => new Set(prev).add(subdomainAddress));
    }, 450);
  };

  const exitBulkSelectionMode = () => {
    setBulkSelectionMode(false);
    setBulkSelectedAddresses(new Set());
  };

  // v4-кошельки не публикуют лимит сообщений за транзакцию через фичи
  // TonConnect (просто строка 'SendTransaction' без деталей) — реальный
  // лимит их wallet-контракта равен 4, поэтому дефолт выбран консервативно.
  // W5 и новее отдают maxMessages явно (обычно 255) — см. TonConnect
  // SendTransactionFeature в @tonconnect/protocol.
  const BULK_TRANSFER_DEFAULT_MAX_MESSAGES = 4;
  const getMaxMessagesPerTransaction = (): number => {
    const features = (wallet as any)?.device?.features as any[] | undefined;
    const feature = features?.find(
      (f) => f === "SendTransaction" || f?.name === "SendTransaction"
    );
    if (feature && typeof feature === "object" && typeof feature.maxMessages === "number") {
      return feature.maxMessages;
    }
    return BULK_TRANSFER_DEFAULT_MAX_MESSAGES;
  };

  const [bulkTransferModalOpen, setBulkTransferModalOpen] = useState(false);
  const [bulkTransferAddressInput, setBulkTransferAddressInput] = useState("");
  const [bulkTransferResolved, setBulkTransferResolved] = useState<string | null>(null);
  const [bulkTransferResolving, setBulkTransferResolving] = useState(false);
  const [bulkTransferBusy, setBulkTransferBusy] = useState(false);
  const [bulkTransferProgress, setBulkTransferProgress] = useState<{ done: number; total: number } | null>(null);

  const handleBulkTransferInputChange = (value: string) => {
    setBulkTransferAddressInput(value);
    setBulkTransferResolved(null);
  };

  const closeBulkTransferModal = () => {
    setBulkTransferModalOpen(false);
    setBulkTransferAddressInput("");
    setBulkTransferResolved(null);
  };

  const handleBulkTransferPrimaryAction = async () => {
    if (!address || bulkSelectedAddresses.size === 0) return;

    if (!bulkTransferResolved) {
      setBulkTransferResolving(true);
      try {
        const resolved = await resolveTransferTarget(bulkTransferAddressInput);
        if (!resolved) {
          showSnackbar(
            t("transferInvalidAddress") || "Некорректный адрес или домен не найден",
            "error"
          );
          return;
        }
        setBulkTransferResolved(resolved);
      } finally {
        setBulkTransferResolving(false);
      }
      return;
    }

    const itemAddresses = Array.from(bulkSelectedAddresses);
    const chunkSize = getMaxMessagesPerTransaction();
    const chunks: string[][] = [];
    for (let i = 0; i < itemAddresses.length; i += chunkSize) {
      chunks.push(itemAddresses.slice(i, i + chunkSize));
    }

    setBulkTransferBusy(true);
    // done/total считаются в СУБДОМЕНАХ, не в чанках/транзакциях — юзер
    // поймал, что дробь "1/3" (чанки) рядом с "Выбрано: 12" читается как два
    // разных смысла одной дроби и путает. Теперь "Отправка: X/12" всегда про
    // те же 12 выбранных элементов.
    setBulkTransferProgress({ done: 0, total: itemAddresses.length });
    let transferredCount = 0;
    try {
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const txResponse = buildTransferItems(chunk, bulkTransferResolved, address, isTestnet);
        const sendResult = await TransactionService.sendTransaction(
          tonConnectUI,
          txResponse,
          { network: isTestnet ? "testnet" : "mainnet", verifyBlockchain: true, action: "subdomain_bulk_transfer" }
        );
        if (!sendResult.success || !sendResult.confirmedInBlock) {
          throw new Error(sendResult.error || "Транзакция не подтверждена");
        }
        chunk.forEach((addr) => {
          removeSubdomainWithAnimation(addr);
          setBulkSelectedAddresses((prev) => {
            const next = new Set(prev);
            next.delete(addr);
            return next;
          });
        });
        transferredCount += chunk.length;
        setBulkTransferProgress({ done: transferredCount, total: itemAddresses.length });
      }
      showSnackbar(
        `${t("bulkTransferSuccessLabel") || "Передано субдоменов"}: ${transferredCount}`,
        "success"
      );
      closeBulkTransferModal();
      exitBulkSelectionMode();
    } catch (error: any) {
      // Модалку и bulkTransferResolved намеренно не сбрасываем — оставшиеся
      // (ещё не переданные) адреса всё ещё в bulkSelectedAddresses, повторный
      // клик "Подтвердить" продолжит именно с них, без повторного выбора.
      showSnackbar(
        transferredCount > 0
          ? `${t("bulkTransferPartialErrorLabel") || "Передано частично — повторите для оставшихся"} (${transferredCount}/${itemAddresses.length})`
          : error?.message || t("transferError") || "Ошибка перевода",
        "error"
      );
    } finally {
      setBulkTransferBusy(false);
      setBulkTransferProgress(null);
    }
  };

  // Резолвит ТОЛЬКО корневые .ton домены (toncenter не знает про субдомены
  // платформы, см. resolveDomainToWalletAddress) — платформенные субдомены
  // ищем отдельно по уже загруженному кэшу (без сетевого похода).
  const resolveTransferTarget = async (input: string): Promise<string | null> => {
    const trimmed = input.trim();
    if (!trimmed) return null;
    try {
      return Address.parse(trimmed).toString({ bounceable: true });
    } catch {
      // не адрес — пробуем как домен
    }

    const normalized = trimmed.toLowerCase();
    const withTld = normalized.endsWith(".ton") ? normalized : `${normalized}.ton`;
    const platformMatch = [...allProxySubdomains, ...allSBTSubdomains].find(
      (item: any) => item.domain?.toLowerCase() === withTld
    );
    if (platformMatch?.owner_address) {
      try {
        return Address.parse(platformMatch.owner_address).toString({ bounceable: true });
      } catch {
        return null;
      }
    }

    const viaDns = await resolveDomainToWalletAddress(trimmed, isTestnet);
    if (!viaDns) return null;
    try {
      return Address.parse(viaDns).toString({ bounceable: true });
    } catch {
      return null;
    }
  };

  const handleTransferInputChange = (value: string) => {
    setTransferAddressInput(value);
    setTransferResolved(null);
  };

  const handleTransferPrimaryAction = async () => {
    if (!transferModalSubdomain || !address) return;

    if (!transferResolved) {
      setTransferResolving(true);
      try {
        const resolved = await resolveTransferTarget(transferAddressInput);
        if (!resolved) {
          showSnackbar(
            t("transferInvalidAddress") || "Некорректный адрес или домен не найден",
            "error"
          );
          return;
        }
        setTransferResolved(resolved);
      } finally {
        setTransferResolving(false);
      }
      return;
    }

    setTransferBusy(true);
    try {
      const txResponse = buildTransferItem(
        transferModalSubdomain.address,
        transferResolved,
        address,
        isTestnet
      );
      const sendResult = await TransactionService.sendTransaction(
        tonConnectUI,
        txResponse,
        { network: isTestnet ? "testnet" : "mainnet", verifyBlockchain: true, action: "subdomain_item_transfer" }
      );
      if (!sendResult.success || !sendResult.confirmedInBlock) {
        throw new Error(sendResult.error || "Транзакция не подтверждена");
      }
      showSnackbar(t("transferSuccess") || "Субдомен передан", "success");
      removeSubdomainWithAnimation(transferModalSubdomain.address);
      setTransferModalSubdomain(null);
      setTransferAddressInput("");
      setTransferResolved(null);
    } catch (error: any) {
      showSnackbar(error?.message || t("transferError") || "Ошибка перевода", "error");
    } finally {
      setTransferBusy(false);
    }
  };

  // ====== ПРОДАЖА СУБДОМЕНОВ (наши single-sale/bulk-sale контракты) ======
  // UX (слова юзера 2026-12-20): модалка с инпутом цены в GRAM + «Выставить
  // на продажу»; после верифицированной транзакции — модалка успеха (аватар,
  // название, цена, «Посмотреть в маркете», «Готово»). Bulk — то же + название
  // комплекта. Проверка итема перед выставлением: code_hash «наш proxy» +
  // текущий владелец (офчейн; ончейн владение гарантирует и item-контракт).
  const [saleModalSubdomain, setSaleModalSubdomain] = useState<Subdomain | null>(null);
  const [salePriceInput, setSalePriceInput] = useState("");
  const [saleBusy, setSaleBusy] = useState(false);
  const [saleSuccess, setSaleSuccess] = useState<{
    name: string;
    price: number;
    imgUri?: string;
    listingId?: number;
    kind: "single" | "bulk";
    count?: number;
  } | null>(null);

  const [bulkSaleModalOpen, setBulkSaleModalOpen] = useState(false);
  const [bulkSaleNameInput, setBulkSaleNameInput] = useState("");
  const [bulkSalePriceInput, setBulkSalePriceInput] = useState("");
  const [bulkSaleBusy, setBulkSaleBusy] = useState(false);
  const [bulkSaleProgress, setBulkSaleProgress] = useState<{ done: number; total: number } | null>(null);

  const closeSaleModal = () => {
    setSaleModalSubdomain(null);
    setSalePriceInput("");
  };
  const closeBulkSaleModal = () => {
    setBulkSaleModalOpen(false);
    setBulkSaleNameInput("");
    setBulkSalePriceInput("");
    setBulkSaleProgress(null);
  };

  const newSaleDealId = (): bigint =>
    BigInt(Date.now()) * 1000000n + BigInt(Math.floor(Math.random() * 1000000));

  // Возвращает текст ошибки или null, если итем можно выставить.
  // code_hash через toncenter addressInformation (base64, как в CODE_HASHES),
  // владелец через get_nft_data (stack[3] = owner_addr у proxy item.fc).
  const verifyItemForSale = async (itemAddress: string): Promise<string | null> => {
    const apiBase = import.meta.env.VITE_API_BASE_URL || "";
    const network = isTestnet ? "testnet" : "mainnet";
    const cfg = (NETWORK_CONFIGS as any)[network];
    // Проверка best-effort с таймаутами: definitive «не наш итем»/«не владелец»
    // блокируют, а сетевой сбой/незаданные env-хэши НЕ блокируют отправку —
    // контракт и так проверяет владельца ончейн (transfer throw при не-овнере).
    // Иначе продажа молча не доходила до кошелька (живой баг 2026-12-20).
    try {
      const infoUrl = new URL(`${apiBase}/api/toncenter-proxy/${network}/api/v3/addressInformation`, window.location.origin);
      infoUrl.searchParams.append("address", itemAddress);
      const infoResp = await fetch(infoUrl.toString(), { signal: AbortSignal.timeout(10000) });
      if (infoResp.ok) {
        const info = await infoResp.json();
        const allowed = [
          cfg?.CODE_HASHES?.PROXY_SUBDOMAIN,
          cfg?.CODE_HASHES?.PROXY_SUBDOMAIN_NEW,
          cfg?.CODE_HASHES?.NFT_WRAPPER,
        ].filter(Boolean);
        if (allowed.length > 0 && info?.code_hash && !allowed.includes(info.code_hash)) {
          return t("saleNotPlatformItem") || "Это не proxy-субдомен платформы — продажа недоступна";
        }
      } else {
        console.warn("[sale] addressInformation not ok:", infoResp.status);
      }
    } catch (e) {
      console.warn("[sale] code_hash check skipped (network/timeout):", e);
    }

    try {
      const gmResp = await fetch(`${apiBase}/api/toncenter-proxy/${network}/api/v3/runGetMethod`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: itemAddress, method: "get_nft_data", stack: [] }),
        signal: AbortSignal.timeout(10000),
      });
      if (gmResp.ok) {
        const gm = await gmResp.json();
        const ownerEntry = gm?.stack?.[3];
        if (ownerEntry?.value) {
          const ownerRaw = Cell.fromBoc(Buffer.from(ownerEntry.value, "base64"))[0]
            .beginParse().loadAddress().toRawString().toLowerCase();
          if (address && ownerRaw !== Address.parse(address).toRawString().toLowerCase()) {
            return t("saleNotOwner") || "Вы не владелец этого субдомена";
          }
        }
      }
    } catch (e) {
      console.warn("[sale] owner check skipped (network/parse):", e);
    }
    return null;
  };

  const parseSalePrice = (raw: string): number | null => {
    const n = Number(raw.replace(",", "."));
    if (!Number.isFinite(n) || n < MIN_SALE_PRICE_TON) return null;
    return n;
  };

  // Подтверждение sale-сделки НАПРЯМУЮ по get_sale_data (не hop-2 toncenter,
  // который виснет на no-op деплое и доставке итемов — живой баг 2026-12-20).
  // status: single stack[4], bulk stack[3]; 0=сбор/ждёт, 1=выставлен, 2=продан,
  // 3=отменён. readSaleStatus — один вызов; waitForSaleStatus — поллинг до target.
  const readSaleStatus = async (saleAddress: string, kind: "single" | "bulk"): Promise<number | null> => {
    const apiBase = import.meta.env.VITE_API_BASE_URL || "";
    const network = isTestnet ? "testnet" : "mainnet";
    try {
      const resp = await fetch(`${apiBase}/api/toncenter-proxy/${network}/api/v3/runGetMethod`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: saleAddress, method: "get_sale_data", stack: [] }),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        console.warn('[sale] get_sale_data HTTP', resp.status, saleAddress);
        return null;
      }
      const data = await resp.json();
      const entry = data?.stack?.[kind === "single" ? 4 : 3];
      const val = entry?.num ?? entry?.value;
      console.log('[sale] get_sale_data', kind, saleAddress, 'status raw:', val, 'stack len:', data?.stack?.length);
      if (val == null) return null;
      return parseInt(String(val), 16);
    } catch {
      return null;
    }
  };

  const waitForSaleStatus = async (
    saleAddress: string, kind: "single" | "bulk", target: number, timeoutMs = 90000
  ): Promise<boolean> => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const s = await readSaleStatus(saleAddress, kind);
      if (s === target) return true;
      await new Promise((r) => setTimeout(r, 3000));
    }
    return false;
  };

  const handleSingleSaleList = async () => {
    if (!saleModalSubdomain || !address) return;
    const price = parseSalePrice(salePriceInput);
    if (price === null) {
      showSnackbar(`${t("saleMinPrice") || "Минимальная цена"}: ${MIN_SALE_PRICE_TON} TON`, "error");
      return;
    }
    setSaleBusy(true);
    try {
      const verifyErr = await verifyItemForSale(saleModalSubdomain.address);
      if (verifyErr) { showSnackbar(verifyErr, "error"); return; }

      const dealId = newSaleDealId();
      const config = {
        seller_address: address,
        item_address: saleModalSubdomain.address,
        price_nanotons: toNano(price),
        deal_id: dealId,
      };
      const saleAddress = computeSingleSaleAddress(config);
      // Регистрируем pending-намерение ДО отправки транзакции (пока юзер ещё
      // в UI). Бэкенд-sweeper автономно активирует листинг и шлёт уведомление
      // в бота после ончейн-подтверждения — даже если юзер уйдёт в кошелёк и
      // не вернётся (решение 2026-12-20).
      const created = await apiService.createSubdomainSaleListing({
        saleAddress,
        itemAddress: saleModalSubdomain.address,
        itemName: saleModalSubdomain.name,
        sellerAddress: address,
        priceTon: price,
        dealId: dealId.toString(),
      });
      const txResponse = buildSingleSaleDeployAndList(config, isTestnet);
      const sendResult = await TransactionService.sendTransaction(tonConnectUI, txResponse, {
        network: isTestnet ? "testnet" : "mainnet", verifyBlockchain: false, action: "subdomain_sale_list",
      });
      if (!sendResult.success) {
        throw new Error(sendResult.error || t("saleTxNotConfirmed") || "Транзакция не подтверждена");
      }
      // Деплой+листинг в одной транзакции; подтверждаем напрямую по
      // get_sale_data: status 1 = NFT доставлен и листинг активен (не hop-2).
      const listed = await waitForSaleStatus(saleAddress, "single", 1);
      if (!listed) {
        throw new Error(t("saleTxNotConfirmed") || "Транзакция не подтверждена");
      }
      setSaleSuccess({
        name: saleModalSubdomain.name,
        price,
        imgUri: getSubdomainImage(saleModalSubdomain),
        listingId: created?.data?.id,
        kind: "single",
      });
      removeSubdomainWithAnimation(saleModalSubdomain.address);
      closeSaleModal();
    } catch (error: any) {
      showSnackbar(error?.message || t("saleError") || "Ошибка выставления на продажу", "error");
    } finally {
      setSaleBusy(false);
    }
  };

  const openBulkSaleModal = () => {
    if (bulkSelectedAddresses.size === 0) return;
    if (bulkSelectedAddresses.size > BULK_SALE_MAX_ITEMS) {
      showSnackbar(`${t("bulkSaleMaxItems") || "В комплекте максимум"}: ${BULK_SALE_MAX_ITEMS}`, "error");
      return;
    }
    setBulkSaleModalOpen(true);
  };

  const handleBulkSaleList = async () => {
    if (!address || bulkSelectedAddresses.size === 0) return;
    const name = bulkSaleNameInput.trim();
    if (name.length < 1 || name.length > 64 || /[\u0000-\u001f]/.test(name)) {
      showSnackbar(t("bulkSaleNameInvalid") || "Название: 1-64 символа", "error");
      return;
    }
    const price = parseSalePrice(bulkSalePriceInput);
    if (price === null) {
      showSnackbar(`${t("saleMinPrice") || "Минимальная цена"}: ${MIN_SALE_PRICE_TON} TON`, "error");
      return;
    }
    const selected = subdomains.filter((s) => bulkSelectedAddresses.has(s.address));
    const itemAddresses = selected.map((s) => s.address);
    const itemNames = selected.map((s) => s.name);

    setBulkSaleBusy(true);
    setBulkSaleProgress({ done: 0, total: itemAddresses.length });
    try {
      for (const s of selected) {
        const verifyErr = await verifyItemForSale(s.address);
        if (verifyErr) { showSnackbar(`${decodeDomainForDisplay(s.name)}: ${verifyErr}`, "error"); return; }
      }

      const dealId = newSaleDealId();
      const config = {
        seller_address: address,
        price_nanotons: toNano(price),
        deal_id: dealId,
        item_addresses: itemAddresses,
      };
      const saleAddress = computeBulkSaleAddress(config);

      // Pending-намерение ДО отправки — бэкенд-sweeper автономно активирует
      // комплект и уведомит бота после ончейн-подтверждения (см. одиночную).
      const created = await apiService.createBulkSaleListing({
        saleAddress,
        name,
        sellerAddress: address,
        priceTon: price,
        itemAddresses,
        itemNames,
        dealId: dealId.toString(),
      });
      console.log('[bulk-sale] pending registered:', created?.success, created?.data?.id, created?.message);

      const deployTx = buildBulkSaleDeploy(config, isTestnet);
      const deployResult = await TransactionService.sendTransaction(tonConnectUI, deployTx, {
        network: isTestnet ? "testnet" : "mainnet", verifyBlockchain: false, action: "subdomain_bulk_sale_deploy",
      });
      console.log('[bulk-sale] deploy sent:', deployResult.success, deployResult.error);
      if (!deployResult.success) {
        throw new Error(deployResult.error || t("saleTxNotConfirmed") || "Транзакция не подтверждена");
      }
      // Деплой подтверждаем по get_sale_data: status 0 = контракт создан (сбор).
      const deployed = await waitForSaleStatus(saleAddress, "bulk", 0);
      console.log('[bulk-sale] deploy confirmed (status 0):', deployed);
      if (!deployed) {
        throw new Error(t("saleTxNotConfirmed") || "Транзакция не подтверждена");
      }

      const listTx = buildBulkSaleListItems(config, isTestnet);
      const chunkSize = getMaxMessagesPerTransaction();
      let delivered = 0;
      for (let i = 0; i < listTx.messages.length; i += chunkSize) {
        const chunk = listTx.messages.slice(i, i + chunkSize);
        // fire-and-forget: hop-2 виснет и на доставке итемов; исполнение
        // подтверждаем финальным поллингом get_sale_data (status 1) ниже.
        const sendResult = await TransactionService.sendTransaction(
          tonConnectUI,
          { validUntil: listTx.validUntil, messages: chunk },
          { network: isTestnet ? "testnet" : "mainnet", verifyBlockchain: false, action: "subdomain_bulk_sale_list" }
        );
        console.log('[bulk-sale] chunk', i / chunkSize, 'sent:', sendResult.success, sendResult.error);
        if (!sendResult.success) {
          throw new Error(sendResult.error || t("saleTxNotConfirmed") || "Транзакция не подтверждена");
        }
        chunk.forEach((m) => {
          removeSubdomainWithAnimation(m.address);
          setBulkSelectedAddresses((prev) => { const next = new Set(prev); next.delete(m.address); return next; });
        });
        delivered += chunk.length;
        setBulkSaleProgress({ done: delivered, total: itemAddresses.length });
      }

      // Все итемы отправлены — ждём ончейн status 1 (received == total).
      const listed = await waitForSaleStatus(saleAddress, "bulk", 1);
      console.log('[bulk-sale] all items received (status 1):', listed);
      if (!listed) {
        throw new Error(t("saleTxNotConfirmed") || "Транзакция не подтверждена");
      }

      setSaleSuccess({ name, price, listingId: created?.data?.id, kind: "bulk", count: itemAddresses.length });
      closeBulkSaleModal();
      exitBulkSelectionMode();
    } catch (error: any) {
      showSnackbar(
        bulkSaleProgress && bulkSaleProgress.done > 0
          ? `${t("bulkSalePartialError") || "Выставлено частично — повторите для оставшихся"} (${bulkSaleProgress.done}/${itemAddresses.length})`
          : error?.message || t("saleError") || "Ошибка выставления на продажу",
        "error"
      );
    } finally {
      setBulkSaleBusy(false);
      setBulkSaleProgress(null);
    }
  };

  const [incomingBeneficiaryOffers, setIncomingBeneficiaryOffers] = useState<any[]>([]);
  const [outgoingBeneficiaryOffers, setOutgoingBeneficiaryOffers] = useState<any[]>([]);
  const [offerBusyId, setOfferBusyId] = useState<number | null>(null);

  // Привязка кошелёк->Telegram chat_id — нужна, чтобы бот мог слать личные
  // уведомления (пришёл оффер на бенефициарство и т.п.), см.
  // telegram_wallet_links/verifyTelegramInitData на бэкенде. null — статус
  // ещё не загружен (плашку не показываем, чтобы не мигала).
  const [telegramLinked, setTelegramLinked] = useState<boolean | null>(null);
  const [telegramLinkBusy, setTelegramLinkBusy] = useState(false);

  useEffect(() => {
    if (!address) {
      setTelegramLinked(null);
      return;
    }
    // apiService.isTestnet — общий синглтон, сбрасывается в false при каждой
    // полной перезагрузке и синхронизируется только ОСНОВНЫМ эффектом
    // загрузки профиля (apiService.setNetwork(isTestnet) ниже по файлу) —
    // без явного вызова здесь этот эффект мог выстрелить раньше него и
    // уйти isTestnet=false на testnet-кошельке, читая статус из чужой БД
    // (пишется потом в правильную — через handleLinkTelegram, который
    // вызывается позже, когда сеть уже синхронизирована — отсюда "каждый
    // раз сбрасывается"). Синхронизируем явно, как и везде в проекте.
    apiService.setNetwork(isTestnet);
    apiService
      .getTelegramLinkStatus(address)
      .then((result) => setTelegramLinked(!!result.linked))
      .catch(() => setTelegramLinked(null));
  }, [address, isTestnet]);

  const handleLinkTelegram = async () => {
    if (!address) return;
    setTelegramLinkBusy(true);
    try {
      const initDataRaw = retrieveLaunchParams().initDataRaw;
      if (!initDataRaw) {
        showSnackbar(t("telegramLinkOnlyInTelegram") || "Доступно только внутри Telegram", "error");
        return;
      }
      apiService.setNetwork(isTestnet);
      const result = await apiService.linkTelegramAccount(address, initDataRaw);
      if (!result.success) throw new Error(result.message || "Не удалось подтвердить аккаунт");
      setTelegramLinked(true);
      showSnackbar(t("telegramLinkSuccess") || "Аккаунт подтверждён — теперь будут личные уведомления", "success");
    } catch (error: any) {
      showSnackbar(error?.message || t("telegramLinkError") || "Ошибка подтверждения", "error");
    } finally {
      setTelegramLinkBusy(false);
    }
  };

  const loadMyBeneficiaryListings = () => {
    if (!address) return;
    apiService
      .getBeneficiaryListings({ sellerAddress: address })
      .then((result) => {
        const map = new Map<string, any>();
        (result.data || [])
          .filter((l: any) => l.status === "active" || l.status === "reserved" || l.status === "paid")
          .forEach((l: any) => map.set(l.zoneAddress.toLowerCase(), l));
        setMyBeneficiaryListings(map);
      })
      .catch(() => {});
  };

  const loadBeneficiaryOffers = () => {
    if (!address) return;
    apiService
      .getBeneficiaryOffers({ sellerAddress: address, status: "pending" })
      .then((result) => setIncomingBeneficiaryOffers(result.data || []))
      .catch(() => {});
    apiService
      .getBeneficiaryOffers({ buyerAddress: address })
      .then((result) =>
        setOutgoingBeneficiaryOffers(
          (result.data || []).filter((o: any) => ["pending", "accepted"].includes(o.status))
        )
      )
      .catch(() => {});
  };

  useEffect(() => {
    loadMyBeneficiaryListings();
    loadBeneficiaryOffers();
    // Покупатель узнаёт о принятии оффера только поллингом — у бота нет ЛС
    // с произвольным кошельком (нет telegramId в users), см. план сессии.
    const intervalId = setInterval(loadBeneficiaryOffers, 30_000);
    return () => clearInterval(intervalId);
  }, [address]);

  const confirmCreateListing = async () => {
    if (!listingModalZone || !address) return;
    const price = Number(listingPriceInput);
    if (!Number.isFinite(price) || price <= 0) {
      showSnackbar(t("marketBeneficiaryInvalidPrice") || "Укажите цену в TON", "error");
      return;
    }
    if (price < MIN_ESCROW_DEPOSIT_TON) {
      showSnackbar((t("marketBeneficiaryPriceTooLow") || "Минимальная сумма — {min} TON").replace("{min}", String(MIN_ESCROW_DEPOSIT_TON)), "error");
      return;
    }
    setListingBusy(true);
    try {
      const result = await apiService.createBeneficiaryListing({
        zoneAddress: listingModalZone.address,
        zoneName: listingModalZone.name,
        sellerAddress: address,
        priceTon: price,
      });
      if (!result.success) throw new Error(result.message || "Не удалось создать листинг");
      showSnackbar(t("marketBeneficiaryListed") || "Зона выставлена на продажу", "success");
      setListingModalZone(null);
      setListingPriceInput("");
      loadMyBeneficiaryListings();
    } catch (error: any) {
      showSnackbar(error?.message || t("zoneToggleError") || "Ошибка", "error");
    } finally {
      setListingBusy(false);
    }
  };

  const cancelBeneficiaryListing = async (listingId: number) => {
    if (!address) return;
    try {
      const result = await apiService.cancelBeneficiaryListing(listingId, address);
      if (!result.success) throw new Error(result.message || "Не удалось снять с продажи");
      showSnackbar(t("marketBeneficiaryListingCancelled") || "Листинг снят с продажи", "success");
      loadMyBeneficiaryListings();
    } catch (error: any) {
      showSnackbar(error?.message || t("zoneToggleError") || "Ошибка", "error");
    }
  };

  const handleAcceptBeneficiaryOffer = async (offer: any) => {
    if (!address) return;
    setOfferBusyId(offer.id);
    try {
      const result = await apiService.acceptBeneficiaryOffer(offer.id, address);
      if (!result.success) throw new Error(result.message || "Не удалось принять оффер");
      showSnackbar(t("marketBeneficiaryOfferAccepted") || "Оффер принят — ждём оплату покупателя", "success");
      loadBeneficiaryOffers();
    } catch (error: any) {
      showSnackbar(error?.message || t("zoneToggleError") || "Ошибка", "error");
    } finally {
      setOfferBusyId(null);
    }
  };

  const handleDeclineBeneficiaryOffer = async (offer: any) => {
    if (!address) return;
    setOfferBusyId(offer.id);
    try {
      const result = await apiService.declineBeneficiaryOffer(offer.id, address);
      if (!result.success) throw new Error(result.message || "Не удалось отклонить оффер");
      loadBeneficiaryOffers();
    } catch (error: any) {
      showSnackbar(error?.message || t("zoneToggleError") || "Ошибка", "error");
    } finally {
      setOfferBusyId(null);
    }
  };

  // Покупатель платит после того, как продавец принял его оффер — депозит в
  // одноразовый эскроу-контракт (тот же паттерн, что и при "Забрать" листинг
  // в BeneficiariesTab.tsx) вместо прямого перевода продавцу: площадка потом
  // одним кликом одновременно высвободит эскроу И сменит бенефициара, так
  // деньги не зависают отдельно от факта исполнения услуги.
  const handlePayBeneficiaryOffer = async (offer: any) => {
    if (!address || !wallet) return;
    setOfferBusyId(offer.id);
    try {
      const platformOwner = isTestnet
        ? NETWORK_CONFIGS.testnet.DEFAULT_ADDRESSES.PLATFORM_OWNER
        : NETWORK_CONFIGS.mainnet.DEFAULT_ADDRESSES.PLATFORM_OWNER;
      const escrowConfig = {
        owner_address: platformOwner,
        seller_address: offer.sellerAddress,
        buyer_address: address,
        deal_id: BigInt(offer.id),
        deadline: Math.floor(Date.now() / 1000) + BENEFICIARY_ESCROW_TIMEOUT_SECONDS,
      };
      const escrowAddress = computeEscrowAddress(escrowConfig, isTestnet);
      const nanotons = BigInt(Math.round(Number(offer.priceTon) * 1_000_000_000)).toString();
      const depositTx = buildEscrowDeposit(escrowConfig, nanotons, isTestnet);

      const sendResult = await TransactionService.sendTransaction(
        tonConnectUI,
        depositTx,
        { network: isTestnet ? "testnet" : "mainnet", verifyBlockchain: true, action: "beneficiary_escrow_deposit" }
      );
      if (!sendResult.success || !sendResult.confirmedInBlock) {
        throw new Error(sendResult.error || "Транзакция не подтверждена");
      }

      await apiService.payBeneficiaryOffer(offer.id, address, escrowAddress, sendResult.hash);
      await apiService.createPendingAction({
        actionType: "transfer_beneficiary",
        targetType: "zone",
        targetAddress: offer.zoneAddress,
        targetCollectionAddress: offer.zoneAddress,
        targetName: offer.zoneName,
        requestedBy: address,
        newPartnerAddress: address,
        escrowAddress,
      });
      showSnackbar(t("marketBeneficiaryOfferPaid") || "Оплачено — площадка исполнит смену бенефициара", "success");
      loadBeneficiaryOffers();
    } catch (error: any) {
      showSnackbar(error?.message || t("zoneToggleError") || "Ошибка", "error");
    } finally {
      setOfferBusyId(null);
    }
  };

  // ====== [NEW] СУБДОМЕНЫ ПОЛЬЗОВАТЕЛЯ — ИЗ БЛОКЧЕЙНА ======

  // Деактивация SBT-зоны в смартконтракте каскадно инактивирует и её
  // сабдомены (не только метадату/картинку коллекции) — юзер подтвердил
  // 2026-08-11. Матчим строго по collectionAddress (реальный уникальный
  // идентификатор), НЕ по имени зоны — имя может повториться у другой
  // зоны с другим id после редеплоя (см. autoInactiveSbtZoneAddresses чуть
  // выше — та же причина, по которой там группировка тоже по имени, а не
  // по адресу, отдельная история).
  const inactiveZoneCollectionAddresses = useMemo(() => {
    const set = new Set<string>();
    getUserZones.forEach((z) => {
      if (z.status === "inactive" && z.collectionAddress) set.add(z.collectionAddress);
    });
    return set;
  }, [getUserZones]);

  const getUserSubdomainsFromBlockchain = useMemo((): Subdomain[] => {
    const proxySubs = userProxySubdomains.map((item) =>
      enrichedItemToSubdomain(item)
    );
    const sbtSubs = userSBTSubdomains.map((item) =>
      enrichedItemToSubdomain(item)
    );
    return [...proxySubs, ...sbtSubs].map((s) =>
      inactiveZoneCollectionAddresses.has((s as any).collectionAddress)
        ? ({ ...s, status: "inactive" } as Subdomain)
        : s
    );
  }, [userProxySubdomains, userSBTSubdomains, inactiveZoneCollectionAddresses]);

  // ====== [NEW] КАНДИДАТЫ ДЛЯ СКАНА АУКЦИОНОВ — ВСЕ PROXY-СУБДОМЕНЫ ПЛАТФОРМЫ ======
  // Вкладка "Аукционы" должна показывать все активные аукционы платформы (как
  // ActiveAuctions.tsx), а не только собственные субдомены юзера — теми, кто уже
  // владеет субдоменом, аукцион по определению уже выигран и isActive=false.
  // SBT-субдомены не участвуют в аукционах (минтятся напрямую), поэтому не берём
  // userSBTSubdomains/sbtSubdomains сюда.
  const allProxySubdomainsAsSubdomains = useMemo(
    (): Subdomain[] =>
      allProxySubdomains.map((item) => enrichedItemToSubdomain(item)),
    [allProxySubdomains]
  );

  // ====== [NEW] INFO: траты post-factum по уже загруженным ончейн-данным ======
  // Считается из тех же getUserZones/getUserSubdomainsFromBlockchain, что уже
  // используются для вкладок "Зоны"/"Субдомены" — никаких дополнительных
  // сетевых запросов, поэтому не задерживает то, что нужно раньше при старте.
  const profitStats = useMemo(() => {
    const proxyZones = getUserZones.filter((z: any) => z.proxy === 1);
    const sbtZones = getUserZones.filter((z: any) => z.proxy !== 1);

    const proxyZoneSpending = proxyZones.reduce(
      (sum: number, z: any) => sum + getZonePrice(z.zoneLength, true),
      0
    );
    const sbtZoneSpending = sbtZones.reduce(
      (sum: number, z: any) => sum + getZonePrice(z.zoneLength, false),
      0
    );

    const proxySubs = getUserSubdomainsFromBlockchain.filter(
      (s: any) => s.type === "proxy_subdomain"
    );
    const sbtSubs = getUserSubdomainsFromBlockchain.filter(
      (s: any) => s.type === "sbt_subdomain"
    );

    const proxySubdomainSpending = proxySubs.reduce(
      (sum: number, s: any) => sum + getSubdomainPrice(s.subdomainLength, true),
      0
    );
    const sbtSubdomainSpending = sbtSubs.reduce(
      (sum: number, s: any) =>
        sum + getSubdomainPrice(s.subdomainLength, false),
      0
    );

    return {
      totalZones: getUserZones.length,
      proxyZones: proxyZones.length,
      sbtZones: sbtZones.length,
      totalSubdomains: getUserSubdomainsFromBlockchain.length,
      proxySubdomains: proxySubs.length,
      sbtSubdomains: sbtSubs.length,
      totalZoneSpending: proxyZoneSpending + sbtZoneSpending,
      proxyZoneSpending,
      sbtZoneSpending,
      totalSubdomainSpending: proxySubdomainSpending + sbtSubdomainSpending,
      proxySubdomainSpending,
      sbtSubdomainSpending,
    };
  }, [getUserZones, getUserSubdomainsFromBlockchain]);

  // ====== [NEW] INFO: "прибыль" — доход с чужих ставок на proxy-зонах юзера ======
  // Не путать с profitStats.*Spending выше (это траты самого юзера на свои
  // покупки/минты). Здесь наоборот: сумма последних (выигрышных) ставок по
  // ВСЕМ proxy-субдоменам внутри коллекций, которыми юзер владеет как zone
  // owner — их минтили и выигрывали на аукционах другие люди, юзер получает
  // 90% с каждой продажи. Цену продажи после клейма из get_auction_info не
  // достать (см. profitStats выше), но она есть в истории транзакций айтема
  // (последнее входящее сообщение = выигравшая ставка) — тот же приём, что
  // getAuctionBidHistory уже использует в ActiveAuctions.tsx.
  // Считаем только когда реально открыта вкладка "info", чтобы не грузить
  // сеть лишними запросами на старте — их может быть много (по одному на
  // каждый субдомен в зоне).
  const [zoneProfit, setZoneProfit] = useState<number | null>(null);
  const [zoneProfitLoading, setZoneProfitLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== "info") return;

    const proxyZoneAddresses = new Set(
      getUserZones
        .filter((z: any) => z.proxy === 1)
        .map((z: any) => z.collectionAddress)
    );

    if (proxyZoneAddresses.size === 0) {
      setZoneProfit(0);
      return;
    }

    const itemsToCheck = allProxySubdomains.filter((item) =>
      proxyZoneAddresses.has(item.collection_address)
    );

    if (itemsToCheck.length === 0) {
      setZoneProfit(0);
      return;
    }

    let cancelled = false;
    setZoneProfitLoading(true);

    (async () => {
      const amounts = await mapWithConcurrency(
        itemsToCheck,
        PROFIT_CHECK_CONCURRENCY,
        async (item) => {
          try {
            const bids = await getAuctionBidHistory(item.address, isTestnet);
            if (bids.length === 0) return 0;
            // Не bids[0] (последняя по времени) — для уже заклеймленного
            // субдомена после победной ставки в истории транзакций айтема
            // идёт ещё claim-транзакция (см. handleClaimSubdomain), которая
            // становится "последней" и подменяла собой реальную выигрышную
            // сумму. Берём максимум по сумме среди всех входящих — контракт
            // по дизайну принимает только растущие ставки, так что максимум
            // и есть победная ставка независимо от того, что пришло позже.
            const maxBid = Math.max(...bids.map((b) => Number(b.amount) || 0));
            return maxBid / 1_000_000_000;
          } catch {
            return 0;
          }
        },
        undefined,
        toncenterScanSemaphore
      );

      if (cancelled) return;
      const gross = amounts.reduce((sum, a) => sum + a, 0);
      setZoneProfit(gross * 0.9); // юзер как владелец зоны получает 90% с аукционов
      setZoneProfitLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTab, getUserZones, allProxySubdomains, isTestnet]);

  useEffect(() => {
    setSubdomains(getUserSubdomainsFromBlockchain);
    setSubdomainsLoading(false);
    setSubdomainsError(null);
  }, [getUserSubdomainsFromBlockchain]);

  // ====== [NEW] АУКЦИОНЫ — ОНЧЕЙН ======

  useEffect(() => {
    if (allProxySubdomainsAsSubdomains.length === 0) return;
    const load = async () => {
      setAuctionsLoading(true);
      setAuctionsScanProgress({
        done: 0,
        total: allProxySubdomainsAsSubdomains.length,
        found: 0,
      });
      try {
        const auctions = await loadAuctionsFromBlockchain(
          allProxySubdomainsAsSubdomains,
          isTestnet,
          address,
          (done, total, found) =>
            setAuctionsScanProgress({ done, total, found })
        );
        setActiveAuctions(auctions);
      } catch (err) {
        console.error("❌ Ошибка загрузки аукционов:", err);
      } finally {
        setAuctionsLoading(false);
      }
    };
    load();
  }, [allProxySubdomainsAsSubdomains, isTestnet, address]);

  // ====== АВАТАР: dns_text "picture"/"tsi_icon" СВОЕГО ДОМЕНА, С ФОЛБЭКОМ НА КАРТИНКУ NFT-ЗОНЫ ======
  // Та же идея, что уже есть для domain-вместо-адреса (fetchDomain): вместо
  // адреса/дефолтной иконки показываем то, что реально прописано в DNS. Чтение
  // dns_text (ownerMetaService.ts) не проверено вживую и может молча не найти
  // запись (contract может не иметь стандартного dnsresolve(slice,int) TEP-81,
  // либо записи просто ещё нет) — поэтому не полагаемся только на неё:
  // fallback на уже рабочий источник, картинку самой NFT-обёртки зоны
  // (тот же (zone as any).image, что уже показывается на карточках зон).
  // "picture" (URL) в приоритете, "tsi_icon" (локальный файл без хостинга,
  // см. AvatarSecretPage) — второй по очереди, картинка платформенной зоны —
  // третий. Если ни одного из них нет (обычный *.ton домен не с платформы,
  // без кастомного dns_text-аватара) — последний фолбэк, тот же
  // tonDnsPreviewImage, что уже используется в DNS-менеджере ("Other" таб)
  // для рендера превью стандартных *.ton доменов по имени.
  const [avatarPictureUrl, setAvatarPictureUrl] = useState<string | null>(null);
  // Полный набор dns_text домена — тот же вызов, что уже даёт аватар, но
  // сохраняем целиком (не только picture/icon), чтобы превью-модалка при
  // клике на блок аватарки могла показать title/description/category без
  // повторного похода в сеть.
  const [profileDnsText, setProfileDnsText] = useState<{
    title: string | null;
    description: string | null;
    category: string | null;
    picture: string | null;
    icon: string | null;
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const loadAvatarPicture = async () => {
      // Защитная проверка: домен всегда содержит точку (напр. "name.ton"),
      // сырой TON-адрес (48-симв. friendly base64) или bagID/ADNL (64-hex)
      // — нет. Не должно случаться, раз domain приходит только из fetchDomain
      // (см. её комментарий выше), но дёшево подстраховаться прямо в точке
      // использования, а не полагаться на то, что апстрим всегда корректен.
      const looksLikeAddressOrBagId = !!domain && (
        /^[A-Za-z0-9_-]{48}$/.test(domain) || /^[a-fA-F0-9]{64}$/.test(domain)
      );
      if (!domain || looksLikeAddressOrBagId) {
        setAvatarPictureUrl(null);
        setProfileDnsText(null);
        return;
      }
      const zoneFallback =
        (getUserZones.find((z) => z.name === domain) as any)?.image ||
        (getUserZones[0] as any)?.image ||
        null;
      const previewFallback = tonDnsPreviewImage(domain);

      try {
        const resolved = await resolveDomainNftAddress(domain, isTestnet);
        if (cancelled) return;
        const dnsText = resolved
          ? await fetchAllOwnerDnsText(resolved.nftAddress, isTestnet)
          : { title: null, description: null, category: null, picture: null, icon: null };
        if (cancelled) return;
        setProfileDnsText(dnsText);
        setAvatarPictureUrl(dnsText.picture || dnsText.icon || zoneFallback || previewFallback);
      } catch {
        if (!cancelled) {
          setProfileDnsText(null);
          setAvatarPictureUrl(zoneFallback || previewFallback);
        }
      }
    };
    loadAvatarPicture();
    return () => {
      cancelled = true;
    };
  }, [domain, isTestnet, getUserZones]);

  // ====== ПРЕВЬЮ-МОДАЛКА ОНЧЕЙН-ПРОФИЛЯ (аватар/домен/баланс) ======
  const [showProfilePreview, setShowProfilePreview] = useState(false);
  const [avatarBlockHovered, setAvatarBlockHovered] = useState(false);
  // 2 подпункта в превью-модалке: 1 — привязать адрес кошелька к домену
  // (кругляш активен, пока !domain), 2 — заполнить аватар/профиль (кругляш
  // активен, когда домен уже есть). Селект вместо текстового инпута — юзер
  // выбирает из уже своих доменов на кошельке, не вводит руками.
  const [selectedQuickDomain, setSelectedQuickDomain] = useState<Zone | null>(null);
  // "Настройте onchain-профиль" — только пока подключено, нет ни картинки,
  // ни резолвнутого домена, и юзер ещё не закрыл подсказку крестиком для
  // ЭТОГО конкретного адреса (ключ в localStorage per-address, чтобы не
  // спамить повторно при каждом заходе после отказа).
  const needsProfileSetup = !!address && !avatarPictureUrl && !domain;
  const [setupPromptDismissed, setSetupPromptDismissed] = useState(false);
  useEffect(() => {
    if (!address) {
      setSetupPromptDismissed(false);
      return;
    }
    setSetupPromptDismissed(
      localStorage.getItem(`subdom:onchainProfilePromptDismissed:${address}`) === "1"
    );
  }, [address]);
  const dismissSetupPrompt = () => {
    setSetupPromptDismissed(true);
    if (address) {
      localStorage.setItem(`subdom:onchainProfilePromptDismissed:${address}`, "1");
    }
  };
  const showSetupPrompt = needsProfileSetup && !setupPromptDismissed;

  // Сбрасываем domain при КАЖДОЙ смене address — не только на дисконнект
  // (!address), но и при переключении между двумя уже подключёнными
  // аккаунтами (TonConnect это позволяет без полного disconnect). Раньше
  // domain от предыдущего адреса продолжал использоваться (и его картинка
  // показывалась) до тех пор, пока не отработает fetchDomain для нового
  // адреса — окно "чужой" аватарки/домена на экране. avatarPictureUrl сам
  // обнуляется вслед за domain (см. loadAvatarPicture выше, ветка !domain).
  const prevAddressRef = useRef<string | undefined>(address);
  useEffect(() => {
    if (prevAddressRef.current !== address) {
      setDomain(null);
      prevAddressRef.current = address;
    }
  }, [address]);

  // ====== [NEW] ОСНОВНОЙ ЭФФЕКТ ЗАГРУЗКИ ======

  useEffect(() => {
    let cancelled = false;
    const loadData = async () => {
      if (!address) return;
      try {
        apiService.setNetwork(isTestnet);
        console.log("🔄 Начинаем загрузку данных профиля...");
        // fetchDomain — ПЕРЕД connectWallet (раньше было наоборот): connectWallet
        // передаёт домен дальше на бэкенд (registerOrGetUserWithMeta), и до этой
        // правки он всегда получал пустую строку или домен ПРЕДЫДУЩЕГО адреса —
        // fetchDomain стартовал уже ПОСЛЕ него и просто не успевал. Теперь ждём
        // реальный резолв домена и передаём его значение напрямую (не через
        // domain-state, которое обновится только на следующем рендере).
        const resolvedDomain = await fetchDomain(() => cancelled);
        if (cancelled) return;
        await connectWallet(address, resolvedDomain || "", isTestnet);
        if (cancelled) return;
        await new Promise((r) => setTimeout(r, 500));
        if (cancelled) return;
        await fetchBalanceSimple();
        if (cancelled) return;
        await new Promise((r) => setTimeout(r, 500));
        if (cancelled) return;
        await ensureData();
        console.log("✅ Все данные профиля загружены");
      } catch (error) {
        console.error("❌ Ошибка загрузки:", error);
      }
    };
    loadData();
    return () => {
      cancelled = true;
    };
  }, [address, isTestnet]);

  // ====== [KEEP] Периодический баланс ======
  useEffect(() => {
    if (!address) return;
    fetchBalanceSimple();
    const id = setInterval(fetchBalanceSimple, 15000);
    return () => clearInterval(id);
  }, [address]);

  // Сброс индекса при смене таба / фильтров
  useEffect(() => {
    setSwipeIndex(0);
  }, [activeTab, searchQuery, filters]);

  // ====== [KEEP] СТАТУСЫ ======

  const getZoneStatusInfo = (zone: any) => {
    const isProxy =
      zone.proxy === 1 ||
      zone.proxy === "Proxy" ||
      zone.proxy === "proxy" ||
      zone.proxy === "1";
    if (isProxy)
      return {
        status: "Infinity",
        color: "#000000ff",
        description: "Бесконечная зона",
      };
    return { status: "Active", color: "#4caf50", description: "Активная зона" };
  };

  const getSubdomainStatusInfo = (subdomain: Subdomain) => {
    switch (subdomain.status) {
      case "active":
        return { status: "Active", color: "#4caf50", description: "Активный" };
      case "inactive":
        return {
          status: "Inactive",
          color: "#9ca3af",
          description: "Неактивный",
        };
      case "auction":
        return {
          status: "Auction",
          color: "#ff9800",
          description: "На аукционе",
        };
      case "claimed":
        return { status: "Claimed", color: "#3b82f6", description: "Получен" };
      default:
        return {
          status: "Unknown",
          color: "#9ca3af",
          description: "Неизвестный",
        };
    }
  };

  const getZoneTypeInfo = (zone: Zone) => {
    const zoneType = getZoneType(zone);
    switch (zoneType) {
      case "proxy":
        return {
          type: "proxy",
          label: "🌐 Proxy",
          color: "#4caf50",
          description: "Общая зона",
        };
      case "sbt":
        return {
          type: "sbt",
          label: "🔒 SBT",
          color: "#3b82f6",
          description: "Персональная зона",
        };
      default:
        return {
          type: "unknown",
          label: "❓ Unknown",
          color: "#9ca3af",
          description: "Неизвестный",
        };
    }
  };

  /**
   * Определяет SBT по типу итема (ItemType через code_hash).
   * Раньше проверялось через getZoneType(subdomain.zone) — заменено.
   */
  const isSbtSubdomain = (subdomain: Subdomain): boolean => {
    const itemType: ItemType = (subdomain as any).type || "proxy_subdomain";
    return itemType === "sbt_subdomain";
  };

  // ====== [KEEP] ФИЛЬТРАЦИЯ ======

  const getFilteredZones = () =>
    getFilteredData("zones", getUserZones, searchQuery, filters, sortBy);
  const getFilteredSubdomains = () =>
    getFilteredData("subdomains", subdomains, searchQuery, filters, sortBy);
  const getFilteredAuctions = () =>
    getFilteredData("auctions", activeAuctions, searchQuery, filters, sortBy);

  // Сброс страницы при смене таба/фильтров — иначе можно застрять на несуществующей странице.
  useEffect(() => {
    setListPage(0);
  }, [activeTab, searchQuery, filters, sortBy]);

  const paginateList = <T,>(items: T[]): T[] =>
    items.slice(
      listPage * PROFILE_PAGE_SIZE,
      listPage * PROFILE_PAGE_SIZE + PROFILE_PAGE_SIZE
    );

  const renderListPager = (totalItems: number) => {
    const totalPages = Math.ceil(totalItems / PROFILE_PAGE_SIZE);
    if (totalPages <= 1) return null;
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: "10px",
          padding: "10px 0",
        }}
      >
        <button
          onClick={() => setListPage((p) => Math.max(0, p - 1))}
          disabled={listPage === 0}
          style={{
            background: "none",
            border: `1px solid ${colors.border}`,
            borderRadius: "6px",
            color: listPage === 0 ? colors.border : colors.text,
            padding: "4px 10px",
            cursor: listPage === 0 ? "default" : "pointer",
            fontSize: "12px",
          }}
        >
          ‹
        </button>
        <span style={{ fontSize: "12px", color: colors.text, opacity: 0.8 }}>
          {listPage + 1} / {totalPages}
        </span>
        <button
          onClick={() => setListPage((p) => Math.min(totalPages - 1, p + 1))}
          disabled={listPage === totalPages - 1}
          style={{
            background: "none",
            border: `1px solid ${colors.border}`,
            borderRadius: "6px",
            color: listPage === totalPages - 1 ? colors.border : colors.text,
            padding: "4px 10px",
            cursor: listPage === totalPages - 1 ? "default" : "pointer",
            fontSize: "12px",
          }}
        >
          ›
        </button>
      </div>
    );
  };

  const refreshAllData = async () => {
    if (!address) return;
    try {
      await Promise.all([refreshUser(), loadAllData(true)]);
    } catch (e) {
      console.error("❌ Ошибка обновления данных:", e);
    }
  };

  // ====== [KEEP] СТИЛИ ======

  const cardButtonStyle: React.CSSProperties = {
    background: isDark ? colors.gold : colors.blue,
    color: isDark ? "#000" : "#fff",
    border: "none",
    outline: "none",
    padding: "10px 10px",
    borderRadius: "4px",
    fontSize: "12px",
    fontWeight: "600",
    fontFamily: "monospace",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    boxShadow: `0 0 4px ${colors.shadow}`,
    transition: "all 0.2s ease",
    cursor: "pointer",
    position: "relative",
    overflow: "hidden",
    textAlign: "center",
    marginLeft: "4px",
    flexShrink: 0,
  };

  const tabButtonStyle = (isActive: boolean): React.CSSProperties => ({
    flex: 1,
    padding: "10px 8px",
    border: "none",
    background: "none",
    cursor: "pointer",
    fontSize: "11px",
    fontWeight: "600",
    fontFamily: "monospace",
    color: isActive ? colors.cyberpunk : colors.text,
    borderBottom: isActive ? `2px solid ${colors.cyberpunk}` : "none",
    transition: "all 0.3s",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
  });

  const viewToggleBaseStyle: React.CSSProperties = {
    background: "none",
    border: `1px solid ${colors.border}`,
    borderRadius: "4px",
    color: colors.text,
    cursor: "pointer",
    padding: "5px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "14px",
    transition: "all 0.2s",
    width: "28px",
    height: "28px",
  };

  const viewToggleActiveStyle: React.CSSProperties = {
    ...viewToggleBaseStyle,
    background: colors.cyberpunk,
    border: `1px solid ${colors.cyberpunk}`,
    color: isDark ? "#000" : "#fff",
  };

  // ====================================================================
  // РЕНДЕР-КАРТОЧКИ
  // ====================================================================

  const responsiveButtonStyle = (text: string): React.CSSProperties => {
    const len = text.length;
    const fontSize =
      len > 16 ? "9px" : len > 12 ? "10px" : len > 8 ? "11px" : "12px";
    return {
      ...cardButtonStyle,
      fontSize,
      padding: "8px 6px",
      whiteSpace: "nowrap" as const,
      overflow: "hidden",
      textOverflow: "ellipsis",
    };
  };

  // Круглая центральная кнопка действия на карточках зон/субдоменов
  // ("Создать субдомен" / "Блокчейн-Профиль") — юзер попросил живее: при
  // нажатии слегка увеличивается и инвертируется в чёрный фон/белый текст,
  // плюс тактильный отклик в Telegram (вне Telegram HapticFeedback просто
  // отсутствует — optional chaining, тихий no-op).
  const CentralActionButton: React.FC<{
    onClick: (e: React.MouseEvent) => void;
    label: string;
    title?: string;
  }> = ({ onClick, label, title }) => {
    const [pressed, setPressed] = useState(false);
    const press = () => {
      setPressed(true);
      hapticImpact('medium');
    };
    const release = () => setPressed(false);
    return (
      <button
        onClick={onClick}
        onPointerDown={press}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        title={title || label}
        style={{
          position: "absolute" as const,
          top: "50%",
          left: "50%",
          transform: pressed ? "translate(-50%, -50%) scale(1.12)" : "translate(-50%, -50%) scale(1)",
          width: "76px",
          height: "76px",
          borderRadius: "50%",
          border: `3px solid ${colors.secondaryBg}`,
          background: pressed ? "#000000" : (isDark ? colors.gold : colors.blue),
          color: pressed ? "#ffffff" : (isDark ? "#000" : "#fff"),
          fontSize: "10px",
          fontWeight: 700,
          fontFamily: "monospace",
          textTransform: "uppercase" as const,
          letterSpacing: "0.3px",
          lineHeight: 1.2,
          cursor: "pointer",
          boxShadow: pressed ? `0 4px 16px ${colors.shadow}` : `0 2px 8px ${colors.shadow}`,
          zIndex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center" as const,
          padding: "4px",
          transition: "transform 0.12s ease, background 0.12s ease, color 0.12s ease, box-shadow 0.12s ease",
        }}
      >
        {label}
      </button>
    );
  };

  const renderZoneCard = (zone: Zone, _idx: number = 0) => {
    const zoneType = getZoneTypeInfo(zone);
    const zoneStatus = getZoneStatusInfo(zone);
    const isSbtZone = Number(zone.proxy) === 0;
    // zone.status === "inactive" — реальный ончейн-маркер (см.
    // collectionToZone/isZoneMarkedInactive) и главнее клиентской эвристики
    // по дублям имени (inactiveSbtZoneAddresses) — та вообще не сработает,
    // если деактивированная зона осталась в одиночестве без переиспользования
    // имени под новую (см. Log.md 2026-08-11).
    const isInactiveDuplicate =
      isSbtZone && (zone.status === "inactive" || inactiveSbtZoneAddresses.has(zone.address));
    // Заявка на деактивацию уже отправлена, но площадка её ещё не исполнила —
    // реальный inactiveSbtZoneAddresses (пришедший с ончейна) главнее: как
    // только он реально появится там, "в процессе" уступает настоящему INACTIVE.
    const isDeactivationPending =
      isSbtZone &&
      !isInactiveDuplicate &&
      pendingDeactivationAddresses.has(zone.address.toLowerCase());

    return (
      <div
        key={zone.id}
        style={{
          padding: "12px",
          border: `1px solid ${colors.border}`,
          borderRadius: "8px",
          fontSize: "13px",
          backgroundColor: colors.secondaryBg,
          fontFamily: "monospace",
          position: "relative" as const,
        }}
      >
        {!(zone as any).image && (
          <LupaButton domain={zone.name} address={zone.address} isTestnet={isTestnet} siteResolves={zone.siteResolves} />
        )}

        {/* КАРТИНКА СЛЕВА + КОНТЕНТ СПРАВА */}
        <div style={{ display: "flex", gap: "14px", marginBottom: "10px" }}>
          {(zone as any).image && (
            <div
              style={{
                width: "120px",
                height: "120px",
                borderRadius: "8px",
                overflow: "hidden",
                flexShrink: 0,
                backgroundColor: colors.background,
                position: "relative" as const,
              }}
            >
              <img
                src={(zone as any).image}
                alt={zone.name}
                loading="lazy"
                decoding="async"
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  opacity: isInactiveDuplicate ? 0.5 : 1,
                }}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
              <LupaButton
                domain={zone.name}
                address={zone.address}
                isTestnet={isTestnet}
                size={32}
                offset={4}
                corner="bottom-right"
                siteResolves={zone.siteResolves}
              />
              {/* Только proxy — SBT-зоны не продаются и не участвуют в
                  аукционах, делиться там нечем (см. isSbtZone выше). Ссылка
                  ведёт на создание субдомена с уже вбитой зоной — тот же URL,
                  что и у кнопки "Создать субдомен" в степпере CreateCollectionPage. */}
              {!isSbtZone && (
                <ShareButton
                  params={{ zone: zone.name }}
                  isDark={isDark}
                  size={32}
                  shareTitle={`Зона ${zone.name} на TON`}
                  shareText={`Поделитесь аукционами на этой зоне — создавайте новые субдомены на ${zone.name}!`}
                  style={{ position: "absolute", bottom: "4px", left: "4px" }}
                />
              )}
            </div>
          )}

          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <div
              style={{
                fontWeight: "600",
                color: colors.text,
                fontSize: "16px",
                wordBreak: "break-word",
              }}
            >
              .{decodeDomainForDisplay(zone.name)}
            </div>

            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
              <div
                style={{
                  padding: "3px 8px",
                  borderRadius: "4px",
                  backgroundColor: zoneType.color,
                  color: "white",
                  fontSize: "10px",
                  fontWeight: "600",
                }}
              >
                {zoneType.label}
              </div>
              {/* Взаимоисключающе с INACTIVE ниже — SBT-статус по умолчанию
                  всегда "Active" (см. getZoneStatusInfo), а isInactiveDuplicate
                  переопределяет его отдельным чипом; раньше оба рендерились
                  одновременно на одной карточке. */}
              {!isInactiveDuplicate && (
                <div
                  style={{
                    padding: "3px 8px",
                    borderRadius: "4px",
                    backgroundColor: zoneStatus.color,
                    color: "white",
                    fontSize: "10px",
                    fontWeight: "600",
                  }}
                >
                  {zoneStatus.status}
                </div>
              )}
              {isInactiveDuplicate && (
                <div
                  style={{
                    padding: "3px 8px",
                    borderRadius: "4px",
                    backgroundColor: "#e53935",
                    color: "white",
                    fontSize: "10px",
                    fontWeight: "700",
                    letterSpacing: "0.5px",
                  }}
                >
                  INACTIVE
                </div>
              )}
              {isDeactivationPending && (
                <div
                  style={{
                    padding: "3px 8px",
                    borderRadius: "4px",
                    backgroundColor: "#f59e0b",
                    color: "white",
                    fontSize: "10px",
                    fontWeight: "700",
                    letterSpacing: "0.5px",
                  }}
                >
                  {t("zoneInactivatingProcess") || "INACTIVATING PROCESS"}
                </div>
              )}
            </div>
            {isSbtZone && !isInactiveDuplicate && !isDeactivationPending && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setSbtToggleConfirm({ zone });
                }}
                style={{
                  alignSelf: "flex-start",
                  fontSize: "10px",
                  fontWeight: "700",
                  padding: "2px 8px",
                  borderRadius: "10px",
                  border: "1px solid #e53935",
                  background: "transparent",
                  color: "#e53935",
                  cursor: "pointer",
                }}
              >
                {t("deactivate") || "Деактивировать"}
              </button>
            )}

            {!isSbtZone && !isInactiveDuplicate && (() => {
              const myListing = myBeneficiaryListings.get(zone.address.toLowerCase());
              const zoneIncomingOffers = incomingBeneficiaryOffers.filter(
                (o) => o.zoneAddress.toLowerCase() === zone.address.toLowerCase()
              );
              return (
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignSelf: "flex-start" }}>
                  {myListing && myListing.status === "paid" ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                      <span style={{ fontSize: "10px", color: colors.text, opacity: 0.8 }}>
                        {t("marketBeneficiaryOfferPaidBy") || "Оплачено покупателем"}: {myListing.priceTon} TON
                      </span>
                      <EscrowDeadlineBadge escrowAddress={myListing.escrowAddress} isTestnet={isTestnet} t={t} textColor={colors.text} />
                    </div>
                  ) : myListing ? (
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span style={{ fontSize: "10px", color: colors.text, opacity: 0.8 }}>
                        {t("marketBeneficiaryListedAt") || "На продаже"}: {myListing.priceTon} TON
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          cancelBeneficiaryListing(myListing.id);
                        }}
                        style={{
                          fontSize: "10px",
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: "10px",
                          border: `1px solid ${colors.border}`,
                          background: "transparent",
                          color: colors.text,
                          cursor: "pointer",
                        }}
                      >
                        {t("marketBeneficiaryUnlist") || "Снять"}
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setListingModalZone(zone);
                      }}
                      style={{
                        alignSelf: "flex-start",
                        fontSize: "10px",
                        fontWeight: "700",
                        padding: "2px 8px",
                        borderRadius: "10px",
                        border: `1px solid ${colors.primary}`,
                        background: "transparent",
                        color: colors.primary,
                        cursor: "pointer",
                      }}
                    >
                      {t("marketBeneficiarySellButton") || "Выставить на продажу"}
                    </button>
                  )}

                  {zoneIncomingOffers.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      {zoneIncomingOffers.map((offer) => (
                        <div
                          key={offer.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            fontSize: "10px",
                            color: colors.text,
                          }}
                        >
                          <span>
                            {t("marketBeneficiaryOfferFrom") || "Оффер"}: {offer.priceTon} TON ({offer.buyerAddress.slice(0, 6)}...{offer.buyerAddress.slice(-4)})
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAcceptBeneficiaryOffer(offer);
                            }}
                            disabled={offerBusyId === offer.id}
                            style={{
                              fontSize: "10px",
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: "10px",
                              border: "1px solid #10B981",
                              background: "transparent",
                              color: "#10B981",
                              cursor: offerBusyId === offer.id ? "default" : "pointer",
                            }}
                          >
                            ✓
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeclineBeneficiaryOffer(offer);
                            }}
                            disabled={offerBusyId === offer.id}
                            style={{
                              fontSize: "10px",
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: "10px",
                              border: "1px solid #e53935",
                              background: "transparent",
                              color: "#e53935",
                              cursor: offerBusyId === offer.id ? "default" : "pointer",
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {outgoingBeneficiaryOffers
              .filter((o) => o.zoneAddress.toLowerCase() === zone.address.toLowerCase() && o.status === "accepted")
              .map((offer) => (
                <div key={offer.id} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "10px", color: colors.text, alignSelf: "flex-start" }}>
                  <span>{t("marketBeneficiaryOfferAcceptedForYou") || "Ваш оффер принят"}: {offer.priceTon} TON</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePayBeneficiaryOffer(offer);
                    }}
                    disabled={offerBusyId === offer.id}
                    style={{
                      fontSize: "10px",
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: "10px",
                      border: "1px solid #10B981",
                      background: "transparent",
                      color: "#10B981",
                      cursor: offerBusyId === offer.id ? "default" : "pointer",
                    }}
                  >
                    {offerBusyId === offer.id ? "..." : (t("marketBeneficiaryPayOffer") || "Оплатить")}
                  </button>
                </div>
              ))}

            <div>
              <p
                style={{
                  margin: "2px 0",
                  color: colors.text,
                  opacity: 0.7,
                  fontSize: "11px",
                }}
              >
                {t("created")}: {new Date(zone.createdAt).toLocaleDateString()}
              </p>
              <p
                style={{
                  margin: "2px 0",
                  color: colors.text,
                  opacity: 0.7,
                  fontSize: "11px",
                }}
              >
                {t("subdomainsAmount")}: {zone.subdomainsAmount}
              </p>
              {zone.collectionAddress && (
                <p
                  style={{
                    margin: "2px 0",
                    color: colors.text,
                    opacity: 0.7,
                    fontSize: "11px",
                  }}
                >
                  {t("marketCollection")}:{" "}
                  <a
                    href={createTonViewerLink(zone.collectionAddress)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: colors.link, textDecoration: "none" }}
                    onMouseOver={(e) =>
                      (e.currentTarget.style.textDecoration = "underline")
                    }
                    onMouseOut={(e) =>
                      (e.currentTarget.style.textDecoration = "none")
                    }
                  >
                    {zone.collectionAddress.slice(0, 4)}...
                    {zone.collectionAddress.slice(-4)}
                  </a>
                </p>
              )}
            </div>
          </div>
        </div>

        {/* КНОПКИ: 4 плоских по углам + круглая "Создать субдомен" в центре.
            zone.status тут не годится — collectionToZone всегда хардкодит
            "active" независимо от реального состояния (см. Log.md
            2026-08-11), поэтому берём уже рабочую isInactiveDuplicate.
            Кнопки остаются видимыми (не прячем совсем) — юзер попросил
            именно серые/задизейбленные, а не пропавшие. */}
        <div
          style={{
            position: "relative" as const,
            marginTop: "2px",
            opacity: isInactiveDuplicate ? 0.4 : 1,
            pointerEvents: isInactiveDuplicate ? "none" : "auto",
            filter: isInactiveDuplicate ? "grayscale(1)" : "none",
          }}
        >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "8px",
              }}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsExpanded(false);
                  setTimeout(() => {
                    window.open(MiniAppLinks.siteBuilder(zone.name), "_blank");
                  }, 300);
                }}
                style={{
                  ...responsiveButtonStyle(
                    t("createSiteButton") || "Создать сайт"
                  ),
                  borderBottomRightRadius: "22px",
                  display: "flex",
                  justifyContent: "flex-start",
                  alignItems: "flex-start",
                  textAlign: "left" as const,
                }}
              >
                {t("createSiteButton") || "Создать сайт"}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleCreateTorrent(zone.name);
                }}
                style={{
                  ...responsiveButtonStyle(
                    t("createTorrentTitle") || "Создать торрент"
                  ),
                  borderBottomLeftRadius: "22px",
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "flex-start",
                  textAlign: "right" as const,
                }}
              >
                {t("createTorrentTitle") || "Создать торрент"}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleManage(zone.address);
                }}
                style={{
                  ...responsiveButtonStyle(
                    t("manageDomain") || "Управлять доменом"
                  ),
                  borderTopRightRadius: "22px",
                  display: "flex",
                  justifyContent: "flex-start",
                  alignItems: "flex-end",
                  textAlign: "left" as const,
                }}
              >
                {t("manageDomain") || "Управлять доменом"}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenAvatarSecret(zone.name, zone.address);
                }}
                style={{
                  ...responsiveButtonStyle(
                    t("avatarSecretTitle") || "Аватар / Секрет"
                  ),
                  borderTopLeftRadius: "22px",
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "flex-end",
                  textAlign: "right" as const,
                }}
              >
                {t("avatarSecretTitle") || "Аватар / Секрет"}
              </button>
            </div>
            <CentralActionButton
              onClick={(e) => {
                e.stopPropagation();
                handleAddSubdomain(zone.name);
              }}
              label={t("createSubdomain") || "Сделать субдомен"}
            />
          </div>
        </div>
    );
  };

  const renderSubdomainCard = (subdomain: Subdomain, _idx: number = 0) => {
    const statusInfo = getSubdomainStatusInfo(subdomain);
    const isSbt = isSbtSubdomain(subdomain);
    const imgUri = getSubdomainImage(subdomain);
    const isAuction = activeAuctions.some(
      (a) => a.subdomain?.id === subdomain.id
    );
    const effectiveStatus = isAuction ? "auction" : subdomain.status;

    // Массовый выбор (long-press) — SBT не передаваемы, не участвуют (как и
    // одиночная кнопка "Передать" выше, см. комментарий у её объявления).
    const isBulkSelectable = !isSbt;
    const isBulkSelected = bulkSelectedAddresses.has(subdomain.address);
    const isVanishing = vanishingSubdomainAddresses.has(subdomain.address);

    return (
      <div
        key={subdomain.id}
        onMouseDown={() => isBulkSelectable && !bulkSelectionMode && handleCardLongPressStart(subdomain.address)}
        onMouseUp={clearLongPressTimer}
        onMouseLeave={clearLongPressTimer}
        onTouchStart={() => isBulkSelectable && !bulkSelectionMode && handleCardLongPressStart(subdomain.address)}
        onTouchEnd={clearLongPressTimer}
        onTouchMove={clearLongPressTimer}
        style={{
          padding: "12px",
          border: `1px solid ${isBulkSelected ? colors.primary : colors.border}`,
          borderRadius: "8px",
          fontSize: "13px",
          backgroundColor: colors.secondaryBg,
          fontFamily: "monospace",
          position: "relative" as const,
          opacity: isVanishing ? 0 : bulkSelectionMode && !isBulkSelectable ? 0.4 : 1,
          transform: isVanishing ? "scale(0.96)" : "scale(1)",
          transition: "opacity 0.3s ease, transform 0.3s ease, border-color 0.15s ease",
        }}
      >
        {bulkSelectionMode && isBulkSelectable && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              toggleBulkSelected(subdomain.address);
            }}
            style={{
              position: "absolute" as const,
              inset: 0,
              zIndex: 5,
              borderRadius: "8px",
              cursor: "pointer",
            }}
          />
        )}
        {bulkSelectionMode && isBulkSelectable && (
          <div
            style={{
              position: "absolute" as const,
              top: "8px",
              right: "8px",
              zIndex: 6,
              width: "22px",
              height: "22px",
              borderRadius: "50%",
              border: `2px solid ${isBulkSelected ? colors.primary : colors.border}`,
              background: isBulkSelected ? colors.primary : colors.secondaryBg,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none" as const,
            }}
          >
            {isBulkSelected && (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            )}
          </div>
        )}
        {!imgUri && (
          <LupaButton domain={subdomain.name} address={subdomain.address} isTestnet={isTestnet} siteResolves={subdomain.siteResolves} />
        )}

        {/* КАРТИНКА + КОНТЕНТ */}
        <div style={{ display: "flex", gap: "14px", marginBottom: "10px" }}>
          {imgUri && (
            <div
              style={{
                width: "120px",
                height: "120px",
                borderRadius: "8px",
                overflow: "hidden",
                flexShrink: 0,
                backgroundColor: colors.background,
                position: "relative" as const,
              }}
            >
              <img
                src={imgUri}
                alt={subdomain.name}
                loading="lazy"
                decoding="async"
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
              <LupaButton
                domain={subdomain.name}
                address={subdomain.address}
                isTestnet={isTestnet}
                size={32}
                offset={4}
                corner="bottom-right"
                siteResolves={subdomain.siteResolves}
              />
              {!isSbt && (
                <div style={{ position: "absolute" as const, bottom: "4px", left: "4px", zIndex: 2 }}>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setTransferModalSubdomain(subdomain);
                    }}
                    title={t("transferButton") || "Передать"}
                    style={{
                      width: "32px",
                      height: "32px",
                      borderRadius: "50%",
                      border: `1px solid ${colors.border}`,
                      background: isDark ? "rgba(17,24,39,0.85)" : "rgba(255,255,255,0.9)",
                      color: colors.text,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxShadow: "0 1px 4px rgba(0,0,0,0.25)",
                    }}
                  >
                    <span style={{ fontSize: "16px", lineHeight: 1 }}>📤</span>
                  </button>
                </div>
              )}
              {!isSbt && (
                <div style={{ position: "absolute" as const, bottom: "4px", left: "44px", zIndex: 2 }}>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSaleModalSubdomain(subdomain);
                    }}
                    title={t("sell") || "Продать"}
                    style={{
                      width: "32px",
                      height: "32px",
                      borderRadius: "50%",
                      border: `1px solid ${colors.border}`,
                      background: isDark ? "rgba(17,24,39,0.85)" : "rgba(255,255,255,0.9)",
                      color: colors.text,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxShadow: "0 1px 4px rgba(0,0,0,0.25)",
                    }}
                  >
                    {/* Кастомный line-style доллар (не стоковый эмодзи) — в
                        стилистике остальных SVG-иконок проекта. По центру
                        картинки (120px): (120-32)/2 = 44px, равный гэп 8px
                        до 📤 слева и 🌐 справа. */}
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="12" y1="2" x2="12" y2="22" />
                      <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                    </svg>
                  </button>
                </div>
              )}
            </div>
          )}

          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <div
              style={{
                fontWeight: "600",
                color: colors.text,
                fontSize: "16px",
                wordBreak: "break-word",
              }}
            >
              {decodeDomainForDisplay(subdomain.name)}
            </div>

            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
              {isSbt && (
                <div
                  style={{
                    padding: "3px 8px",
                    borderRadius: "4px",
                    backgroundColor: "#3b82f6",
                    color: "white",
                    fontSize: "10px",
                    fontWeight: "600",
                  }}
                >
                  🔒 SBT
                </div>
              )}
              <div
                style={{
                  padding: "3px 8px",
                  borderRadius: "4px",
                  backgroundColor:
                    effectiveStatus === "auction"
                      ? "#ff9800"
                      : statusInfo.color,
                  color: "white",
                  fontSize: "10px",
                  fontWeight: "600",
                }}
              >
                {effectiveStatus === "auction" ? "Auction" : statusInfo.status}
              </div>
            </div>

            <div>
              <p
                style={{
                  margin: "2px 0",
                  color: colors.text,
                  opacity: 0.7,
                  fontSize: "11px",
                }}
              >
                {t("created")}:{" "}
                {new Date(subdomain.createdAt).toLocaleDateString()}
              </p>
              {subdomain.zoneId && (
                <p
                  style={{
                    margin: "2px 0",
                    color: colors.text,
                    opacity: 0.7,
                    fontSize: "11px",
                  }}
                >
                  {t("zoneId")}: {(() => {
                    // subdomain.zoneId — сырое имя коллекции с ончейна, по
                    // дизайну содержит суффикс вида "Worker DNS Domains"
                    // (см. Log.md 2026-08-09, тот же баг что и в картинке).
                    const cleaned = cleanZoneDisplayName(String(subdomain.zoneId)).toLowerCase();
                    return cleaned.endsWith(".ton") ? cleaned : `${cleaned}.ton`;
                  })()}
                </p>
              )}
              {subdomain.address && (
                <p
                  style={{
                    margin: "2px 0",
                    color: colors.text,
                    opacity: 0.7,
                    fontSize: "11px",
                  }}
                >
                  {t("address")}:{" "}
                  <a
                    href={createTonViewerLink(subdomain.address)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: colors.link, textDecoration: "none" }}
                    onMouseOver={(e) =>
                      (e.currentTarget.style.textDecoration = "underline")
                    }
                    onMouseOut={(e) =>
                      (e.currentTarget.style.textDecoration = "none")
                    }
                  >
                    {subdomain.address.slice(0, 4)}...
                    {subdomain.address.slice(-4)}
                  </a>
                </p>
              )}
            </div>
          </div>
        </div>

        {/* КНОПКИ */}
        {effectiveStatus === "auction" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "8px",
              }}
            >
              <div />
              <button
                onClick={() =>
                  handleGoToAuction(
                    cleanZoneId(String(subdomain.zoneId ?? "")),
                    subdomain.name.split(".")[0]
                  )
                }
                style={responsiveButtonStyle(t("goTo") || "Перейти")}
              >
                {t("goTo")}
              </button>
            </div>
          </div>
        )}

        {effectiveStatus !== "auction" && effectiveStatus !== "inactive" && (
          <div style={{ position: "relative" as const, marginTop: "2px" }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "8px",
              }}
            >
              {!isSbt ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleMarket();
                  }}
                  style={{
                    ...responsiveButtonStyle(t("sell") || "Продать"),
                    borderBottomRightRadius: "22px",
                    display: "flex",
                    justifyContent: "flex-start",
                    alignItems: "flex-start",
                    textAlign: "left" as const,
                  }}
                >
                  {t("sell")}
                </button>
              ) : (
                <div />
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsExpanded(false);
                  setTimeout(() => {
                    window.open(
                      MiniAppLinks.siteBuilder(subdomain.name),
                      "_blank"
                    );
                  }, 300);
                }}
                style={{
                  ...responsiveButtonStyle(
                    t("createSiteButton") || "Создать сайт"
                  ),
                  borderBottomLeftRadius: "22px",
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "flex-start",
                  textAlign: "right" as const,
                }}
              >
                {t("createSiteButton") || "Создать сайт"}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleManage(subdomain.address);
                }}
                style={{
                  ...responsiveButtonStyle(t("manage") || "Управлять"),
                  borderTopRightRadius: "22px",
                  display: "flex",
                  justifyContent: "flex-start",
                  alignItems: "flex-end",
                  textAlign: "left" as const,
                }}
              >
                {t("manage")}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleCreateTorrent(subdomain.name);
                }}
                style={{
                  ...responsiveButtonStyle(
                    t("createTorrentTitle") || "Создать торрент"
                  ),
                  borderTopLeftRadius: "22px",
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "flex-end",
                  textAlign: "right" as const,
                }}
              >
                {t("createTorrentTitle") || "Создать торрент"}
              </button>
            </div>
            <CentralActionButton
              onClick={(e) => {
                e.stopPropagation();
                handleOpenAvatarSecret(subdomain.name, subdomain.address);
              }}
              label={t("avatarSecretTitle") || "Аватар / Секрет"}
            />
          </div>
        )}
      </div>
    );
  };

  // === renderAuctionCard (без существенных изменений) ===
  const renderAuctionCard = (auction: Auction, idx: number) => {
    const endDate = new Date(auction.ends);
    const now = new Date();
    const isEnded = endDate < now;
    const formatDate = (date: Date) =>
      date.toLocaleDateString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

    return (
      <div
        key={idx}
        style={{
          padding: "12px",
          border: `1px solid ${colors.border}`,
          borderRadius: "8px",
          fontSize: "13px",
          backgroundColor: colors.secondaryBg,
          fontFamily: "monospace",
          position: "relative" as const,
        }}
      >
        <div style={{ display: "flex", gap: "14px", marginBottom: "10px" }}>
          {auction.subdomain && getSubdomainImage(auction.subdomain) && (
            <div
              style={{
                width: "80px",
                height: "80px",
                borderRadius: "8px",
                overflow: "hidden",
                flexShrink: 0,
                backgroundColor: colors.background,
              }}
            >
              <img
                src={getSubdomainImage(auction.subdomain)}
                alt={auction.name}
                loading="lazy"
                decoding="async"
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
            </div>
          )}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <div
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <div
                style={{
                  fontWeight: "600",
                  color: colors.text,
                  fontSize: "16px",
                }}
              >
                {auction.name}
              </div>
              <div
                style={{
                  padding: "3px 8px",
                  borderRadius: "4px",
                  backgroundColor: colors.cyberpunk,
                  color: isDark ? "black" : "white",
                  fontSize: "10px",
                  fontWeight: "600",
                }}
              >
                {auction.bid}
              </div>
              {/* Только пока аукцион не завершён — делимся конкретным лотом
                  (зона + субдомен), у друга сразу откроется чек и сам аукцион,
                  как и на этой карточке. */}
              {!isEnded && auction.subdomain?.zone?.name && (
                <ShareButton
                  params={{
                    zone: auction.subdomain.zone.name,
                    subdomain: auction.name.split(".")[0],
                  }}
                  isDark={isDark}
                  size={26}
                />
              )}
            </div>
            <div>
              <p
                style={{
                  margin: "2px 0",
                  color: isEnded ? colors.text : colors.cyberpunk,
                  opacity: 0.7,
                  fontSize: "11px",
                }}
              >
                {isEnded ? `${t("ended")}` : `${t("ends")}`}:{" "}
                {formatDate(endDate)}
              </p>
              {auction.lastBidder && (
                <p
                  style={{
                    margin: "2px 0",
                    color: colors.text,
                    opacity: 0.7,
                    fontSize: "11px",
                  }}
                >
                  {t("bidder")}:{" "}
                  <a
                    href={createTonViewerLink(auction.lastBidder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: colors.link, textDecoration: "none" }}
                    onMouseOver={(e) =>
                      (e.currentTarget.style.textDecoration = "underline")
                    }
                    onMouseOut={(e) =>
                      (e.currentTarget.style.textDecoration = "none")
                    }
                  >
                    {auction.lastBidder.slice(0, 6)}...
                    {auction.lastBidder.slice(-4)}
                  </a>
                </p>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px" }}>
          {/* checkAuctionTimerEnd(time) = "now <= time", т.е. true пока
              аукцион ЕЩЁ идёт — значит "Забрать" нужен в ветке false
              (аукцион закончился), а не true. Раньше это было перепутано,
              просто оставалось незаметным, пока завершённые-невыкупленные
              лоты вообще не попадали в этот список (см. loadAuctionsFromBlockchain). */}
          {!checkAuctionTimerEnd(new Date(auction.ends)) ? (
            <button
              onClick={() =>
                handleGoToAuction(
                  cleanZoneId(String(auction.subdomain?.zoneId ?? "")),
                  auction.name.split(".")[0]
                )
              }
              style={responsiveButtonStyle(t("take") || "Забрать")}
            >
              {t("take")}
            </button>
          ) : (
            <button
              onClick={() =>
                handleGoToAuction(
                  cleanZoneId(String(auction.subdomain?.zoneId ?? "")),
                  auction.name.split(".")[0]
                )
              }
              style={responsiveButtonStyle(t("goTo") || "Перейти")}
            >
              {t("goTo")}
            </button>
          )}
        </div>
      </div>
    );
  };

  // ====== SWIPE ======
  const getSwipeItems = (): {
    items: any[];
    renderer: (item: any, idx: number) => JSX.Element;
  } => {
    if (activeTab === "zones")
      return {
        items: getFilteredZones(),
        renderer: (item) => renderZoneCard(item),
      };
    if (activeTab === "subdomains")
      return {
        items: getFilteredSubdomains(),
        renderer: (item) => renderSubdomainCard(item),
      };
    if (activeTab === "auctions")
      return {
        items: getFilteredAuctions(),
        renderer: (item, idx) => renderAuctionCard(item, idx),
      };
    return { items: [], renderer: () => <></> };
  };

  const { items: swipeItems, renderer: swipeRenderer } = getSwipeItems();

  // ====================================================================
  // RENDER
  // ====================================================================
  return (
    <>
      {snackbar}

      {/* Подтверждение деактивации/реактивации SBT-зоны — реальная ончейн-транзакция,
          не просто локальный оверрайд, поэтому спрашиваем явно (как UnlinkConfirmationModal
          в CreateCollectionPage.tsx). */}
      {sbtToggleConfirm && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: isDark
              ? "rgba(0, 0, 0, 0.7)"
              : "rgba(0, 0, 0, 0.5)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={() => {
            if (!sbtToggleInProgress) setSbtToggleConfirm(null);
          }}
        >
          <div
            style={{
              backgroundColor: colors.background,
              borderRadius: "16px",
              padding: "24px",
              maxWidth: "380px",
              width: "100%",
              border: `1px solid ${colors.border}`,
              boxShadow: `0 10px 40px ${colors.shadow}`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                fontSize: "40px",
                textAlign: "center",
                marginBottom: "12px",
              }}
            >
              ⚠️
            </div>
            <h3
              style={{
                margin: "0 0 12px 0",
                fontSize: "17px",
                fontWeight: 700,
                color: colors.text,
                textAlign: "center",
                fontFamily: "monospace",
              }}
            >
              {t("deactivateZoneConfirmTitle") || "Деактивировать зону?"}
            </h3>
            <p
              style={{
                margin: "0 0 8px 0",
                fontSize: "13px",
                color: colors.text,
                textAlign: "center",
                fontWeight: 700,
              }}
            >
              {sbtToggleConfirm.zone.name}
            </p>
            <p
              style={{
                margin: "0 0 20px 0",
                fontSize: "13px",
                color: colors.text,
                opacity: 0.85,
                lineHeight: 1.5,
                textAlign: "center",
              }}
            >
              {t("deactivateZoneConfirmText") ||
                "Это отправит ончейн-транзакцию, которая пометит коллекцию как неактивную (INACTIVE). Это необратимо — контракт допускает такую смену контента только один раз, вернуть зону в активное состояние отсюда будет нельзя."}
            </p>
            <div style={{ display: "flex", gap: "10px" }}>
              <button
                onClick={() => setSbtToggleConfirm(null)}
                disabled={sbtToggleInProgress}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "10px",
                  border: `1px solid ${colors.border}`,
                  background: "transparent",
                  color: colors.text,
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: sbtToggleInProgress ? "default" : "pointer",
                  opacity: sbtToggleInProgress ? 0.5 : 1,
                }}
              >
                {t("cancel") || "Отмена"}
              </button>
              <button
                onClick={confirmSbtZoneToggle}
                disabled={sbtToggleInProgress}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "10px",
                  border: "none",
                  background: sbtToggleInProgress ? colors.border : "#e53935",
                  color: "#FFFFFF",
                  fontSize: "14px",
                  fontWeight: 700,
                  cursor: sbtToggleInProgress ? "default" : "pointer",
                }}
              >
                {sbtToggleInProgress
                  ? t("processing") || "Отправка..."
                  : t("deactivate") || "Деактивировать"}
              </button>
            </div>
          </div>
        </div>
      )}

      {listingModalZone && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: isDark ? "rgba(0, 0, 0, 0.7)" : "rgba(0, 0, 0, 0.5)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={() => {
            if (!listingBusy) {
              setListingModalZone(null);
              setListingPriceInput("");
            }
          }}
        >
          <div
            style={{
              backgroundColor: colors.background,
              borderRadius: "16px",
              padding: "24px",
              maxWidth: "380px",
              width: "100%",
              border: `1px solid ${colors.border}`,
              boxShadow: `0 10px 40px ${colors.shadow}`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: "40px", textAlign: "center", marginBottom: "12px" }}>🏦</div>
            <h3
              style={{
                margin: "0 0 12px 0",
                fontSize: "17px",
                fontWeight: 700,
                color: colors.text,
                textAlign: "center",
                fontFamily: "monospace",
              }}
            >
              {t("marketBeneficiarySellTitle") || "Выставить бенефициарство на продажу"}
            </h3>
            <p
              style={{
                margin: "0 0 8px 0",
                fontSize: "13px",
                color: colors.text,
                textAlign: "center",
                fontWeight: 700,
              }}
            >
              {listingModalZone.name}
            </p>
            <p
              style={{
                margin: "0 0 16px 0",
                fontSize: "13px",
                color: colors.text,
                opacity: 0.85,
                lineHeight: 1.5,
                textAlign: "center",
              }}
            >
              {t("marketBeneficiarySellText") ||
                "Покупатель заплатит вам напрямую указанную сумму, после чего площадка сменит получателя 90% с аукционов этой зоны на его адрес."}
            </p>
            <input
              type="number"
              min="0"
              step="0.1"
              placeholder="TON"
              value={listingPriceInput}
              onChange={(e) => setListingPriceInput(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "10px 12px",
                borderRadius: "10px",
                border: `1px solid ${colors.border}`,
                background: colors.secondaryBg,
                color: colors.text,
                fontSize: "14px",
                marginBottom: "16px",
              }}
            />
            <div style={{ display: "flex", gap: "10px" }}>
              <button
                onClick={() => {
                  setListingModalZone(null);
                  setListingPriceInput("");
                }}
                disabled={listingBusy}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "10px",
                  border: `1px solid ${colors.border}`,
                  background: "transparent",
                  color: colors.text,
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: listingBusy ? "default" : "pointer",
                  opacity: listingBusy ? 0.5 : 1,
                }}
              >
                {t("cancel") || "Отмена"}
              </button>
              <button
                onClick={confirmCreateListing}
                disabled={listingBusy}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "10px",
                  border: "none",
                  background: listingBusy ? colors.border : colors.primary,
                  color: "#FFFFFF",
                  fontSize: "14px",
                  fontWeight: 700,
                  cursor: listingBusy ? "default" : "pointer",
                }}
              >
                {listingBusy ? t("processing") || "Отправка..." : t("marketBeneficiarySellButton") || "Выставить на продажу"}
              </button>
            </div>
          </div>
        </div>
      )}

      {transferModalSubdomain && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: isDark ? "rgba(0, 0, 0, 0.7)" : "rgba(0, 0, 0, 0.5)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={() => {
            if (!transferBusy) {
              setTransferModalSubdomain(null);
              setTransferAddressInput("");
              setTransferResolved(null);
            }
          }}
        >
          <div
            style={{
              backgroundColor: colors.background,
              borderRadius: "16px",
              padding: "24px",
              maxWidth: "380px",
              width: "100%",
              border: `1px solid ${colors.border}`,
              boxShadow: `0 10px 40px ${colors.shadow}`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: "40px", textAlign: "center", marginBottom: "12px" }}>📤</div>
            <h3
              style={{
                margin: "0 0 12px 0",
                fontSize: "17px",
                fontWeight: 700,
                color: colors.text,
                textAlign: "center",
                fontFamily: "monospace",
              }}
            >
              {t("transferModalTitle") || "Передать субдомен"}
            </h3>
            <p
              style={{
                margin: "0 0 8px 0",
                fontSize: "13px",
                color: colors.text,
                textAlign: "center",
                fontWeight: 700,
              }}
            >
              {transferModalSubdomain.name}
            </p>
            <p
              style={{
                margin: "0 0 16px 0",
                fontSize: "13px",
                color: colors.text,
                opacity: 0.85,
                lineHeight: 1.5,
                textAlign: "center",
              }}
            >
              {t("transferModalText") ||
                "NFT перейдёт на указанный адрес напрямую, без выставления на продажу. Можно вставить адрес кошелька или вписать домен (например, 7707.ton). Действие необратимо."}
            </p>
            <input
              type="text"
              placeholder={t("transferAddressPlaceholder") || "Адрес кошелька или домен (name.ton)"}
              value={transferAddressInput}
              onChange={(e) => handleTransferInputChange(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "10px 12px",
                borderRadius: "10px",
                border: `1px solid ${colors.border}`,
                background: colors.secondaryBg,
                color: colors.text,
                fontSize: "13px",
                fontFamily: "monospace",
                marginBottom: transferResolved ? "8px" : "16px",
              }}
            />
            {transferResolved && (
              <p
                style={{
                  margin: "0 0 16px 0",
                  fontSize: "12px",
                  color: colors.primary,
                  fontFamily: "monospace",
                  wordBreak: "break-all" as const,
                }}
              >
                {t("transferResolvedTo") || "Получатель"}: {transferResolved}
              </p>
            )}
            <div style={{ display: "flex", gap: "10px" }}>
              <button
                onClick={() => {
                  setTransferModalSubdomain(null);
                  setTransferAddressInput("");
                  setTransferResolved(null);
                }}
                disabled={transferBusy}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "10px",
                  border: `1px solid ${colors.border}`,
                  background: "transparent",
                  color: colors.text,
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: transferBusy ? "default" : "pointer",
                  opacity: transferBusy ? 0.5 : 1,
                }}
              >
                {t("cancel") || "Отмена"}
              </button>
              <button
                onClick={handleTransferPrimaryAction}
                disabled={transferBusy || transferResolving || !transferAddressInput}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "10px",
                  border: "none",
                  background: transferBusy || transferResolving ? colors.border : colors.primary,
                  color: "#FFFFFF",
                  fontSize: "14px",
                  fontWeight: 700,
                  cursor: transferBusy || transferResolving ? "default" : "pointer",
                }}
              >
                {transferBusy
                  ? t("processing") || "Отправка..."
                  : transferResolving
                  ? t("transferResolving") || "Поиск..."
                  : transferResolved
                  ? t("transferConfirmButton") || "Подтвердить"
                  : t("transferButton") || "Передать"}
              </button>
            </div>
          </div>
        </div>
      )}

      {bulkTransferModalOpen && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: isDark ? "rgba(0, 0, 0, 0.7)" : "rgba(0, 0, 0, 0.5)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={() => {
            if (!bulkTransferBusy) closeBulkTransferModal();
          }}
        >
          <div
            style={{
              backgroundColor: colors.background,
              borderRadius: "16px",
              padding: "24px",
              maxWidth: "380px",
              width: "100%",
              border: `1px solid ${colors.border}`,
              boxShadow: `0 10px 40px ${colors.shadow}`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: "40px", textAlign: "center", marginBottom: "12px" }}>📤</div>
            <h3
              style={{
                margin: "0 0 12px 0",
                fontSize: "17px",
                fontWeight: 700,
                color: colors.text,
                textAlign: "center",
                fontFamily: "monospace",
              }}
            >
              {t("bulkTransferModalTitle") || "Массовая передача"}
            </h3>
            {!bulkTransferProgress && (
              <p
                style={{
                  margin: "0 0 8px 0",
                  fontSize: "13px",
                  color: colors.text,
                  textAlign: "center",
                  fontWeight: 700,
                }}
              >
                {t("bulkTransferSelectedLabel") || "Выбрано"}: {bulkSelectedAddresses.size}
              </p>
            )}
            <div
              style={{
                maxHeight: "140px",
                overflowY: "auto",
                marginBottom: "12px",
                border: `1px solid ${colors.border}`,
                borderRadius: "10px",
                padding: "4px",
              }}
            >
              {subdomains
                .filter((s) => bulkSelectedAddresses.has(s.address))
                .map((s) => (
                  <div
                    key={s.address}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      padding: "6px 8px",
                      fontSize: "12px",
                      color: colors.text,
                      fontFamily: "monospace",
                    }}
                  >
                    <span style={{ wordBreak: "break-word" as const }}>
                      {decodeDomainForDisplay(s.name)}
                    </span>
                    <button
                      onClick={() => toggleBulkSelected(s.address)}
                      disabled={bulkTransferBusy}
                      title={t("cancel") || "Убрать"}
                      style={{
                        flexShrink: 0,
                        width: "20px",
                        height: "20px",
                        borderRadius: "50%",
                        border: `1px solid ${colors.border}`,
                        background: "transparent",
                        color: colors.text,
                        cursor: bulkTransferBusy ? "default" : "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "11px",
                        lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
            </div>
            <p
              style={{
                margin: "0 0 16px 0",
                fontSize: "13px",
                color: colors.text,
                opacity: 0.85,
                lineHeight: 1.5,
                textAlign: "center",
              }}
            >
              {t("bulkTransferModalText") ||
                "Выбранные NFT перейдут на указанный адрес напрямую, без выставления на продажу. Можно вставить адрес кошелька или вписать домен (например, 7707.ton). Действие необратимо."}
            </p>
            <input
              type="text"
              placeholder={t("transferAddressPlaceholder") || "Адрес кошелька или домен (name.ton)"}
              value={bulkTransferAddressInput}
              onChange={(e) => handleBulkTransferInputChange(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "10px 12px",
                borderRadius: "10px",
                border: `1px solid ${colors.border}`,
                background: colors.secondaryBg,
                color: colors.text,
                fontSize: "13px",
                fontFamily: "monospace",
                marginBottom: bulkTransferResolved ? "8px" : "16px",
              }}
            />
            {bulkTransferResolved && (
              <p
                style={{
                  margin: "0 0 16px 0",
                  fontSize: "12px",
                  color: colors.primary,
                  fontFamily: "monospace",
                  wordBreak: "break-all" as const,
                }}
              >
                {t("transferResolvedTo") || "Получатель"}: {bulkTransferResolved}
              </p>
            )}
            {bulkTransferProgress && (
              <p
                style={{
                  margin: "0 0 16px 0",
                  fontSize: "12px",
                  color: colors.text,
                  opacity: 0.8,
                  textAlign: "center",
                }}
              >
                {t("bulkTransferSendingLabel") || "Отправка"}: {bulkTransferProgress.done}/{bulkTransferProgress.total}
              </p>
            )}
            <div style={{ display: "flex", gap: "10px" }}>
              <button
                onClick={closeBulkTransferModal}
                disabled={bulkTransferBusy}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "10px",
                  border: `1px solid ${colors.border}`,
                  background: "transparent",
                  color: colors.text,
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: bulkTransferBusy ? "default" : "pointer",
                  opacity: bulkTransferBusy ? 0.5 : 1,
                }}
              >
                {t("cancel") || "Отмена"}
              </button>
              <button
                onClick={handleBulkTransferPrimaryAction}
                disabled={bulkTransferBusy || bulkTransferResolving || !bulkTransferAddressInput}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "10px",
                  border: "none",
                  background: bulkTransferBusy || bulkTransferResolving ? colors.border : colors.primary,
                  color: "#FFFFFF",
                  fontSize: "14px",
                  fontWeight: 700,
                  cursor: bulkTransferBusy || bulkTransferResolving ? "default" : "pointer",
                }}
              >
                {bulkTransferBusy
                  ? t("processing") || "Отправка..."
                  : bulkTransferResolving
                  ? t("transferResolving") || "Поиск..."
                  : bulkTransferResolved
                  ? t("bulkTransferSendButton") || "Отправить"
                  : t("transferButton") || "Передать"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Модалка одиночной продажи (UX юзера 2026-12-20): инпут цены в GRAM
          + «Выставить на продажу». Паттерн transfer-модалки. */}
      {saleModalSubdomain && (
        <div
          style={{
            position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: isDark ? "rgba(0, 0, 0, 0.7)" : "rgba(0, 0, 0, 0.5)",
            zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px",
          }}
          onClick={() => { if (!saleBusy) closeSaleModal(); }}
        >
          <div
            style={{
              backgroundColor: colors.background, borderRadius: "16px", padding: "24px",
              maxWidth: "380px", width: "100%", border: `1px solid ${colors.border}`,
              boxShadow: `0 10px 40px ${colors.shadow}`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ textAlign: "center", marginBottom: "12px", color: colors.primary }}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="2" x2="12" y2="22" />
                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
            </div>
            <h3 style={{ margin: "0 0 12px 0", fontSize: "17px", fontWeight: 700, color: colors.text, textAlign: "center", fontFamily: "monospace" }}>
              {t("saleModalTitle") || "Продать субдомен"}
            </h3>
            <p style={{ margin: "0 0 8px 0", fontSize: "13px", color: colors.text, textAlign: "center", fontWeight: 700 }}>
              {decodeDomainForDisplay(saleModalSubdomain.name)}
            </p>
            <p style={{ margin: "0 0 16px 0", fontSize: "13px", color: colors.text, opacity: 0.85, lineHeight: 1.5, textAlign: "center" }}>
              {t("saleModalText") || "NFT перейдёт в контракт продажи и будет выставлен в вашем Market. Покупатель заплатит указанную цену — контракт сам передаст ему NFT и выплатит вам сумму. Комиссия 0%."}
            </p>
            <input
              type="text"
              inputMode="decimal"
              placeholder={t("salePricePlaceholder") || "Цена в TON (GRAM)"}
              value={salePriceInput}
              onChange={(e) => setSalePriceInput(e.target.value)}
              style={{
                width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: "10px",
                border: `1px solid ${colors.border}`, background: colors.secondaryBg, color: colors.text,
                fontSize: "13px", fontFamily: "monospace", marginBottom: "8px",
              }}
            />
            <p style={{ margin: "0 0 16px 0", fontSize: "11px", color: colors.text, opacity: 0.6, textAlign: "center" }}>
              {t("saleMinPrice") || "Минимальная цена"}: {MIN_SALE_PRICE_TON} TON
            </p>
            <div style={{ display: "flex", gap: "10px" }}>
              <button
                onClick={closeSaleModal}
                disabled={saleBusy}
                style={{
                  flex: 1, padding: "12px", borderRadius: "10px", border: `1px solid ${colors.border}`,
                  background: "transparent", color: colors.text, fontSize: "14px", fontWeight: 600,
                  cursor: saleBusy ? "default" : "pointer", opacity: saleBusy ? 0.5 : 1,
                }}
              >
                {t("cancel") || "Отмена"}
              </button>
              <button
                onClick={handleSingleSaleList}
                disabled={saleBusy || !salePriceInput}
                style={{
                  flex: 1, padding: "12px", borderRadius: "10px", border: "none",
                  background: saleBusy ? colors.border : colors.primary, color: "#FFFFFF",
                  fontSize: "14px", fontWeight: 700, cursor: saleBusy ? "default" : "pointer",
                }}
              >
                {saleBusy ? (t("processing") || "Отправка...") : (t("saleListButton") || "Выставить на продажу")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Модалка массовой продажи комплекта: список выбранных + название + цена. */}
      {bulkSaleModalOpen && (
        <div
          style={{
            position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: isDark ? "rgba(0, 0, 0, 0.7)" : "rgba(0, 0, 0, 0.5)",
            zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px",
          }}
          onClick={() => { if (!bulkSaleBusy) closeBulkSaleModal(); }}
        >
          <div
            style={{
              backgroundColor: colors.background, borderRadius: "16px", padding: "24px",
              maxWidth: "380px", width: "100%", border: `1px solid ${colors.border}`,
              boxShadow: `0 10px 40px ${colors.shadow}`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ textAlign: "center", marginBottom: "12px", color: colors.primary }}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="2" x2="12" y2="22" />
                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
            </div>
            <h3 style={{ margin: "0 0 12px 0", fontSize: "17px", fontWeight: 700, color: colors.text, textAlign: "center", fontFamily: "monospace" }}>
              {t("bulkSaleModalTitle") || "Продать комплектом"}
            </h3>
            {!bulkSaleProgress && (
              <p style={{ margin: "0 0 8px 0", fontSize: "13px", color: colors.text, textAlign: "center", fontWeight: 700 }}>
                {t("bulkTransferSelectedLabel") || "Выбрано"}: {bulkSelectedAddresses.size}
              </p>
            )}
            <div style={{ maxHeight: "120px", overflowY: "auto", marginBottom: "12px", border: `1px solid ${colors.border}`, borderRadius: "10px", padding: "4px" }}>
              {subdomains.filter((s) => bulkSelectedAddresses.has(s.address)).map((s) => (
                <div key={s.address} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: "6px 8px", fontSize: "12px", color: colors.text, fontFamily: "monospace" }}>
                  <span style={{ wordBreak: "break-word" as const }}>{decodeDomainForDisplay(s.name)}</span>
                  <button
                    onClick={() => toggleBulkSelected(s.address)}
                    disabled={bulkSaleBusy}
                    title={t("cancel") || "Убрать"}
                    style={{ flexShrink: 0, width: "20px", height: "20px", borderRadius: "50%", border: `1px solid ${colors.border}`, background: "transparent", color: colors.text, cursor: bulkSaleBusy ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "11px", lineHeight: 1 }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <input
              type="text"
              placeholder={t("bulkSaleNamePlaceholder") || "Название коллекции"}
              value={bulkSaleNameInput}
              onChange={(e) => setBulkSaleNameInput(e.target.value)}
              maxLength={64}
              style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: "10px", border: `1px solid ${colors.border}`, background: colors.secondaryBg, color: colors.text, fontSize: "13px", fontFamily: "monospace", marginBottom: "8px" }}
            />
            <input
              type="text"
              inputMode="decimal"
              placeholder={t("salePricePlaceholder") || "Цена в TON (GRAM)"}
              value={bulkSalePriceInput}
              onChange={(e) => setBulkSalePriceInput(e.target.value)}
              style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: "10px", border: `1px solid ${colors.border}`, background: colors.secondaryBg, color: colors.text, fontSize: "13px", fontFamily: "monospace", marginBottom: "8px" }}
            />
            <p style={{ margin: "0 0 4px 0", fontSize: "11px", color: colors.text, opacity: 0.6, textAlign: "center" }}>
              {t("saleMinPrice") || "Минимальная цена"}: {MIN_SALE_PRICE_TON} TON
            </p>
            <p style={{ margin: "0 0 16px 0", fontSize: "11px", color: colors.text, opacity: 0.6, textAlign: "center" }}>
              {t("bulkSaleInSet") || "В наборе до"} {BULK_SALE_MAX_ITEMS} {t("marketSubdomains") || "субдоменов"}
            </p>
            {bulkSaleProgress && (
              <p style={{ margin: "0 0 16px 0", fontSize: "12px", color: colors.text, opacity: 0.8, textAlign: "center" }}>
                {t("bulkTransferSendingLabel") || "Отправка"}: {bulkSaleProgress.done}/{bulkSaleProgress.total}
              </p>
            )}
            <div style={{ display: "flex", gap: "10px" }}>
              <button
                onClick={closeBulkSaleModal}
                disabled={bulkSaleBusy}
                style={{ flex: 1, padding: "12px", borderRadius: "10px", border: `1px solid ${colors.border}`, background: "transparent", color: colors.text, fontSize: "14px", fontWeight: 600, cursor: bulkSaleBusy ? "default" : "pointer", opacity: bulkSaleBusy ? 0.5 : 1 }}
              >
                {t("cancel") || "Отмена"}
              </button>
              <button
                onClick={handleBulkSaleList}
                disabled={bulkSaleBusy || !bulkSaleNameInput || !bulkSalePriceInput}
                style={{ flex: 1, padding: "12px", borderRadius: "10px", border: "none", background: bulkSaleBusy ? colors.border : colors.primary, color: "#FFFFFF", fontSize: "14px", fontWeight: 700, cursor: bulkSaleBusy ? "default" : "pointer" }}
              >
                {bulkSaleBusy ? (t("processing") || "Отправка...") : (t("saleListButton") || "Выставить на продажу")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Модалка успеха после верифицированной транзакции: аватар + название +
          цена + «Посмотреть в маркете» + «Готово» (UX юзера 2026-12-20). */}
      {saleSuccess && (
        <div
          style={{
            position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: isDark ? "rgba(0, 0, 0, 0.7)" : "rgba(0, 0, 0, 0.5)",
            zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px",
          }}
          onClick={() => setSaleSuccess(null)}
        >
          <div
            style={{ backgroundColor: colors.background, borderRadius: "16px", padding: "24px", maxWidth: "380px", width: "100%", border: `1px solid ${colors.border}`, boxShadow: `0 10px 40px ${colors.shadow}`, textAlign: "center" }}
            onClick={(e) => e.stopPropagation()}
          >
            {saleSuccess.imgUri ? (
              <img
                src={saleSuccess.imgUri}
                alt={saleSuccess.name}
                style={{ width: "96px", height: "96px", objectFit: "contain", borderRadius: "12px", margin: "0 auto 12px", display: "block", backgroundColor: colors.secondaryBg }}
              />
            ) : (
              <div style={{ fontSize: "40px", marginBottom: "12px" }}>✅</div>
            )}
            <p style={{ margin: "0 0 8px 0", fontSize: "15px", fontWeight: 700, color: colors.text, wordBreak: "break-word" }}>
              {decodeDomainForDisplay(saleSuccess.name)}
            </p>
            <p style={{ margin: "0 0 16px 0", fontSize: "13px", color: colors.text, opacity: 0.85, lineHeight: 1.5 }}>
              {saleSuccess.kind === "bulk"
                ? `${t("bulkSaleSuccessText") || "Комплект выставлен на продажу"} (${saleSuccess.count}): ${saleSuccess.price} GRAM`
                : `${t("saleSuccessText") || "Выставлен на продажу за"} ${saleSuccess.price} GRAM`}
            </p>
            <button
              onClick={() => {
                const q = saleSuccess.listingId
                  ? (saleSuccess.kind === 'bulk' ? `?set=${saleSuccess.listingId}` : `?sale=${saleSuccess.listingId}`)
                  : '';
                setSaleSuccess(null);
                setIsExpanded(false);
                setTimeout(() => navigateHash(`/#/market${q}`), 300);
              }}
              style={{ display: "block", width: "100%", padding: "12px", borderRadius: "10px", border: `1px solid ${colors.primary}`, background: "transparent", color: colors.primary, fontSize: "14px", fontWeight: 700, cursor: "pointer", marginBottom: "10px" }}
            >
              {t("saleViewInMarket") || "Посмотреть в маркете"}
            </button>
            <button
              onClick={() => setSaleSuccess(null)}
              style={{ display: "block", width: "100%", padding: "12px", borderRadius: "10px", border: "none", background: colors.primary, color: "#FFFFFF", fontSize: "14px", fontWeight: 700, cursor: "pointer" }}
            >
              {t("done") || "Готово"}
            </button>
          </div>
        </div>
      )}

      {/* Превью ончейн-профиля (аватар/домен/dns_text) — обычная, не пугающая
          модалка (в отличие от подтверждения деактивации зоны выше). */}
      {showProfilePreview && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: isDark ? "rgba(0, 0, 0, 0.7)" : "rgba(0, 0, 0, 0.5)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={() => setShowProfilePreview(false)}
        >
          <div
            style={{
              backgroundColor: colors.background,
              borderRadius: "16px",
              padding: "24px",
              maxWidth: "380px",
              width: "100%",
              border: `1px solid ${colors.cyberpunk}`,
              boxShadow: `0 10px 40px ${colors.shadow}`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: "64px",
                height: "64px",
                borderRadius: "50%",
                background: colors.primary,
                margin: "0 auto 12px auto",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
                boxShadow: `0 4px 12px ${colors.shadow}`,
              }}
            >
              {avatarPictureUrl ? (
                <img src={avatarPictureUrl} alt="avatar" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <svg width="30" height="30" viewBox="0 0 24 24" fill={isDark ? "black" : "white"} stroke={isDark ? "black" : "white"} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                  <circle cx="12" cy="7" r="4"></circle>
                </svg>
              )}
            </div>
            {/* 2 подпункта: 1 — привязать адрес кошелька к домену (активен,
                пока !domain), 2 — заполнить аватар/профиль (активен, когда
                домен уже привязан). Кругляш done — зелёная галочка,
                активный — пульсирующая подсветка акцентным цветом. */}
            {(() => {
              const profileFilled = !!(avatarPictureUrl || profileDnsText?.title || profileDnsText?.description || profileDnsText?.category);
              return (
            <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
              <div
                style={{
                  width: "22px",
                  height: "22px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "11px",
                  fontWeight: 700,
                  flexShrink: 0,
                  background: domain ? "#4ade80" : colors.cyberpunk,
                  color: domain ? "#000" : (isDark ? "#000" : "#fff"),
                  boxShadow: !domain ? `0 0 10px ${colors.cyberpunk}` : "none",
                  animation: !domain ? "quickDomainStepPulse 1.6s ease-in-out infinite" : "none",
                }}
              >
                {domain ? "✓" : "1"}
              </div>
              <div style={{ width: "18px", height: "2px", background: colors.border }} />
              <div
                style={{
                  width: "22px",
                  height: "22px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "11px",
                  fontWeight: 700,
                  flexShrink: 0,
                  background: profileFilled ? "#4ade80" : (domain ? colors.cyberpunk : colors.border),
                  color: profileFilled ? "#000" : (domain ? (isDark ? "#000" : "#fff") : colors.text),
                  opacity: domain || profileFilled ? 1 : 0.5,
                  boxShadow: domain && !profileFilled ? `0 0 10px ${colors.cyberpunk}` : "none",
                }}
              >
                {profileFilled ? "✓" : "2"}
              </div>
            </div>
              );
            })()}
            <style>{`
              @keyframes quickDomainStepPulse {
                0%, 100% { transform: scale(1); }
                50% { transform: scale(1.15); }
              }
              @keyframes quickDomainConfirmPulse {
                0%, 100% { box-shadow: 0 0 6px var(--pulse-color, rgba(0,0,0,0)); }
                50% { box-shadow: 0 0 16px var(--pulse-color, rgba(0,0,0,0)); }
              }
            `}</style>

            {!domain ? (
              <div style={{ marginBottom: "16px" }}>
                <div style={{ fontSize: "12px", color: colors.text, opacity: 0.7, textAlign: "center", marginBottom: "8px" }}>
                  {t("onchainProfilePickDomainHint") || "Выберите домен, чтобы привязать к нему кошелёк:"}
                </div>
                {getUserZones.length === 0 ? (
                  <div style={{ fontSize: "11px", color: colors.text, opacity: 0.5, textAlign: "center" }}>
                    {t("tutorialNoDomainsFound") || "Домены не найдены на этом кошельке"}
                  </div>
                ) : (
                  <>
                    <select
                      value={selectedQuickDomain?.address || ""}
                      onChange={(e) => {
                        const picked = getUserZones.find((z) => z.address === e.target.value) || null;
                        setSelectedQuickDomain(picked);
                      }}
                      style={{
                        width: "100%",
                        padding: "10px 12px",
                        borderRadius: "10px",
                        border: `1px solid ${colors.border}`,
                        background: colors.background,
                        color: colors.text,
                        fontSize: "13px",
                        fontFamily: "monospace",
                        appearance: "none" as const,
                        cursor: "pointer",
                        marginBottom: selectedQuickDomain ? "10px" : 0,
                      }}
                    >
                      <option value="">{t("onchainProfileSelectDomainPlaceholder") || "Домен…"}</option>
                      {getUserZones.map((z) => (
                        <option key={z.address} value={z.address}>
                          {decodeDomainForDisplay(z.name)}
                        </option>
                      ))}
                    </select>
                    {selectedQuickDomain && (
                      <button
                        onClick={() => {
                          setShowProfilePreview(false);
                          setTimeout(() => {
                            navigateHash(`/#/manage?address=${encodeURIComponent(selectedQuickDomain.address)}&quickManage=1`);
                          }, 300);
                        }}
                        style={
                          {
                            width: "100%",
                            padding: "12px",
                            borderRadius: "10px",
                            border: "none",
                            background: colors.cyberpunk,
                            color: isDark ? "#000" : "#fff",
                            fontSize: "14px",
                            fontWeight: 700,
                            cursor: "pointer",
                            "--pulse-color": colors.cyberpunk,
                            animation: "quickDomainConfirmPulse 1.4s ease-in-out infinite",
                          } as React.CSSProperties
                        }
                      >
                        {t("onchainProfileContinueToManage") || "Продолжить"}: {decodeDomainForDisplay(selectedQuickDomain.name)}
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                <h3
                  style={{
                    margin: "0 0 4px 0",
                    fontSize: "16px",
                    fontWeight: 700,
                    color: colors.text,
                    textAlign: "center",
                    fontFamily: "monospace",
                  }}
                >
                  {domain}
                </h3>
                <p
                  style={{
                    margin: "0 0 16px 0",
                    fontSize: "11px",
                    color: colors.text,
                    opacity: 0.6,
                    textAlign: "center",
                  }}
                >
                  {t("onchainProfilePreviewHint") || "Данные из dns_text-записей этого домена"}
                </p>
              </>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" }}>
              {[
                { label: t("avatarTitlePlaceholder") || "Название", value: profileDnsText?.title },
                { label: t("avatarDescriptionPlaceholder") || "Описание", value: profileDnsText?.description },
                { label: t("avatarCategoryPlaceholder") || "Категория", value: profileDnsText?.category },
              ].map(({ label, value }) => (
                <div key={label}>
                  <div style={{ fontSize: "10px", color: colors.text, opacity: 0.5, textTransform: "uppercase" }}>
                    {label}
                  </div>
                  <div style={{ fontSize: "13px", color: colors.text }}>
                    {value || <span style={{ opacity: 0.4 }}>{t("onchainProfileEmptyField") || "не заполнено"}</span>}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: "10px" }}>
              <button
                onClick={() => setShowProfilePreview(false)}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "10px",
                  border: `1px solid ${colors.border}`,
                  background: "transparent",
                  color: colors.text,
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {t("close") || "Закрыть"}
              </button>
              <button
                onClick={() => {
                  setShowProfilePreview(false);
                  dismissSetupPrompt();
                  handleOpenAvatarSecret(domain || undefined, undefined);
                }}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "10px",
                  border: "none",
                  background: colors.primary,
                  color: isDark ? "#000" : "#fff",
                  fontSize: "14px",
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: `0 0 10px ${colors.shadow}`,
                }}
              >
                ✏️ {t("edit") || "Редактировать"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Кнопка открытия */}
      {!isExpanded && (
        <div
          onClick={() => {
            hapticImpact('light');
            setIsExpanded(true);
          }}
          style={{
            position: "fixed",
            bottom: "80px",
            left: "20px",
            width: "60px",
            height: "60px",
            borderRadius: "50%",
            background: colors.primary,
            boxShadow: `0 4px 12px ${colors.shadow}`,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 998,
            transition: "all 0.3s ease",
          }}
          onMouseOver={(e) => {
            e.currentTarget.style.transform = "scale(1.1)";
            e.currentTarget.style.boxShadow = `0 6px 20px ${colors.shadow}`;
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.transform = "scale(1)";
            e.currentTarget.style.boxShadow = `0 4px 12px ${colors.shadow}`;
          }}
          onPointerDown={(e) => { e.currentTarget.style.transform = "scale(0.9)"; }}
          onPointerUp={(e) => { e.currentTarget.style.transform = "scale(1)"; }}
          onPointerLeave={(e) => { e.currentTarget.style.transform = "scale(1)"; }}
          title="Профиль"
        >
          <svg
            width="32"
            height="32"
            viewBox="0 0 24 24"
            fill="none"
            stroke={isDark ? "black" : "white"}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
            <circle cx="12" cy="7" r="4"></circle>
          </svg>
        </div>
      )}

      {/* ПАНЕЛЬ */}
      <div
        style={{
          position: "fixed",
          bottom: "20px",
          left: isExpanded ? "15px" : "calc(15px - 420px)",
          transition: "left 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)",
          width: "min(400px, calc(100% - 30px))",
          height: "100%",
          minHeight: "200px",
          maxHeight: "95vh",
          backgroundColor: colors.background,
          borderRadius: "12px",
          boxShadow: "0 5px 40px rgba(0, 0, 0, 0.2)",
          zIndex: 999,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          border: `1px solid ${colors.border}`,
        }}
      >
        {/* HEADER */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "12px 12px",
            background: colors.primary,
            color: isDark ? "black" : "white",
            borderBottom: `1px solid ${colors.border}`,
          }}
        >
          <div>
            <h3
              style={{
                margin: "0 0 4px 0",
                fontSize: "16px",
                fontFamily: "monospace",
              }}
            >
              👤 {t("profile")}
            </h3>
            <div
              className="addressModeRow"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <p style={{ margin: 0, fontSize: "12px", opacity: 0.9 }}>
                {address
                  ? `${t("connected")}: ${address.slice(
                      0,
                      6
                    )}...${address.slice(-4)}`
                  : t("connectWalletForHistory")}
              </p>
              {wallet && (
                <div
                  style={{
                    fontSize: "11px",
                    fontWeight: "700",
                    padding: "4px 8px",
                    borderRadius: "6px",
                    background: isTestnet ? "#f59e0b" : "#10b981",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                    textTransform: "uppercase",
                    letterSpacing: "0.5px",
                  }}
                >
                  <span style={{ fontSize: "10px" }}>
                    {isTestnet ? "🟡" : "🟢"}
                  </span>
                  <span>{isTestnet ? "Testnet" : "Mainnet"}</span>
                </div>
              )}
            </div>
          </div>
          <button
            onClick={() => setIsExpanded(false)}
            style={{
              background: "none",
              border: "none",
              color: isDark ? "black" : "white",
              fontSize: "24px",
              cursor: "pointer",
              padding: "0",
              width: "32px",
              height: "32px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "transform 0.2s",
            }}
            title="Закрыть"
            onMouseOver={(e) =>
              (e.currentTarget.style.transform = "scale(1.2)")
            }
            onMouseOut={(e) => (e.currentTarget.style.transform = "scale(1)")}
          >
            ✕
          </button>
        </div>

        {/* CONTENT */}
        <div
          style={{
            padding: "16px 16px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            flex: 1,
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          {/* user inf */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "10px",
            }}
          >
            <div
              onClick={() => {
                if (address) {
                  setSelectedQuickDomain(null);
                  setShowProfilePreview(true);
                }
              }}
              onMouseEnter={() => setAvatarBlockHovered(true)}
              onMouseLeave={() => setAvatarBlockHovered(false)}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "flex-start",
                gap: "16px",
                flex: 1,
                position: "relative",
                cursor: address ? "pointer" : "default",
                padding: "6px",
                margin: "-6px",
                borderRadius: "14px",
                // Рамка видна всегда (приглушённо), чтобы блок сразу читался
                // как кликабельная сущность профиля, не только при ховере —
                // ярче при ховере и во время onboarding-подсказки.
                border: `2px solid ${
                  showSetupPrompt || tutorialStep1Active || avatarBlockHovered
                    ? colors.cyberpunk
                    : address
                    ? `${colors.cyberpunk}40`
                    : "transparent"
                }`,
                transition: "border-color 0.2s ease",
              }}
            >
              {tutorialStep1Active && (
                // Под блоком, не над — виджет профиля обычно у самого верха
                // экрана, а тултип над ним обрезался границей viewport.
                <div onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', top: 'calc(100% + 8px)', left: 0, zIndex: 6 }}>
                  <TutorialTooltip
                    blockLabel={t('tutorialBlock3Label') || 'Блок 3'}
                    stepLabel={t('tutorialStep1Label') || 'Шаг 1'}
                    text={t('tutorialStep1Text') || 'Настройте on-chain профиль. Этот аватар и имя с описанием будет видно в других dApp-приложениях.'}
                    buttons={[{
                      label: t('tutorialSetupNow') || 'Настроить',
                      primary: true,
                      onClick: () => navigate('/avatar-secret'),
                    }]}
                    style={{ position: 'static', width: '260px' }}
                  />
                </div>
              )}
              {showSetupPrompt && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    position: "absolute",
                    // Под блоком, не над — см. комментарий у tutorialStep1Active выше.
                    top: "calc(100% + 8px)",
                    left: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    padding: "10px 12px",
                    borderRadius: "10px",
                    background: colors.background,
                    border: `1px solid ${colors.cyberpunk}`,
                    boxShadow: `0 4px 12px ${colors.shadow}`,
                    fontSize: "11px",
                    lineHeight: 1.4,
                    color: colors.text,
                    // Раньше nowrap + однострочная подсказка "Настройте
                    // ончейн-профиль" — юзеры видели её как формальность и
                    // заполняли только картинку через виджет-партнёр
                    // (ton_site_builder_bot), пропуская привязку кошелька к
                    // домену, без которой имя вообще не резолвится нигде.
                    // Полный двухшаговый гайд, чтобы это было видно сразу,
                    // без web3-бэкграунда у юзера.
                    whiteSpace: "normal",
                    width: "230px",
                    zIndex: 5,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                    <span style={{ flex: 1 }}>{t("onchainProfileSetupHint") || "Настройте onchain-профиль."}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        dismissSetupPrompt();
                      }}
                      style={{
                        flexShrink: 0,
                        background: "none",
                        border: "none",
                        color: colors.text,
                        opacity: 0.6,
                        cursor: "pointer",
                        fontSize: "13px",
                        padding: 0,
                        lineHeight: 1,
                      }}
                      aria-label={t("close") || "Закрыть"}
                    >
                      ✕
                    </button>
                  </div>

                  {/* Шаг 1 отдельной кнопкой — раньше был только текстом,
                      юзер должен был сам догадаться идти в ManageDomainPage.
                      Тут же домен вводится, адрес кошелька берётся сам
                      (address уже известен), шлём ту же транзакцию смены
                      wallet DNS-записи. domain !== null — шаг уже выполнен
                      (зелёная галочка), кнопка скрыта. */}
                  {domain ? (
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "#4ade80", fontWeight: 700 }}>
                      <span>✅</span>
                      <span>{t("linkAddressDoneLabel") || "Адрес привязан"}</span>
                    </div>
                  ) : showLinkAddressForm ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{ display: "flex", flexDirection: "column", gap: "6px" }}
                    >
                      <input
                        type="text"
                        value={linkDomainInput}
                        onChange={(e) => setLinkDomainInput(e.target.value)}
                        placeholder={t("linkAddressDomainPlaceholder") || "ваш-домен.ton"}
                        disabled={linkAddressInProgress}
                        style={{
                          padding: "6px 8px",
                          borderRadius: "6px",
                          border: `1px solid ${colors.border}`,
                          background: colors.background,
                          color: colors.text,
                          fontSize: "11px",
                          fontFamily: "monospace",
                          outline: "none",
                        }}
                      />
                      <div style={{ display: "flex", gap: "6px" }}>
                        <button
                          onClick={() => setShowLinkAddressForm(false)}
                          disabled={linkAddressInProgress}
                          style={{
                            flex: 1,
                            padding: "6px",
                            borderRadius: "6px",
                            border: `1px solid ${colors.border}`,
                            background: "transparent",
                            color: colors.text,
                            fontSize: "11px",
                            cursor: linkAddressInProgress ? "default" : "pointer",
                            opacity: linkAddressInProgress ? 0.5 : 1,
                          }}
                        >
                          {t("cancel") || "Отмена"}
                        </button>
                        <button
                          onClick={handleLinkAddress}
                          disabled={linkAddressInProgress}
                          style={{
                            flex: 1,
                            padding: "6px",
                            borderRadius: "6px",
                            border: "none",
                            background: linkAddressInProgress ? colors.border : colors.cyberpunk,
                            color: "#000",
                            fontSize: "11px",
                            fontWeight: 700,
                            cursor: linkAddressInProgress ? "default" : "pointer",
                          }}
                        >
                          {linkAddressInProgress ? (t("processing") || "Отправка...") : (t("linkAddressSubmit") || "Привязать")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowLinkAddressForm(true);
                      }}
                      style={{
                        alignSelf: "flex-start",
                        padding: "5px 10px",
                        borderRadius: "8px",
                        border: `1px solid ${colors.cyberpunk}`,
                        background: "transparent",
                        color: colors.cyberpunk,
                        fontSize: "11px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {t("linkAddressButton") || "Привязать адрес"}
                    </button>
                  )}
                </div>
              )}
              <div
                style={{
                  width: "50px",
                  height: "50px",
                  borderRadius: "50%",
                  background: colors.primary,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: `0 4px 12px ${colors.shadow}`,
                  overflow: "hidden",
                  flexShrink: 0,
                }}
              >
                {avatarPictureUrl ? (
                  <img
                    src={avatarPictureUrl}
                    alt="avatar"
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                    }}
                    onError={() => setAvatarPictureUrl(null)}
                  />
                ) : (
                  <svg
                    width="33"
                    height="33"
                    viewBox="0 0 24 24"
                    fill={isDark ? "black" : "white"}
                    stroke={isDark ? "black" : "white"}
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                    <circle cx="12" cy="7" r="4"></circle>
                  </svg>
                )}
              </div>
              <div
                className="domainAndBalance"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  justifyContent: "center",
                }}
              >
                <p
                  style={{
                    margin: "0",
                    fontSize: "16px",
                    fontWeight: "600",
                    color: colors.text,
                    fontFamily: "monospace",
                  }}
                >
                  {address ? `${domain || "Connected"}` : ""}
                </p>
                <div
                  className="amountWithLogo"
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  <p
                    style={{
                      margin: "0",
                      fontSize: "14px",
                      fontWeight: "300",
                      color: colors.text,
                      fontFamily: "monospace",
                    }}
                  >
                    {address ? formatBalance(balance) : `${t("guest")}`}
                  </p>
                  {address ? (
                    <img
                      src={TonLogo}
                      alt="TON"
                      style={{ width: "16px", height: "16px" }}
                    />
                  ) : (
                    ""
                  )}
                </div>
              </div>
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                flex: 1,
                alignItems: "center",
              }}
            >
              <TonConnectButton />
            </div>
          </div>

          {address && telegramLinked === false && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                padding: "8px 12px",
                borderRadius: "8px",
                background: colors.secondaryBg,
                border: `1px solid ${colors.border}`,
                marginBottom: "8px",
              }}
            >
              <span style={{ fontSize: "11px", color: colors.text, opacity: 0.7 }}>
                {t("telegramLinkPromptText") || "Подтвердите аккаунт — бот будет слать личные уведомления"}
              </span>
              <button
                onClick={handleLinkTelegram}
                disabled={telegramLinkBusy}
                style={{
                  flexShrink: 0,
                  fontSize: "11px",
                  fontWeight: 700,
                  padding: "6px 10px",
                  borderRadius: "8px",
                  border: "none",
                  background: telegramLinkBusy ? colors.border : colors.primary,
                  color: "#FFFFFF",
                  cursor: telegramLinkBusy ? "default" : "pointer",
                }}
              >
                {telegramLinkBusy ? "..." : (t("telegramLinkButton") || "Подтвердить")}
              </button>
            </div>
          )}

          {address ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                flex: 1,
                minHeight: 0,
                overflow: "hidden",
                gap: "12px",
                opacity: showSetupPrompt ? 0.4 : 1,
                filter: showSetupPrompt ? "saturate(0.5)" : undefined,
                transition: "opacity 0.2s ease",
              }}
            >
              {/* TABS */}
              <div
                style={{
                  width: "100%",
                  display: "flex",
                  gap: "4px",
                  borderBottom: `1px solid ${colors.border}`,
                  position: "relative",
                  ...(tutorialBlock5Active && tutorialTourStep < TUTORIAL_TAB_ORDER.length
                    ? { border: `2px solid ${colors.cyberpunk}`, borderRadius: "10px", padding: "2px" }
                    : {}),
                }}
              >
                <button
                  onClick={() => setActiveTab("zones")}
                  style={tabButtonStyle(activeTab === "zones")}
                >
                  🌐 {t("zones")}
                </button>
                <button
                  onClick={() => setActiveTab("subdomains")}
                  style={tabButtonStyle(activeTab === "subdomains")}
                >
                  🔗 {t("subdomains")}
                </button>
                <button
                  onClick={() => setActiveTab("auctions")}
                  style={tabButtonStyle(activeTab === "auctions")}
                >
                  ⚡ {t("auctions")}
                </button>
                <button
                  onClick={() => setActiveTab("info")}
                  style={tabButtonStyle(activeTab === "info")}
                >
                  ℹ️ {t("info")}
                </button>
              </div>

              {tutorialBlock5Active && (
                <TutorialTooltip
                  blockLabel={t('tutorialBlock6Label') || 'Блок 6'}
                  stepLabel={t(`tutorialStep${Math.min(tutorialTourStep + 1, 5)}Label`) || `Шаг ${Math.min(tutorialTourStep + 1, 5)}`}
                  text={
                    tutorialTourStep === 0
                      ? t('tutorialProfileTabZones') || 'Здесь ваши зоны — созданные .ton-коллекции, в которых можно регистрировать субдомены.'
                      : tutorialTourStep === 1
                      ? t('tutorialProfileTabSubdomains') || 'Здесь ваши субдомены — уже созданные записи внутри зон.'
                      : tutorialTourStep === 2
                      ? t('tutorialProfileTabAuctions') || 'Здесь ваши активные аукционы — ставки и сроки завершения по Proxy-субдоменам.'
                      : tutorialTourStep === 3
                      ? t('tutorialProfileTabInfo') || 'Здесь общая информация о вашем профиле и балансе попыток.'
                      : t('tutorialChatHint') || 'Если какие-то проблемы — пишите в чат, вам ответят и помогут с проблемой.'
                  }
                  buttons={[{
                    label: tutorialTourStep < TUTORIAL_TAB_ORDER.length ? (t('tutorialNext') || 'Далее') : (t('tutorialFinish') || 'Завершить'),
                    primary: true,
                    onClick: handleTutorialTourNext,
                  }]}
                  style={{ position: 'static', width: '100%', maxWidth: 'none' }}
                />
              )}

              {/* FILTERS + VIEW TOGGLE */}
              {activeTab !== "info" && (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0 4px",
                    position: "relative",
                    zIndex: 100,
                  }}
                >
                  {/* Кнопка фильтра */}
                  <div style={{ position: "relative" }} ref={filtersButtonRef}>
                    <button
                      onClick={() => {
                        if (!filtersOpen && filtersButtonRef.current) {
                          const rect = filtersButtonRef.current.getBoundingClientRect();
                          const DROPDOWN_WIDTH = 320;
                          let left = rect.left;
                          left = Math.min(Math.max(left, 8), window.innerWidth - DROPDOWN_WIDTH - 8);
                          setFiltersDropdownPos({ top: rect.bottom + 8, left });
                        }
                        setFiltersOpen(!filtersOpen);
                      }}
                      title={t("filters") || "Фильтры"}
                      style={{
                        background: filtersOpen
                          ? `rgba(${isDark ? "255,215,0" : "59,130,246"}, 0.15)`
                          : "none",
                        border: `1px solid ${
                          filtersOpen ? colors.cyberpunk : colors.border
                        }`,
                        borderRadius: "6px",
                        color: filtersOpen ? colors.cyberpunk : colors.text,
                        cursor: "pointer",
                        padding: "6px 10px",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "12px",
                        fontFamily: "monospace",
                        transition: "all 0.2s",
                      }}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
                      </svg>
                      {t("filters") || "Filter"}
                    </button>

                    {/* Дропдаун фильтров — портал в body, см. комментарий у
                        filtersButtonRef выше. */}
                    {filtersOpen && filtersDropdownPos && createPortal(
                      <>
                        <div
                          onClick={(e) => {
                            // Портал теперь живёт в document.body, а не внутри
                            // панели виджета — без stopPropagation клик по
                            // фону (закрыть фильтры) всплывал бы дальше и
                            // попадал под "клик вне панели = закрыть весь
                            // виджет", так что закрывать приходилось дважды.
                            e.stopPropagation();
                            setFiltersOpen(false);
                          }}
                          style={{
                            position: "fixed",
                            top: 0,
                            left: 0,
                            right: 0,
                            bottom: 0,
                            zIndex: 1998,
                          }}
                        />
                        <div
                          style={{
                            position: "fixed",
                            top: `${filtersDropdownPos.top}px`,
                            left: `${filtersDropdownPos.left}px`,
                            zIndex: 1999,
                            width: "320px",
                            maxWidth: "calc(100vw - 16px)",
                            background: colors.dropdownBg,
                            border: `1px solid ${colors.dropdownBorder}`,
                            borderRadius: "8px",
                            boxShadow: `0 8px 30px ${colors.shadow}`,
                            padding: "12px",
                          }}
                        >
                          <SearchAndFilters
                            searchQuery={searchQuery}
                            setSearchQuery={setSearchQuery}
                            filters={filters}
                            setFilters={setFilters}
                            sortBy={sortBy}
                            setSortBy={setSortBy}
                            activeTab={activeTab}
                            colors={colors}
                            isDark={isDark}
                          />
                        </div>
                      </>,
                      document.body
                    )}
                  </div>

                  {/* Счётчик + переключатели вида */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    <span
                      style={{
                        fontSize: "11px",
                        color: colors.text,
                        opacity: 0.7,
                        fontFamily: "monospace",
                      }}
                    >
                      {activeTab === "zones" &&
                        `${getFilteredZones().length}/${getUserZones.length}`}
                      {activeTab === "subdomains" &&
                        `${getFilteredSubdomains().length}/${
                          subdomains.length
                        }`}
                      {activeTab === "auctions" &&
                        `${getFilteredAuctions().length}/${
                          activeAuctions.length
                        }`}
                    </span>
                    <button
                      onClick={() => setCardView("list")}
                      style={
                        cardView === "list"
                          ? viewToggleActiveStyle
                          : viewToggleBaseStyle
                      }
                      title={t("listView") || "Список"}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <line x1="8" y1="6" x2="21" y2="6" />
                        <line x1="8" y1="12" x2="21" y2="12" />
                        <line x1="8" y1="18" x2="21" y2="18" />
                        <line x1="3" y1="6" x2="3.01" y2="6" />
                        <line x1="3" y1="12" x2="3.01" y2="12" />
                        <line x1="3" y1="18" x2="3.01" y2="18" />
                      </svg>
                    </button>
                    <button
                      onClick={() => setCardView("swipe")}
                      style={
                        cardView === "swipe"
                          ? viewToggleActiveStyle
                          : viewToggleBaseStyle
                      }
                      title={t("swipeView") || "Лента"}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <rect x="2" y="4" width="20" height="16" rx="2" />
                        <polygon points="10 8 6 12 10 16" />
                        <polygon points="14 8 18 12 14 16" />
                      </svg>
                    </button>
                  </div>
                </div>
              )}

              {/* LIST VIEW */}

              {cardView === "list" && (
                <>
                  {/* ЗОНЫ */}
                  {/* blockchainLoading — общий флаг useBlockchainItems() на весь апп (см.
                      6e0fa22 в ManageDomainPage): держится true пока где-то ещё идёт
                      несвязанный фетч (напр. ActiveAuctions на другой странице), даже
                      когда список этого таба уже готов. Гейтим ещё и по пустоте самого
                      массива, чтобы спиннер не перекрывал уже отрендеренные данные. */}
                  {activeTab === "zones" && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px",
                        overflowY: "auto",
                        flex: 1,
                        minHeight: 0,
                        paddingRight: "6px",
                      }}
                    >
                      {blockchainLoading && getUserZones.length === 0 ? (
                        <ScanProgressLoader
                          label={t("loadingZones") || "Загрузка данных..."}
                          percent={blockchainScanUi.percent}
                          statusText={blockchainScanUi.statusText}
                          textColor={colors.text}
                        />
                      ) : blockchainError ? (
                        <div
                          style={{
                            textAlign: "center",
                            padding: "20px",
                            color: "#f87171",
                          }}
                        >
                          <p>
                            {t("error")}: {blockchainError}
                          </p>
                        </div>
                      ) : getFilteredZones().length === 0 ? (
                        <div
                          style={{
                            textAlign: "center",
                            padding: "20px",
                            color: colors.text,
                            opacity: 0.7,
                          }}
                        >
                          <p>
                            {searchQuery || filters.zoneLengths.length > 0
                              ? t("noZonesMatchingFilters")
                              : t("noZones")}
                          </p>
                          <button
                            onClick={() => {
                              setIsExpanded(false);
                              setTimeout(() => {
                                navigateHash("#/create-collection");
                              }, 300);
                            }}
                            style={{
                              background: colors.primary,
                              color: isDark ? "#000" : "#fff",
                              border: "none",
                              outline: "none",
                              padding: "8px 16px",
                              borderRadius: "6px",
                              fontSize: "12px",
                              fontWeight: "600",
                              fontFamily: "monospace",
                              textTransform: "uppercase",
                              letterSpacing: "0.5px",
                              boxShadow: `0 0 8px ${colors.shadow}`,
                              transition: "all 0.3s ease",
                              cursor: "pointer",
                              marginTop: "10px",
                            }}
                          >
                            {t("createFirstZone")}
                          </button>
                        </div>
                      ) : (
                        <>
                          {paginateList(getFilteredZones()).map((zone, idx) =>
                            renderZoneCard(zone, idx)
                          )}
                          {renderListPager(getFilteredZones().length)}
                        </>
                      )}
                    </div>
                  )}

                  {/* СУБ ДОМЕНЫ */}
                  {activeTab === "subdomains" && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px",
                        overflowY: "auto",
                        flex: 1,
                        minHeight: 0,
                        paddingRight: "6px",
                      }}
                    >
                      {bulkSelectionMode && (
                        <div
                          style={{
                            position: "sticky" as const,
                            top: 0,
                            zIndex: 4,
                            display: "flex",
                            flexDirection: "column" as const,
                            gap: "8px",
                            padding: "10px 12px",
                            borderRadius: "10px",
                            border: `1px solid ${colors.primary}`,
                            background: colors.secondaryBg,
                            boxShadow: `0 2px 10px ${colors.shadow}`,
                          }}
                        >
                          <span style={{ fontSize: "13px", color: colors.text, fontWeight: 600 }}>
                            {t("bulkTransferSelectedLabel") || "Выбрано"}: {bulkSelectedAddresses.size}
                          </span>
                          {/* Порядок: Выставить на продажу (1) → Передать (2) →
                              Отмена (3). Продажа — на всю ширину, остальные два —
                              сеткой 2 колонки, чтобы плашка не была высокой (фидбек 2026-12-20). */}
                          <button
                            onClick={openBulkSaleModal}
                            disabled={bulkSelectedAddresses.size === 0}
                            style={{
                              width: "100%",
                              padding: "10px",
                              borderRadius: "8px",
                              border: "none",
                              background: bulkSelectedAddresses.size === 0 ? colors.border : colors.primary,
                              color: "#FFFFFF",
                              fontSize: "13px",
                              fontWeight: 700,
                              cursor: bulkSelectedAddresses.size === 0 ? "default" : "pointer",
                            }}
                          >
                            {t("bulkSaleButton") || "Выставить на продажу"}
                          </button>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                            <button
                              onClick={() => setBulkTransferModalOpen(true)}
                              disabled={bulkSelectedAddresses.size === 0}
                              style={{
                                padding: "9px",
                                borderRadius: "8px",
                                border: "none",
                                background: bulkSelectedAddresses.size === 0 ? colors.border : colors.primary,
                                color: "#FFFFFF",
                                fontSize: "12px",
                                fontWeight: 700,
                                cursor: bulkSelectedAddresses.size === 0 ? "default" : "pointer",
                              }}
                            >
                              {t("transferButton") || "Передать"}
                            </button>
                            <button
                              onClick={exitBulkSelectionMode}
                              style={{
                                padding: "9px",
                                borderRadius: "8px",
                                border: `1px solid ${colors.border}`,
                                background: "transparent",
                                color: colors.text,
                                fontSize: "12px",
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              {t("cancel") || "Отмена"}
                            </button>
                          </div>
                        </div>
                      )}
                      {blockchainLoading && subdomains.length === 0 ? (
                        <ScanProgressLoader
                          label={t("loadingSubdomains") || "Загрузка данных..."}
                          percent={blockchainScanUi.percent}
                          statusText={blockchainScanUi.statusText}
                          textColor={colors.text}
                        />
                      ) : blockchainError ? (
                        <div
                          style={{
                            textAlign: "center",
                            padding: "20px",
                            color: "#f87171",
                          }}
                        >
                          <p>
                            {t("error")}: {blockchainError}
                          </p>
                        </div>
                      ) : getFilteredSubdomains().length === 0 ? (
                        <div
                          style={{
                            textAlign: "center",
                            padding: "20px",
                            color: colors.text,
                            opacity: 0.7,
                          }}
                        >
                          <p>
                            {searchQuery ||
                            filters.zoneLengths.length > 0 ||
                            filters.subdomainLengths.length > 0
                              ? t("noSubdomainsMatchingFilters")
                              : t("noSubdomains")}
                          </p>
                          <button
                            onClick={() => {
                              setIsExpanded(false);
                              setTimeout(() => {
                                navigateHash("#/add-subdomain");
                              }, 300);
                            }}
                            style={{
                              background: colors.primary,
                              color: isDark ? "#000" : "#fff",
                              border: "none",
                              outline: "none",
                              padding: "8px 16px",
                              borderRadius: "6px",
                              fontSize: "12px",
                              fontWeight: "600",
                              fontFamily: "monospace",
                              textTransform: "uppercase",
                              letterSpacing: "0.5px",
                              boxShadow: `0 0 8px ${colors.shadow}`,
                              transition: "all 0.3s ease",
                              cursor: "pointer",
                              marginTop: "10px",
                            }}
                          >
                            {t("createFirstSubdomain")}
                          </button>
                        </div>
                      ) : (
                        <>
                          {paginateList(getFilteredSubdomains()).map(
                            (subdomain, idx) => renderSubdomainCard(subdomain, idx)
                          )}
                          {renderListPager(getFilteredSubdomains().length)}
                        </>
                      )}
                    </div>
                  )}

                  {/* АУКЦИОНЫ */}
                  {activeTab === "auctions" && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px",
                        overflowY: "auto",
                        flex: 1,
                        minHeight: 0,
                        paddingRight: "6px",
                      }}
                    >
                      {blockchainLoading && activeAuctions.length === 0 ? (
                        <ScanProgressLoader
                          label={t("loadingAuctions") || "Загрузка данных..."}
                          percent={blockchainScanUi.percent}
                          statusText={blockchainScanUi.statusText}
                          textColor={colors.text}
                        />
                      ) : auctionsLoading ? (
                        <ScanProgressLoader
                          label={t("loadingAuctions") || "Загрузка данных..."}
                          percent={
                            auctionsScanProgress.total > 0
                              ? Math.round(
                                  (auctionsScanProgress.done /
                                    auctionsScanProgress.total) *
                                    100
                                )
                              : 0
                          }
                          statusText={
                            auctionsScanProgress.total > 0
                              ? `Проверено ${auctionsScanProgress.done} из ${auctionsScanProgress.total} субдоменов, найдено активных аукционов: ${auctionsScanProgress.found}`
                              : undefined
                          }
                          textColor={colors.text}
                        />
                      ) : getFilteredAuctions().length === 0 ? (
                        <div
                          style={{
                            textAlign: "center",
                            padding: "20px",
                            color: colors.text,
                            opacity: 0.7,
                          }}
                        >
                          <p>
                            {searchQuery
                              ? t("noAuctionsMatchingFilters")
                              : t("noAuctions")}
                          </p>
                          <button
                            onClick={() => {
                              setIsExpanded(false);
                              setTimeout(() => {
                                navigateHash("/#/add-subdomain");
                              }, 300);
                            }}
                            style={{
                              background: colors.primary,
                              color: isDark ? "#000" : "#fff",
                              border: "none",
                              outline: "none",
                              padding: "8px 16px",
                              borderRadius: "6px",
                              fontSize: "12px",
                              fontWeight: "600",
                              fontFamily: "monospace",
                              textTransform: "uppercase",
                              letterSpacing: "0.5px",
                              boxShadow: `0 0 8px ${colors.shadow}`,
                              transition: "all 0.3s ease",
                              cursor: "pointer",
                              marginTop: "10px",
                            }}
                          >
                            {t("createAuction")}
                          </button>
                        </div>
                      ) : (
                        <>
                          {paginateList(getFilteredAuctions()).map(
                            (auction, idx) => renderAuctionCard(auction, idx)
                          )}
                          {renderListPager(getFilteredAuctions().length)}
                        </>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* SWIPE VIEW */}
              {activeTab !== "info" && cardView === "swipe" && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    flex: 1,
                    minHeight: 0,
                    overflow: "hidden",
                    position: "relative",
                  }}
                >
                  {swipeItems.length === 0 ? (
                    <div
                      style={{
                        textAlign: "center",
                        padding: "20px",
                        color: colors.text,
                        opacity: 0.7,
                        marginTop: "40px",
                      }}
                    >
                      <p>{t("noItems") || "Нет элементов для отображения"}</p>
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          flex: 1,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: "100%",
                          overflow: "hidden",
                          position: "relative",
                        }}
                      >
                        {swipeItems.length > 1 && (
                          <button
                            onClick={() =>
                              setSwipeIndex(
                                (prev) =>
                                  (prev - 1 + swipeItems.length) %
                                  swipeItems.length
                              )
                            }
                            style={{
                              position: "absolute",
                              left: 0,
                              top: "50%",
                              transform: "translateY(-50%)",
                              background: "none",
                              border: "none",
                              color: colors.cyberpunk,
                              fontSize: "28px",
                              cursor: "pointer",
                              zIndex: 10,
                              padding: "8px",
                            }}
                          >
                            ◀
                          </button>
                        )}

                        <div
                          style={{
                            width: "90%",
                            maxWidth: "340px",
                            transition: "transform 0.3s ease",
                          }}
                        >
                          {swipeItems[swipeIndex] &&
                            swipeRenderer(swipeItems[swipeIndex], swipeIndex)}
                        </div>

                        {swipeItems.length > 1 && (
                          <button
                            onClick={() =>
                              setSwipeIndex(
                                (prev) => (prev + 1) % swipeItems.length
                              )
                            }
                            style={{
                              position: "absolute",
                              right: 0,
                              top: "50%",
                              transform: "translateY(-50%)",
                              background: "none",
                              border: "none",
                              color: colors.cyberpunk,
                              fontSize: "28px",
                              cursor: "pointer",
                              zIndex: 10,
                              padding: "8px",
                            }}
                          >
                            ▶
                          </button>
                        )}
                      </div>

                      {swipeItems.length > 1 && (
                        <div
                          style={{
                            display: "flex",
                            gap: "6px",
                            padding: "8px 0 4px",
                          }}
                        >
                          {swipeItems.map((_, i) => (
                            <div
                              key={i}
                              onClick={() => setSwipeIndex(i)}
                              style={{
                                width: "8px",
                                height: "8px",
                                borderRadius: "50%",
                                background:
                                  i === swipeIndex
                                    ? colors.cyberpunk
                                    : colors.border,
                                cursor: "pointer",
                                transition: "background 0.2s",
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* INFO TAB — [KEEP] Бэкенд (useUser) без изменений */}
              {activeTab === "info" && (
                <div
                  className="scrollPartWrapper"
                  style={{
                    overflow: "scroll",
                    height: "100%",
                  }}
                >
                  <div>
                    <p
                      style={{
                        margin: "0 0 12px 0",
                        fontSize: "13px",
                        color: colors.text,
                        fontWeight: "600",
                        fontFamily: "monospace",
                      }}
                    >
                      📊 {t("statistics")}:
                    </p>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                        fontSize: "13px",
                        color: colors.text,
                        opacity: 0.8,
                        fontFamily: "monospace",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("totalZones")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: colors.cyberpunk,
                          }}
                        >
                          {profitStats.totalZones}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("proxyZones")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#4caf50",
                          }}
                        >
                          {profitStats.proxyZones}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("sbtZones")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#3b82f6",
                          }}
                        >
                          {profitStats.sbtZones}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("totalSubdomains")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: colors.cyberpunk,
                          }}
                        >
                          {profitStats.totalSubdomains}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("proxySubdomains")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#4caf50",
                          }}
                        >
                          {profitStats.proxySubdomains}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("sbtSubdomains")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#3b82f6",
                          }}
                        >
                          {profitStats.sbtSubdomains}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          marginTop: "12px",
                          paddingTop: "12px",
                          borderTop: `1px solid ${colors.border}`,
                        }}
                      >
                        <span>{t("activeAuctions")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: colors.cyberpunk,
                          }}
                        >
                          {activeAuctions.length}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          marginTop: "12px",
                          paddingTop: "12px",
                          borderTop: `1px solid ${colors.border}`,
                        }}
                      >
                        <span style={{ fontWeight: "600" }}>
                          {t("totalZoneSpending")}:
                        </span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: colors.cyberpunk,
                          }}
                        >
                          {profitStats.totalZoneSpending.toFixed(2)}{" "}
                          <img
                            src={TonLogo}
                            alt="TON"
                            style={{ width: "16px", height: "16px" }}
                          />
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("proxyZoneSpending")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#4caf50",
                          }}
                        >
                          {profitStats.proxyZoneSpending.toFixed(2)}{" "}
                          <img
                            src={TonLogo}
                            alt="TON"
                            style={{ width: "16px", height: "16px" }}
                          />
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("sbtZoneSpending")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#3b82f6",
                          }}
                        >
                          {profitStats.sbtZoneSpending.toFixed(2)}{" "}
                          <img
                            src={TonLogo}
                            alt="TON"
                            style={{ width: "16px", height: "16px" }}
                          />
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("totalSubdomainSpending")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: colors.cyberpunk,
                          }}
                        >
                          {profitStats.totalSubdomainSpending.toFixed(2)}{" "}
                          <img
                            src={TonLogo}
                            alt="TON"
                            style={{ width: "16px", height: "16px" }}
                          />
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("proxySubdomainSpending")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#4caf50",
                          }}
                        >
                          {profitStats.proxySubdomainSpending.toFixed(2)}{" "}
                          <img
                            src={TonLogo}
                            alt="TON"
                            style={{ width: "16px", height: "16px" }}
                          />
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{t("sbtSubdomainSpending")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#3b82f6",
                          }}
                        >
                          {profitStats.sbtSubdomainSpending.toFixed(2)}{" "}
                          <img
                            src={TonLogo}
                            alt="TON"
                            style={{ width: "16px", height: "16px" }}
                          />
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          marginTop: "12px",
                          paddingTop: "12px",
                          borderTop: `1px solid ${colors.border}`,
                        }}
                      >
                        <span style={{ fontWeight: "600" }}>
                          {t("totalProfit")}:
                        </span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#10b981",
                          }}
                        >
                          {zoneProfitLoading
                            ? "…"
                            : (zoneProfit ?? 0).toFixed(2)}{" "}
                          <img
                            src={TonLogo}
                            alt="TON"
                            style={{ width: "16px", height: "16px" }}
                          />
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          marginTop: "12px",
                          paddingTop: "12px",
                          borderTop: `1px solid ${colors.border}`,
                        }}
                      >
                        <span>{t("registrationDate")}:</span>
                        <span
                          style={{
                            fontWeight: "600",
                            color: colors.cyberpunk,
                          }}
                        >
                          {user?.registrationDate
                            ? new Date(
                                user.registrationDate
                              ).toLocaleDateString("ru-RU")
                            : user?.createdAt
                            ? new Date(user.createdAt).toLocaleDateString(
                                "ru-RU"
                              )
                            : "-"}
                        </span>
                      </div>

                      <PaymentAttemptsSection
                        address={address}
                        colors={colors}
                        isDark={isDark}
                        onBeforeNavigate={() => setIsExpanded(false)}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* FOOTER */}
              <div
                style={{
                  paddingTop: "12px",
                  borderTop: `1px solid ${colors.border}`,
                  fontSize: "11px",
                  color: colors.text,
                  opacity: 0.6,
                  textAlign: "center",
                  lineHeight: "1.5",
                  fontFamily: "monospace",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "end",
                }}
              >
                <button
                  onClick={refreshAllData}
                  style={{
                    background: "none",
                    border: "none",
                    color: colors.cyberpunk,
                    cursor: "pointer",
                    fontSize: "12px",
                    textDecoration: "underline",
                    fontFamily: "monospace",
                    marginTop: "5px",
                    fontWeight: "900",
                  }}
                >
                  🔄 {t("refreshData")}
                </button>
              </div>
            </div>
          ) : (
            /* НЕ ПОДКЛЮЧЕН */
            <div
              style={{
                padding: "20px",
                backgroundColor: colors.secondaryBg,
                borderRadius: "8px",
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: "48px", marginBottom: "12px" }}>🔐</div>
              <p
                style={{
                  margin: "0 0 8px 0",
                  fontSize: "14px",
                  fontWeight: "600",
                  color: colors.text,
                  fontFamily: "monospace",
                }}
              >
                {t("accessRestricted")}
              </p>
              <p
                style={{
                  margin: "0",
                  fontSize: "12px",
                  color: colors.text,
                  opacity: 0.7,
                  lineHeight: "1.5",
                }}
              >
                {t("connectWalletForHistory")}
              </p>
            </div>
          )}
        </div>
      </div>

      {isExpanded && (
        <div
          onClick={() => setIsExpanded(false)}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.3)",
            zIndex: 998,
          }}
        />
      )}

      <style>{`
        :global(.ton-connect-button) {
          width: 100%;
          padding: 10px 12px !important;
          background: ${colors.primary} !important;
          border: none !important;
          border-radius: 8px !important;
          color: ${isDark ? "black" : "white"} !important;
          font-weight: 600 !important;
          font-size: 13px !important;
          cursor: pointer !important;
          transition: all 0.3s ease !important;
          box-shadow: 0 4px 12px ${colors.shadow} !important;
          font-family: monospace !important;
          textTransform: uppercase !important;
          letterSpacing: 0.5px !important;
        }
        :global(.ton-connect-button:hover) {
          background: ${colors.accent} !important;
          box-shadow: 0 6px 20px ${colors.shadow} !important;
          transform: translateY(-2px) !important;
        }
        button[style*="background: linear-gradient"]:hover {
          transform: translateY(-2px) !important;
          box-shadow: 0 4px 12px ${colors.shadow} !important;
          filter: brightness(1.1);
        }
        button[style*="background: linear-gradient"]:active {
          transform: translateY(0) !important;
          boxShadow: 0 2px 6px ${colors.shadow} !important;
        }
      `}</style>
    </>
  );
};

export default ProfileWidget;
