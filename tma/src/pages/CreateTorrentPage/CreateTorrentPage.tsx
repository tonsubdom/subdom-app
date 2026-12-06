// tma/src/pages/CreateTorrentPage/CreateTorrentPage.tsx
//
// "Создать торрент" — загрузить файлы, выбрать провайдеров TON Storage,
// получить bagID, оплатить провайдерам (реальный storage-contract на чейне,
// см. utils/storageContract.ts) и опционально сразу привязать bagID в
// DNS-запись домена. Провайдеров берём напрямую с mytonprovider.org (у них
// Access-Control-Allow-Origin: *, прокси через свой бэкенд не нужен). Само
// создание bag'а — через subdom-server -> tonutils-storage демон
// (см. storage-daemon/, subdom-server/src/utils/storageDaemon.ts).
//
// Заливка — чанками с докачкой (POST /api/storage/upload-chunk +
// /api/storage/finalize), не одним fetch: при лимите 2GB/файл обрыв сети
// на середине означал бы начинать всё заново. sessionId — детерминированный
// хеш от списка выбранных файлов (см. computeSessionId ниже), поэтому даже
// без localStorage повторный выбор тех же файлов после сбоя/релоада сам
// попадает в ту же сессию и продолжает с места обрыва (см. GET
// /api/storage/upload-status).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useTonAddress, useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { Page } from '@/components/Page';
import { useTheme } from '@/contexts/ThemeContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { AppDispatch } from '@/store/store';
import { setStorageRecord } from '@/store/dns/dnsRecordsSlice';
import { resolveDomainNftAddress, fetchSiteAndStorageRecords, fetchAllOwnerDnsText } from '@/services/ownerMetaService';
import {
  calculateStorageCostNanoTon,
  prepareStorageDeal,
  ratePerMbDayFromMyTonProviderPrice,
  toTonConnectMessage,
  tonscanAddressUrl,
  type StorageProviderDeal,
} from '@/utils/storageContract';
import { Address } from '@ton/core';
import { useTutorial } from '@/contexts/TutorialContext';
import { TutorialTooltip } from '@/components/Tutorial/TutorialTooltip';
import { TransactionService } from '@/services/transactionService';
import { track } from '@/utils/analytics';
import { apiService } from '@/services/api';
import { shareUrl } from '@/utils/urlParams';
import { MiniAppLinkGenerator } from '@/utils/miniAppLinks';
import TonLogo from '@/components/Header/ton.svg';
import searchDog from '@/pages/ManageDomainPage/img/searchDog.gif';
import { encodeDomainForChain, decodeDomainForDisplay } from '@/utils/domainPunycode';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

interface ProviderTelemetry {
  cpu_name?: string;
  cpu_number?: number;
  total_ram?: number; // GB
  usage_ram?: number; // GB
  ram_usage_percent?: number;
  total_provider_space?: number; // GB
  used_provider_space?: number; // GB
  qd64_disk_read_speed?: string;
  qd64_disk_write_speed?: string;
  speedtest_download?: number; // bit/s
  speedtest_upload?: number; // bit/s
  speedtest_ping?: number; // ms
  isp?: string;
}

interface Provider {
  pubkey: string;
  address: string;
  uptime: number;
  rating: number;
  price: number; // nanoTON — стоимость хранения 200 ГБ за 30 дней (см. utils/storageContract.ts)
  max_span: number; // секунды
  max_bag_size_bytes: number;
  location: { country: string; city: string };
  telemetry?: ProviderTelemetry;
}

interface BagFileInfo {
  index: number;
  name: string;
  size: number;
  // Реальный результат санитизации на бэкенде (POST /api/storage/finalize),
  // не догадка по расширению — см. GET /api/storage/details. null = bag не
  // создавался через наш finalize (чужой/скачанный) или залит до появления
  // этой фичи (2026-11-28) — в обоих случаях нечего честно показать как
  // "очищено".
  sanitization?: { category: 'media' | 'document' | 'none'; sanitized: boolean } | null;
}

interface BagDetails {
  bag_id: string;
  size: number;
  piece_size: number;
  bag_size: number;
  merkle_hash: string;
  downloaded?: number;
  completed?: boolean;
  active?: boolean;
  files?: BagFileInfo[];
}

async function fetchProviders(): Promise<Provider[]> {
  const res = await fetch('https://mytonprovider.org/api/v1/providers/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filters: { uptime_gt_percent: 20 },
      sort: { column: 'rating', order: 'desc' },
      exact: [],
      limit: 50,
      offset: 0,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data.providers || [];
}

function freeSpaceGb(p: Provider): number {
  if (!p.telemetry?.total_provider_space || p.telemetry.used_provider_space === undefined) return 0;
  return p.telemetry.total_provider_space - p.telemetry.used_provider_space;
}

function formatSpace(gb: number): string {
  if (!gb) return '—';
  return gb >= 1024 ? (gb / 1024).toFixed(1) + ' ТБ' : gb.toFixed(0) + ' ГБ';
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return (bytes / 1024 ** 3).toFixed(2) + ' ГБ';
  if (bytes >= 1024 ** 2) return (bytes / 1024 ** 2).toFixed(2) + ' МБ';
  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' КБ';
  return bytes + ' Б';
}

// Зеркало IMAGE_EXTENSIONS/AV_EXTENSIONS из subdom-server/src/utils/
// fileSanitize.ts — список форматов, которые бэкенд реально очищает от
// метаданных (exiftool/ffmpeg) перед публикацией в TON Storage, см. Log.md
// 2026-11-28. Два разных workspace (tma — фронт, subdom-server — бэкенд),
// общего модуля между ними нет — список продублирован здесь осознанно; при
// изменении охвата на бэкенде обновить и тут.
const SANITIZED_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.tiff', '.tif', '.gif', '.bmp',
  '.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg', '.opus', '.mp4', '.mov', '.mkv', '.webm', '.avi',
  '.pdf', '.docx', '.xlsx', '.pptx',
]);

function isSanitizedFileName(name: string): boolean {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return false;
  return SANITIZED_EXTENSIONS.has(name.slice(dot).toLowerCase());
}

function formatTon(nanoTon: bigint | number): string {
  const n = typeof nanoTon === 'bigint' ? Number(nanoTon) : nanoTon;
  const ton = n / 1e9;
  if (ton === 0) return '0';
  if (ton < 0.001) return ton.toFixed(6);
  if (ton < 1) return ton.toFixed(4);
  return ton.toFixed(2);
}

// ====== ЧАНКОВАЯ ЗАЛИВКА С ДОКАЧКОЙ ======
const CHUNK_SIZE = 5 * 1024 * 1024; // 5MB — backend принимает до 8MB на чанк, запас на неточности
const CHUNK_RETRIES = 4;

// Детерминированный ID сессии заливки — от списка (имя+размер+lastModified)
// выбранных файлов. Не localStorage: если юзер после обрыва/релоада заново
// перетащит те же файлы, sessionId совпадёт сам собой, и upload-status
// вернёт уже принятые байты — заливка продолжится, а не начнётся с нуля.
async function computeSessionId(files: File[]): Promise<string> {
  const manifest = files.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join('|');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(manifest));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchUploadStatus(sessionId: string): Promise<Record<string, number>> {
  const res = await fetch(`${API_BASE_URL}/api/storage/upload-status?sessionId=${sessionId}`);
  if (!res.ok) throw new Error(`Не удалось получить статус заливки: HTTP ${res.status}`);
  const data = await res.json();
  return data.received || {};
}

async function uploadChunkWithRetry(sessionId: string, file: File, offset: number): Promise<number> {
  const end = Math.min(offset + CHUNK_SIZE, file.size);
  const blob = file.slice(offset, end);

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= CHUNK_RETRIES; attempt++) {
    try {
      const formData = new FormData();
      formData.append('sessionId', sessionId);
      formData.append('fileName', file.name);
      formData.append('offset', String(offset));
      formData.append('chunk', blob);

      const res = await fetch(`${API_BASE_URL}/api/storage/upload-chunk`, {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      return data.receivedBytes as number;
    } catch (e) {
      lastError = e;
      if (attempt < CHUNK_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      }
    }
  }
  throw lastError;
}

/**
 * Заливает один файл чанками начиная с resumeFromBytes (уже принятое на
 * бэкенде количество байт) — при обрыве где-то в середине откатывается на
 * один чанк назад от последнего известного смещения: последняя запись
 * могла быть не завершена физически, а перезапись того же чанка безопасна
 * (backend пишет строго по offset, не аппендит вслепую).
 */
async function uploadFileResumable(
  sessionId: string,
  file: File,
  resumeFromBytes: number,
  onProgress: (uploadedBytes: number) => void
): Promise<void> {
  let offset = resumeFromBytes;
  if (offset > 0 && offset < file.size) {
    const chunkIndex = Math.floor(offset / CHUNK_SIZE);
    offset = Math.max(0, (chunkIndex - 1) * CHUNK_SIZE);
  }
  onProgress(offset);
  while (offset < file.size) {
    const receivedBytes = await uploadChunkWithRetry(sessionId, file, offset);
    offset = receivedBytes;
    onProgress(offset);
  }
}

type SortField = 'rating' | 'price' | 'uptime' | 'freeSpace';
const TABS = ['create', 'download'] as const;
type Tab = typeof TABS[number];

const BAG_ID_RE = /^[0-9a-fA-F]{64}$/;

const CreateTorrentPage: React.FC = () => {
  const { currentTheme } = useTheme();
  const isDark = currentTheme === 'dark';
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const dispatch = useDispatch<AppDispatch>();
  const [tonConnectUI] = useTonConnectUI();
  const userAddress = useTonAddress();
  const wallet = useTonWallet();
  const tutorial = useTutorial();
  const isTestnet = wallet?.account?.chain === '-3';

  const [tab, setTab] = useState<Tab>('create');

  const [providers, setProviders] = useState<Provider[]>([]);
  const [providersLoading, setProvidersLoading] = useState(true);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [selectedProviders, setSelectedProviders] = useState<string[]>([]);
  const [providerCount, setProviderCount] = useState<number>(3);
  const [sortField, setSortField] = useState<SortField>('rating');
  const [sortDesc, setSortDesc] = useState(true);

  const [files, setFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [description, setDescription] = useState('');
  const [days, setDays] = useState<number>(30);
  // Текстовый буфер поля "дней" — отдельно от числового days. Раньше
  // value={days} + onChange, который сразу коэрсил '' в 1 через `|| 1`,
  // не давал очистить поле: стирание цифр мгновенно откатывалось на "1",
  // и дальше юзер печатал новое число ПОСЛЕ этой приклеенной "1". Теперь
  // поле свободно редактируется как текст, число фиксируется на blur.
  const [daysInput, setDaysInput] = useState<string>('30');

  const [creating, setCreating] = useState(false);
  const [uploadedBytes, setUploadedBytes] = useState(0);
  // Какой файл из многофайловой заливки грузится прямо сейчас — на одном
  // большом файле прогресс-бар и так показывает движение, но при 10-50
  // файлах юзер видит только общую сумму байт и не понимает, идёт ли
  // реальная работа или заливка подвисла на одном из файлов.
  const [currentUploadFile, setCurrentUploadFile] = useState<{ index: number; total: number; name: string } | null>(null);
  // Отдельная стадия "обработка" — заливка чанков уже завершена (100%), но
  // бэкенд ещё очищает метаданные (exiftool/ffmpeg/qpdf) перед createBag(),
  // это может занять заметно дольше секунды на больших аудио/видео/PDF.
  // Без отдельного индикатора юзер видел бы "зависшую" на 100% заливку и
  // мог бы тыкать кнопку повторно, думая что она не работает.
  const [finalizing, setFinalizing] = useState(false);
  // Дровер-раскрытие длинных пояснений про санитизацию/риски — по умолчанию
  // свёрнуто (короткий лейбл + значок "i"), чтобы не перегружать внимание
  // юзера на основном шаге; кто хочет — сам раскроет и прочитает.
  const [showSanitizationInfo, setShowSanitizationInfo] = useState(false);
  const [showDownloadRiskInfo, setShowDownloadRiskInfo] = useState(false);
  const [bagId, setBagId] = useState<string | null>(null);
  const [bagDetails, setBagDetails] = useState<BagDetails | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  const [bindImmediately, setBindImmediately] = useState(false);
  const [domainInput, setDomainInput] = useState('');
  const [binding, setBinding] = useState(false);
  const [bindResult, setBindResult] = useState<'success' | 'error' | null>(null);
  const [bindMessage, setBindMessage] = useState<string | null>(null);

  const [dealPreparing, setDealPreparing] = useState(false);
  const [dealError, setDealError] = useState<string | null>(null);
  const [dealContractAddress, setDealContractAddress] = useState<Address | null>(null);
  const [dealSent, setDealSent] = useState(false);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [bagIdCopied, setBagIdCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [shareModalBagId, setShareModalBagId] = useState<string | null>(null);
  // Домен, к которому привязан именно этот bagId (если привязка была) —
  // известен только для своего только что созданного торрента (из
  // domainInput/bindResult после finalizeDealSuccess), для чужого
  // скачанного bagId всегда undefined.
  const [shareModalDomain, setShareModalDomain] = useState<string | null>(null);
  // Отправлено личным сообщением через бота (а не через нативный share
  // sheet) — см. handleShareToTelegram, POST /api/storage/share-via-bot.
  const [botShareSent, setBotShareSent] = useState(false);

  // ====== ВКЛАДКА "ЗАГРУЗИТЬ" (скачивание уже существующего bagID) ======
  const [downloadInput, setDownloadInput] = useState('');
  const [downloadResolving, setDownloadResolving] = useState(false);
  const [downloadBagId, setDownloadBagId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadDetails, setDownloadDetails] = useState<BagDetails | null>(null);
  const [downloadStalled, setDownloadStalled] = useState(false);
  // Блокчейн-профиль домена/субдомена (аватар/название/описание/категория) —
  // только когда ввод резолвился как домен (не как сырой bagID — у него
  // профиля нет, это не NFT-адрес). Даёт контекст "что это" перед тем, как
  // юзер скачает содержимое — по прямому запросу юзера.
  const [downloadDomainProfile, setDownloadDomainProfile] = useState<{
    title: string | null;
    description: string | null;
    category: string | null;
    avatarUrl: string | null;
  } | null>(null);
  // Пришли по диплинку из бота с уже готовым значением (?bagId=&tab=download)
  // — акцент на кнопку "Загрузить", юзеру остаётся только нажать её.
  const [downloadButtonPulse, setDownloadButtonPulse] = useState(false);
  // Пришли по диплинку на вкладку "Загрузить", но без значения (?tab=download
  // без bagId — см. фолбэк в DeeplinkHandler.ts на случай, если разбор
  // startapp-параметра выше по цепочке не долетел с готовым bagID/доменом) —
  // явно просим ввести вручную, а не молча оставляем пустой инпут без
  // объяснений, откуда юзер вообще тут оказался.
  const [showManualEntryHint, setShowManualEntryHint] = useState(false);
  const downloadPollRef = useRef<number | null>(null);
  const downloadProgressRef = useRef<{ bytes: number; sinceMs: number }>({ bytes: 0, sinceMs: 0 });

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchProviders()
      .then((list) => setProviders(list))
      .catch((e) => setProvidersError(e?.message || 'Ошибка загрузки провайдеров'))
      .finally(() => setProvidersLoading(false));
  }, []);

  // Автоподбор топ-N провайдеров (по рейтингу — независимо от текущей
  // сортировки таблицы) при загрузке списка и при смене желаемого
  // количества источников. Юзер может дальше вручную донастроить чекбоксами
  // ниже — эффект не трогает выбор, пока сам providerCount не поменяется.
  useEffect(() => {
    if (providers.length === 0) return;
    const topByRating = [...providers].sort((a, b) => b.rating - a.rating);
    setSelectedProviders(topByRating.slice(0, providerCount).map((p) => p.pubkey));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providers, providerCount]);

  const toggleProvider = (pubkey: string) => {
    setSelectedProviders((prev) =>
      prev.includes(pubkey) ? prev.filter((k) => k !== pubkey) : [...prev, pubkey]
    );
  };

  // domain приходит с карточки конкретной зоны/субдомена в ProfileWidget
  // (handleCreateTorrent) — сразу подставляет имя в поле привязки и включает
  // чекбокс, а не пустую форму без параметров.
  useEffect(() => {
    const params = searchParams;
    const domainFromUrl = params.get('domain');
    if (domainFromUrl) {
      setDomainInput(domainFromUrl);
      setBindImmediately(true);
    }

    // Кнопка "Поделиться"/уведомления бота (см. DeeplinkUtils.generateTorrentDownloadLink
    // на бэкенде, DeeplinkHandler.tsx) — сразу открывает вкладку "Загрузить"
    // с вбитым bagID (или доменом — handleDownloadStart резолвит оба
    // формата сам, поэтому регэксп на bagID тут больше не гейт). Раньше
    // тут же вызывался handleDownloadStart() автоматически — юзер видел
    // "Скачивается X/X" ещё до того, как сам что-то нажал (бэкенд реально
    // стартовал закачку через /api/storage/download при каждом заходе по
    // ссылке). Теперь только подставляем значение — жмёт "Загрузить" сам.
    const bagIdFromUrl = params.get('bagId');
    if (params.get('tab') === 'download') {
      setTab('download');
      if (bagIdFromUrl) {
        setDownloadInput(bagIdFromUrl);
        setDownloadButtonPulse(true);
      } else {
        setShowManualEntryHint(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sortedProviders = useMemo(() => {
    const list = [...providers];
    const value = (p: Provider): number => {
      switch (sortField) {
        case 'rating':
          return p.rating;
        case 'price':
          return p.price;
        case 'uptime':
          return p.uptime;
        case 'freeSpace':
          return freeSpaceGb(p);
      }
    };
    list.sort((a, b) => (sortDesc ? value(b) - value(a) : value(a) - value(b)));
    return list;
  }, [providers, sortField, sortDesc]);

  const selectedProviderObjs = useMemo(
    () => providers.filter((p) => selectedProviders.includes(p.pubkey)),
    [providers, selectedProviders]
  );
  const totalBytes = useMemo(() => files.reduce((sum, f) => sum + f.size, 0), [files]);

  // Контракт платит бонус тому провайдеру, который прислал proof, из ОБЩЕГО
  // баланса контракта — то есть суммарное финансирование должно покрывать
  // ставку КАЖДОГО из выбранных провайдеров за весь срок, а не одну ставку
  // на всех (см. storage-contract.fc: bounty считается по rate_per_mb_day
  // конкретного провайдера, но списывается с общего contract_balance).
  const totalCostNanoTon = totalBytes > 0
    ? selectedProviderObjs.reduce(
        (sum, p) => sum + calculateStorageCostNanoTon(p.price, totalBytes, days),
        0n
      )
    : 0n;
  const oversizeProvider =
    selectedProviderObjs.length > 0 &&
    selectedProviderObjs.some((p) => totalBytes > p.max_bag_size_bytes);
  const oversizeProviderNames = selectedProviderObjs
    .filter((p) => totalBytes > p.max_bag_size_bytes)
    .map((p) => `${p.location?.country || '?'} (${formatBytes(p.max_bag_size_bytes)})`)
    .join(', ');

  // max_span провайдера (из mytonprovider.org) — реальный предел того,
  // сколько секунд он готов держать раздачу по ОДНОЙ сделке. Раньше это
  // поле передавалось в контракт (maxSpanSeconds), но нигде не сравнивалось
  // с выбранным "Сколько дней хранить" — можно было выбрать 10 лет у
  // провайдера, который реально держит сделки, скажем, месяц, и условия
  // сделки не соответствовали бы тому, что провайдер на самом деле обязался
  // выполнять.
  const SECONDS_PER_DAY = 86400;
  const exceedsMaxSpanProvider =
    selectedProviderObjs.length > 0 &&
    selectedProviderObjs.some((p) => days * SECONDS_PER_DAY > p.max_span);
  const exceedsMaxSpanProviderNames = selectedProviderObjs
    .filter((p) => days * SECONDS_PER_DAY > p.max_span)
    .map((p) => `${p.location?.country || '?'} (${Math.floor(p.max_span / SECONDS_PER_DAY)} ${t('createTorrentDays') || 'дн.'})`)
    .join(', ');

  const colors = {
    text: isDark ? '#F9FAFB' : '#1F2937',
    textSecondary: isDark ? '#9CA3AF' : '#6B7280',
    border: isDark ? '#374151' : '#E5E7EB',
    background: isDark ? '#1F2937' : '#FFFFFF',
    accent: isDark ? '#FFD700' : '#3B82F6',
    error: '#e53935',
    success: '#4ade80',
  };

  // Сумма + логотип монеты вместо текстового тикера — как в
  // PaymentAttemptsSection.tsx (карточки оплаченных попыток создания зон).
  const CoinAmount: React.FC<{ amount: string }> = ({ amount }) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
      {amount}
      <img src={TonLogo} alt="GRAM" style={{ width: '12px', height: '12px' }} />
    </span>
  );

  const tabButtonStyle = (active: boolean): React.CSSProperties => ({
    flex: 1,
    padding: '10px 12px',
    borderRadius: '10px',
    border: `1px solid ${active ? colors.accent : colors.border}`,
    background: active ? colors.accent : 'transparent',
    color: active ? (isDark ? '#000' : '#fff') : colors.text,
    fontWeight: 600,
    fontSize: '13px',
    cursor: 'pointer',
  });

  const sortButtonStyle = (active: boolean): React.CSSProperties => ({
    padding: '6px 10px',
    borderRadius: '8px',
    border: `1px solid ${active ? colors.accent : colors.border}`,
    background: active ? `${colors.accent}22` : 'transparent',
    color: active ? colors.accent : colors.textSecondary,
    fontWeight: 600,
    fontSize: '11px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  });

  // Триггер раскрывающейся подсказки (санитизация/риски) — по отзыву юзера
  // серая строка с кружком "i" не читалась как кликабельная. Жёлтая рамка +
  // заливка + шеврон делают её похожей на предупреждение, которое стоит
  // развернуть, а не на декоративный текст.
  const infoTriggerStyle = (open: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 10px',
    borderRadius: '8px',
    border: '1px solid #D97706',
    background: 'rgba(217,119,6,0.12)',
    marginBottom: open ? '6px' : '16px',
    cursor: 'pointer',
    userSelect: 'none',
  });

  // Переводы хранят список пунктов дровера санитизации как строки,
  // разделённые "\n" (один пункт — одна строка) — рендерим каждую как
  // отдельную строку с жирной точкой-маркером и отступом, а не сплошным
  // абзацем с "1)/2)" внутри текста.
  const renderBulletList = (text: string) => (
    <>
      {text.split('\n').filter(Boolean).map((line, i) => (
        <div key={i} style={{ display: 'flex', gap: '8px', marginBottom: '8px', alignItems: 'flex-start' }}>
          <span style={{ color: '#D97706', fontWeight: 700, flexShrink: 0 }}>•</span>
          <span>{line}</span>
        </div>
      ))}
    </>
  );

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '8px',
    border: `1px solid ${colors.border}`,
    background: 'transparent',
    color: colors.text,
    fontSize: '13px',
    marginBottom: '12px',
    boxSizing: 'border-box',
  };

  const primaryButtonStyle = (disabled: boolean): React.CSSProperties => ({
    width: '100%',
    padding: '12px 16px',
    borderRadius: '10px',
    border: 'none',
    background: disabled ? colors.border : colors.accent,
    // isDark ? '#000' : '#fff' ниже тюнинговано под контраст с ЯРКИМ
    // accent-цветом (жёлтый в тёмной теме, синий в светлой) — на серой
    // disabled-плашке (colors.border, нейтральный серый в обеих темах) это
    // давало плохой контраст в обоих направлениях (чёрный на тёмно-сером в
    // тёмной теме, белый на светло-сером в светлой — юзер поймал именно
    // тёмную тему). В disabled-состоянии используем обычный текстовый цвет
    // темы — он всегда контрастен относительно border того же цвета схемы.
    color: disabled ? colors.text : (isDark ? '#000' : '#fff'),
    fontWeight: 700,
    fontSize: '14px',
    cursor: disabled ? 'default' : 'pointer',
    marginTop: '8px',
  });

  // Общий блок "список файлов bag'а + Скачать все" — используется и на
  // вкладке "Создать" (сразу после заливки, файлы уже лежат на диске у
  // демона и раздаются, ждать оплаты провайдерам не нужно) и на вкладке
  // "Загрузить" (после того как демон докачал bag с пиров). "Скачать все"
  // зовёт новый /api/storage/download-all — бэкенд сам собирает zip на лету
  // (archiver, стримингом, без буферизации всего bag'а в памяти) из уже
  // лежащих на диске файлов. Это не то же самое, что приём стороннего
  // zip-архива при заливке (который осознанно не санитизируется, см. дровер
  // про безопасность скачивания выше) — тут контейнер собираем мы сами из
  // уже проверенного содержимого, новой поверхности атаки не добавляет.
  const TorrentFileList: React.FC<{ filesBagId: string; bagFiles: BagFileInfo[]; canDownload: boolean }> = ({
    filesBagId,
    bagFiles,
    canDownload,
  }) => (
    <div>
      {canDownload && bagFiles.length > 1 && (
        <a
          href={`${API_BASE_URL}/api/storage/download-all?bag_id=${encodeURIComponent(filesBagId)}`}
          target="_blank"
          rel="noopener noreferrer"
          style={{ ...primaryButtonStyle(false), textDecoration: 'none', display: 'block', textAlign: 'center', boxSizing: 'border-box' }}
        >
          📦 {t('createTorrentDownloadAllButton') || 'Скачать все'}
        </a>
      )}
      <div style={{ color: colors.text, fontWeight: 600, margin: '10px 0 6px' }}>
        {t('createTorrentDownloadFiles') || 'Файлы'}:
      </div>
      {bagFiles.map((f) => (
        <div
          key={f.index}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '6px 0',
            borderTop: `1px solid ${colors.border}`,
            gap: '8px',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
            {f.name}
          </span>
          {(() => {
            // Реальный статус с бэкенда (см. BagFileInfo.sanitization), не
            // догадка по расширению — отсутствие записи (null) трактуем как
            // "не очищено" (fail-safe), а не как отдельный третий статус.
            const info = f.sanitization;
            if (info?.sanitized) {
              return (
                <span
                  title={t('createTorrentSanitizedBadgeHintDownload') || 'Метаданные были очищены при публикации'}
                  style={{
                    fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '6px',
                    whiteSpace: 'nowrap', color: '#16A34A', background: 'rgba(22,163,74,0.12)',
                  }}
                >
                  ✓ {t('createTorrentSanitizedBadgeDownload') || 'метаданные очищены'}
                </span>
              );
            }
            return (
              <span
                title={t('createTorrentUnsanitizedBadgeHintDownload') || 'Формат не обрабатывается платформой — скачиваете на свой страх и риск'}
                style={{
                  fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '6px',
                  whiteSpace: 'nowrap', color: '#DC2626', background: 'rgba(220,38,38,0.12)',
                }}
              >
                ⚠ {t('createTorrentRiskBadgeDownload') || 'на свой риск'}
              </span>
            );
          })()}
          <span style={{ color: colors.textSecondary, whiteSpace: 'nowrap' }}>{formatBytes(f.size)}</span>
          {canDownload && (
            <a
              href={`${API_BASE_URL}/api/storage/download-file?bag_id=${encodeURIComponent(filesBagId)}&file=${encodeURIComponent(f.name)}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: colors.accent, whiteSpace: 'nowrap' }}
            >
              {t('createTorrentDownloadFile') || 'Скачать'} ⬇️
            </a>
          )}
        </div>
      ))}
    </div>
  );

  // Нумерованный заголовок шага — чтобы длинная форма читалась как 3
  // понятных действия, а не сплошная простыня полей.
  const StepHeader: React.FC<{ n: number; title: string; done?: boolean }> = ({ n, title, done }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '20px 0 10px 0' }}>
      <div
        style={{
          width: '24px',
          height: '24px',
          borderRadius: '50%',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '12px',
          fontWeight: 700,
          background: done ? colors.success : colors.accent,
          color: isDark ? '#000' : '#fff',
        }}
      >
        {done ? '✓' : n}
      </div>
      <div style={{ fontSize: '14px', fontWeight: 700, color: colors.text }}>{title}</div>
    </div>
  );

  // ====== DROPZONE ======
  const addFiles = (incoming: FileList | File[]) => {
    setFiles((prev) => [...prev, ...Array.from(incoming)]);
  };
  const removeFile = (idx: number) => setFiles((prev) => prev.filter((_, i) => i !== idx));

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  };

  // ====== СОЗДАНИЕ BAG'А ======
  const fetchBagDetails = async (id: string): Promise<BagDetails | null> => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/storage/details?bag_id=${encodeURIComponent(id)}`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  };

  // ====== ВКЛАДКА "ЗАГРУЗИТЬ" ======
  // Принимает и голый bagID (64 hex-символа), и имя домена/субдомена — во
  // втором случае резолвим NFT-адрес (та же схема с фолбэком на ".ton", что
  // и в handleBind) и достаём storageBagId тем же прямым dnsresolve, что
  // теперь использует LupaButton (работает и для субдоменов, не только
  // корневых .ton-доменов).
  const stopDownloadPolling = () => {
    if (downloadPollRef.current) {
      window.clearInterval(downloadPollRef.current);
      downloadPollRef.current = null;
    }
  };

  useEffect(() => stopDownloadPolling, []);

  // Если скачанные байты не растут дольше этого порога — в сети TON Storage
  // прямо сейчас нет ни одного пира, реально раздающего этот bag (метаданные
  // демон получил, а данные тянуть неоткуда). Юзеру иначе непонятно, почему
  // прогресс навсегда завис на "0 Б" — предупреждаем явно, а не молчим.
  const STALL_THRESHOLD_MS = 30000;

  const startDownloadPolling = (bagId: string) => {
    stopDownloadPolling();
    downloadProgressRef.current = { bytes: 0, sinceMs: Date.now() };
    setDownloadStalled(false);
    const poll = async () => {
      const details = await fetchBagDetails(bagId);
      if (details) {
        setDownloadDetails(details);
        if (details.completed) {
          stopDownloadPolling();
          setDownloadStalled(false);
          return;
        }
        const downloaded = details.downloaded || 0;
        if (downloaded > downloadProgressRef.current.bytes) {
          downloadProgressRef.current = { bytes: downloaded, sinceMs: Date.now() };
          setDownloadStalled(false);
        } else if (Date.now() - downloadProgressRef.current.sinceMs > STALL_THRESHOLD_MS) {
          setDownloadStalled(true);
        }
      }
    };
    poll();
    downloadPollRef.current = window.setInterval(poll, 3000);
  };

  const handleDownloadStart = async (overrideInput?: string) => {
    const raw = (overrideInput ?? downloadInput).trim();
    if (!raw || downloadResolving) return;

    setDownloadResolving(true);
    setDownloadError(null);
    setDownloadDetails(null);
    setDownloadBagId(null);
    setDownloadStalled(false);
    setDownloadDomainProfile(null);
    stopDownloadPolling();

    try {
      let bagId: string;
      if (BAG_ID_RE.test(raw)) {
        bagId = raw.toLowerCase();
      } else {
        const domain = raw.toLowerCase();
        let resolved = await resolveDomainNftAddress(domain, isTestnet);
        if (!resolved && !domain.endsWith('.ton')) {
          resolved = await resolveDomainNftAddress(`${domain}.ton`, isTestnet);
        }
        if (!resolved) {
          throw new Error(t('createTorrentDomainNotFound') || 'Домен не найден');
        }
        // Профиль и site/storage-записи — независимые dnsresolve-вызовы по
        // одному и тому же nftAddress, читаем параллельно. Профиль чисто
        // информативный (контекст "что это" над результатом) — его неудача
        // не должна блокировать сам поиск bagID, поэтому не await'им его
        // отдельно и не бросаем на нём ошибку.
        const [records, profile] = await Promise.all([
          fetchSiteAndStorageRecords(resolved.nftAddress, isTestnet),
          fetchAllOwnerDnsText(resolved.nftAddress, isTestnet).catch(() => null),
        ]);
        if (profile && (profile.title || profile.description || profile.category || profile.picture || profile.icon)) {
          setDownloadDomainProfile({
            title: profile.title,
            description: profile.description,
            category: profile.category,
            avatarUrl: profile.picture || profile.icon || null,
          });
        }
        if (!records.storageBagId) {
          throw new Error(t('createTorrentDownloadNoBagId') || 'У этого домена нет привязанного bagID');
        }
        bagId = records.storageBagId.toLowerCase();
      }

      setDownloadBagId(bagId);
      const res = await fetch(`${API_BASE_URL}/api/storage/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bagId }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || `HTTP ${res.status}`);
      }
      startDownloadPolling(bagId);
    } catch (e: any) {
      setDownloadError(e?.message || 'Ошибка загрузки');
    } finally {
      setDownloadResolving(false);
    }
  };

  // Заливает все файлы чанками (с докачкой, см. uploadFileResumable) и
  // финализирует bag на бэкенде. Повторный вызов (например, после разрыва
  // сети — юзер просто снова жмёт "Создать") продолжает ту же сессию с
  // места, где данные реально долетели, а не с нуля.
  // Полный сброс вкладки "Создать" к начальному виду — по кнопке "Готово"
  // в модалке успеха. Раньше модалка просто закрывалась (setShowCompleteModal
  // false), а страница под ней оставалась в состоянии "всё готово": файлы,
  // bagId, провайдеры — всё как было. Кнопка оплаты была задизейблена
  // (dealSent), так что повторно заплатить было уже не получилось бы, но
  // сама страница выглядела незаконченной — не было ясно, что можно
  // начинать новый торрент с чистого листа.
  const resetCreateFlow = () => {
    setShowCompleteModal(false);
    setFiles([]);
    setDragActive(false);
    setDescription('');
    setDays(30);
    setDaysInput('30');
    setCreating(false);
    setUploadedBytes(0);
    setFinalizing(false);
    setBagId(null);
    setBagDetails(null);
    setCreateError(null);
    setBindImmediately(false);
    setDomainInput('');
    setBinding(false);
    setBindResult(null);
    setBindMessage(null);
    setDealPreparing(false);
    setDealError(null);
    setDealContractAddress(null);
    setDealSent(false);
    setBagIdCopied(false);
    setSelectedProviders([]);
  };

  const handleCreate = async () => {
    if (files.length === 0 || creating) return;
    setCreating(true);
    setCreateError(null);
    setCurrentUploadFile(null);
    setBagId(null);
    setBagDetails(null);
    setBindResult(null);
    setBindMessage(null);
    setDealContractAddress(null);
    setDealSent(false);
    setShowCompleteModal(false);
    try {
      const sessionId = await computeSessionId(files);
      const received = await fetchUploadStatus(sessionId);

      const progressByFile = new Map<string, number>(files.map((f) => [f.name, 0]));
      const reportProgress = () => {
        let sum = 0;
        progressByFile.forEach((v) => { sum += v; });
        setUploadedBytes(sum);
      };

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setCurrentUploadFile({ index: i + 1, total: files.length, name: file.name });
        await uploadFileResumable(sessionId, file, received[file.name] || 0, (uploaded) => {
          progressByFile.set(file.name, uploaded);
          reportProgress();
        });
      }
      setCurrentUploadFile(null);

      setFinalizing(true);
      let data: { bagId: string };
      try {
        const res = await fetch(`${API_BASE_URL}/api/storage/finalize`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            description,
            isTestnet,
            files: files.map((f) => ({ name: f.name, size: f.size })),
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err?.error || `HTTP ${res.status}`);
        }
        data = await res.json();
      } finally {
        setFinalizing(false);
      }
      setBagId(data.bagId);
      track('torrent_created');

      const details = await fetchBagDetails(data.bagId);
      setBagDetails(details);

      // Привязка к домену сознательно НЕ делается здесь — bagId на этом
      // шаге ещё никем не раздаётся (провайдеры ещё не оплачены). Если
      // привязать DNS-запись уже тут и юзер не дойдёт до оплаты (или она
      // не пройдёт), домен будет указывать на файл, который физически
      // нигде не хранится. Привязка перенесена в finalizeDealSuccess —
      // после подтверждённой оплаты, см. handleDeploy.
    } catch (e: any) {
      track('torrent_creation_failed', { reason: String(e?.message || 'unknown').slice(0, 120) });
      setCreateError(
        (e?.message || 'Ошибка загрузки') +
          ' — уже переданные данные сохранены, можно нажать «Создать» ещё раз, загрузка провайдерам продолжится с места обрыва.'
      );
    } finally {
      setCreating(false);
      setCurrentUploadFile(null);
    }
  };

  // ====== ПРИВЯЗКА bagID В DNS ======
  // Возвращает нормализованную строку привязки при успехе (домен — в
  // lowercase; raw-адрес NFT — как есть, он регистрозависим из-за
  // чек-суммы) или false при ошибке. Явное возвращаемое значение, а не
  // domainInput/bindResult из стейта сразу после await в том же
  // асинхронном вызове — React не применяет setState синхронно, вызывающий
  // код увидел бы устаревшее значение из замыкания.
  const handleBind = async (bagIdOverride?: string): Promise<string | false> => {
    const id = bagIdOverride || bagId;
    if (!id || !domainInput.trim() || !userAddress) return false;
    setBinding(true);
    setBindResult(null);
    setBindMessage(null);
    try {
      const raw = domainInput.trim();
      let nftAddress: string;
      let boundTo = raw;
      try {
        // Ввод уже сам по себе адрес NFT-контракта — резолв домена не нужен.
        // Регистр не трогаем (friendly-формат чек-суммо-зависим).
        Address.parse(raw);
        nftAddress = raw;
      } catch {
        const domain = raw.toLowerCase();
        // Юзер может печатать юникодом (кириллица, китайский и т.д.) —
        // ончейн резолвер знает только punycode-форму лейблов, кодируем
        // перед поиском (тот же приём, что в AvatarSecretPage.resolveDomain —
        // раньше здесь этого шага не было вообще, резолв такого домена
        // просто не находил ничего).
        const encoded = encodeDomainForChain(domain);
        // Пробуем как есть первым (t.me/.gram и т.п. не нуждаются в ".ton"),
        // и только потом — с ".ton" на конце, см. тот же фикс в AvatarSecretPage.
        let resolved = await resolveDomainNftAddress(encoded, isTestnet);
        let resolvedDomain = encoded;
        if (!resolved && !encoded.endsWith('.ton')) {
          resolvedDomain = `${encoded}.ton`;
          resolved = await resolveDomainNftAddress(resolvedDomain, isTestnet);
        }
        if (!resolved) {
          throw new Error(t('createTorrentDomainNotFound') || 'Домен не найден');
        }
        nftAddress = resolved.nftAddress;
        // Для отображения (боту/модалке/инпуту) возвращаем юникод обратно —
        // показывать "xn--..." юзеру незачем, ончейн-форма нужна была только
        // для самого резолва выше.
        const displayDomain = decodeDomainForDisplay(resolvedDomain);
        // Поле "Привязать к домену" не лоуэркейсится/не кодируется на
        // onChange (оно принимает и raw-адрес NFT, регистрозависимый из-за
        // чек-суммы) — нормализуем только тут, уже зная, что это именно
        // домен. Инпут обновляем для визуальной консистентности, но дальше
        // по коду используем boundTo, а не domainInput — иначе вызывающая
        // сторона читала бы устаревшее значение из замыкания (см. выше).
        boundTo = displayDomain;
        if (raw !== displayDomain) {
          setDomainInput(displayDomain);
        }
      }
      const result = await dispatch(
        setStorageRecord({
          dnsItemAddress: nftAddress,
          bagIdHex: id,
          tonConnectUI,
          isTestnet,
        })
      ).unwrap();
      setBindResult('success');
      setBindMessage(null);
      void result;
      return boundTo;
    } catch (e: any) {
      setBindResult('error');
      setBindMessage(e?.message || 'Ошибка привязки bagID');
      return false;
    } finally {
      setBinding(false);
    }
  };

  // ====== ОПЛАТА ПРОВАЙДЕРУ (реальный storage-contract) ======
  // Адрес storage-contract'а детерминирован только по (bagId, владелец,
  // размер файла, merkle-хеш) — провайдеры/дни в stateInit не участвуют
  // (см. storageContract.ts, buildStorageDataCell). Значит повторный заход
  // на этот шаг (например, после того как Telegram выгрузил WebView во
  // время подтверждения в кошельке и стейт приложения потерялся) всегда
  // считает ТОТ ЖЕ адрес — можно спросить у чейна напрямую, был ли он уже
  // задеплоен/профинансирован, вместо того чтобы доверять какому-либо
  // клиентскому стейту/localStorage (который юзер мог бы подделать).
  const checkStorageDealStatus = async (
    address: Address,
    testnet: boolean
  ): Promise<'active' | 'uninitialized' | 'unknown'> => {
    try {
      const network = testnet ? 'testnet' : 'mainnet';
      const url = new URL(`${API_BASE_URL}/api/toncenter-proxy/${network}/api/v3/addressInformation`, window.location.origin);
      url.searchParams.append('address', address.toString({ bounceable: true, testOnly: testnet }));
      url.searchParams.append('use_v2', 'true');
      const res = await fetch(url.toString());
      if (!res.ok) return 'unknown';
      const data = await res.json();
      return data?.status === 'active' ? 'active' : 'uninitialized';
    } catch {
      return 'unknown';
    }
  };

  // Общий "хвост" успеха — вызывается и после реальной отправки транзакции,
  // и когда пропускаем отправку, потому что контракт уже активен на чейне.
  const finalizeDealSuccess = async (
    deal: ReturnType<typeof prepareStorageDeal>,
    providerDeals: StorageProviderDeal[]
  ) => {
    // Регистрируем сделку на бэкенде — без этого storageDealsChecker не
    // узнает, каких провайдеров ждать перед тем, как освободить диск (см.
    // services/storageDealsChecker.ts). Идемпотентно (UPDATE по bagId) —
    // безопасно звать повторно. Если вызов не удался — сама сделка на чейне
    // всё равно живая, просто автоочистка не сработает; не блокируем юзера.
    try {
      const res = await fetch(`${API_BASE_URL}/api/storage/deals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bagId,
          contractAddress: deal.contractAddress.toString({ bounceable: true, testOnly: isTestnet }),
          providers: providerDeals.map((p) => ({ pubkey: p.pubkey, address: p.address })),
          isTestnet,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        console.error('Не удалось зарегистрировать storage-сделку на бэкенде:', err?.error);
      }
    } catch (e) {
      console.error('Не удалось зарегистрировать storage-сделку на бэкенде:', e);
    }

    // Привязка к домену — только теперь, когда провайдеры реально оплачены
    // и сделка подтверждена на чейне (см. комментарий в handleCreate).
    // Явный результат звонка (нормализованная строка или false), а не
    // domainInput/bindResult из стейта — те не успели бы обновиться
    // синхронно к следующей строке этого же async-вызова.
    const boundTo = bindImmediately && domainInput.trim() && bagId
      ? await handleBind(bagId)
      : false;

    setDealSent(true);
    setShowCompleteModal(true);

    // Торрент считается реально "созданным" только теперь — раньше (на
    // одном лишь bagID без оплаты провайдерам) шаг обучалки засчитывался
    // преждевременно, до того как файлы реально начинали где-то храниться.
    if (tutorial.active && !tutorial.isStepDone('torrent_created') && bagId) {
      tutorial.recordStep('torrent_created', boundTo || bagId);
    }

    apiService.setNetwork(isTestnet);
    apiService.notifyStorageDealCreated({
      bagId: bagId!,
      contractAddress: deal.contractAddress.toString({ bounceable: true, testOnly: isTestnet }),
      providerCount: providerDeals.length,
      fileSizeBytes: bagDetails!.bag_size,
      storageDays: days,
      totalCostTon: formatTon(totalCostNanoTon),
      ownerAddress: userAddress!,
      boundTo: boundTo || undefined,
      fileCount: files.length,
      // Заготовка под будущую фичу монетизации (артист заливает альбом под
      // своим паролем, продаёт доступ в пабликах) — шифрования контента
      // пока нет вообще, поле всегда false до появления самой фичи.
      hasPassword: false,
    });
  };

  const handleDeploy = async () => {
    if (selectedProviderObjs.length === 0 || !bagId || !bagDetails || !userAddress || dealPreparing) return;
    setDealPreparing(true);
    setDealError(null);
    try {
      const owner = Address.parse(userAddress);
      const providerDeals: StorageProviderDeal[] = selectedProviderObjs.map((p) => ({
        pubkey: p.pubkey,
        address: p.address,
        maxSpanSeconds: p.max_span,
        ratePerMbDayNanoTon: ratePerMbDayFromMyTonProviderPrice(p.price),
      }));
      const deal = prepareStorageDeal(
        {
          bagIdHex: bagId,
          merkleHashHex: bagDetails.merkle_hash,
          fileSizeBytes: bagDetails.bag_size,
          pieceSizeBytes: bagDetails.piece_size,
        },
        owner,
        providerDeals,
        totalCostNanoTon
      );
      setDealContractAddress(deal.contractAddress);

      const dealStatus = await checkStorageDealStatus(deal.contractAddress, isTestnet);
      if (dealStatus === 'unknown') {
        setDealError(
          t('createTorrentDealStatusCheckFailed') ||
            'Не удалось проверить статус контракта в блокчейне — попробуйте ещё раз через несколько секунд, прежде чем оплачивать повторно.'
        );
        return;
      }
      if (dealStatus === 'active') {
        // Контракт уже задеплоен и профинансирован раньше — скорее всего
        // предыдущая попытка оплаты прошла, но приложение потеряло стейт
        // при возврате из кошелька (см. комментарий у checkStorageDealStatus).
        // Вторую транзакцию не отправляем.
        track('torrent_deal_already_deployed');
        await finalizeDealSuccess(deal, providerDeals);
        return;
      }

      const result = await TransactionService.sendTransaction(
        tonConnectUI,
        {
          validUntil: Math.floor(Date.now() / 1000) + 360,
          messages: [toTonConnectMessage(deal, isTestnet)],
        },
        {
          network: isTestnet ? 'testnet' : 'mainnet',
          verifyBlockchain: true,
          action: 'deploy_storage_deal',
        }
      );

      if (!result.success) {
        track('torrent_deal_failed', { reason: (result.error || 'not_confirmed').slice(0, 120) });
        setDealError(result.error || 'Транзакция не подтверждена в блокчейне');
        return;
      }

      track('torrent_deal_sent');
      await finalizeDealSuccess(deal, providerDeals);
    } catch (e: any) {
      track('torrent_deal_failed', { reason: String(e?.message || 'unknown').slice(0, 120) });
      setDealError(e?.message || 'Ошибка отправки транзакции');
    } finally {
      setDealPreparing(false);
    }
  };

  const canDeploy = selectedProviderObjs.length > 0 && !!bagId && !!bagDetails && !!userAddress && !oversizeProvider && !exceedsMaxSpanProvider && !dealSent;

  // Кнопка "Поделиться" (и в завершающей модалке, и во вкладке "Скачать")
  // теперь открывает выбор из двух вариантов вместо того, чтобы сразу
  // вызывать нативный share sheet — см. handleShareToTelegram/
  // handleCopyShareLink ниже.
  const handleShareBagId = (bagIdToShare: string, domain?: string) => {
    setShareModalBagId(bagIdToShare);
    setShareModalDomain(domain || null);
  };

  const closeShareModal = () => {
    setShareModalBagId(null);
    setShareModalDomain(null);
    setBotShareSent(false);
  };

  // Веб-ссылка (для копирования/шаринга вне Telegram, напр. в другие
  // соцсети) — настоящий путь+query, без "/#/": приложение на BrowserRouter
  // с 2026-09, старый hash-формат ("/#/create-torrent?...") роутер больше
  // не читает и просто открывал бы домашнюю страницу.
  const buildShareWebUrl = (bagIdToShare: string): string =>
    `${window.location.origin}/create-torrent?bagId=${bagIdToShare}&tab=download`;

  // Сначала пробуем то же, что уже делает Operator-меню в боте: реальное
  // личное сообщение с инлайн-кнопкой (не нативный share sheet) — только
  // если у кошелька есть привязка к Telegram (telegram_wallet_links). Юзер
  // сам форвардит это сообщение, куда нужно — так получается настоящая
  // кнопка с именем домена в тексте, а не просто ссылка с автопревью.
  // Если кошелёк не привязан (sent:false) или запрос не прошёл — падаем
  // в прежний нативный share sheet мини-аппы как есть.
  const handleShareToTelegram = async (bagIdToShare: string) => {
    if (userAddress) {
      try {
        const res = await fetch(`${API_BASE_URL}/api/storage/share-via-bot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bagId: bagIdToShare,
            domain: shareModalDomain || undefined,
            ownerAddress: userAddress,
          }),
        });
        const data = res.ok ? await res.json().catch(() => null) : null;
        if (data?.sent) {
          setBotShareSent(true);
          setTimeout(() => {
            setBotShareSent(false);
            setShareModalBagId(null);
            setShareModalDomain(null);
          }, 1500);
          return;
        }
      } catch {
        // сеть легла — не блокируем юзера, падаем в share sheet ниже
      }
    }

    // Telegram-ссылка — тот же startapp-диплинк, что бот уже шлёт в
    // DeeplinkUtils.generateTorrentDownloadLink[ForDomain] (уведомления,
    // кнопка "Скачать торрент"). Открытая внутри Telegram, она сама
    // рендерится с кнопкой открытия мини-аппы в превью сообщения — в
    // отличие от обычной веб-ссылки, которая показывает только текст.
    const telegramUrl = shareModalDomain
      ? MiniAppLinkGenerator.generateTorrentDownloadLinkForDomain(shareModalDomain)
      : MiniAppLinkGenerator.generateTorrentDownloadLink(bagIdToShare);
    const title = t('createTorrentCompleteShareTitle') || 'Файл на TON Storage';
    const text = t('createTorrentCompleteShareText') || 'Скачайте файл, который я только что разместил на TON Storage:';
    await shareUrl(telegramUrl, title, text, async () => {
      try {
        await navigator.clipboard.writeText(telegramUrl);
        return true;
      } catch {
        return false;
      }
    });
    setShareModalBagId(null);
    setShareModalDomain(null);
  };

  const handleCopyShareLink = async (bagIdToShare: string) => {
    try {
      await navigator.clipboard.writeText(buildShareWebUrl(bagIdToShare));
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      /* буфер недоступен — молча игнорируем, кнопка останется активной */
    }
  };

  return (
    <Page back={true}>
      <div style={{ maxWidth: '425px', margin: '0 auto', padding: '20px 16px 180px 16px' }}>
        <h1 style={{ fontSize: '22px', fontWeight: '700', color: colors.text, margin: '0 0 6px 0' }}>
          {t('createTorrentTitle') || 'Создать торрент'}
        </h1>
        <p style={{ fontSize: '13px', fontWeight: 600, color: colors.text, margin: '0 0 4px 0' }}>
          {t('createTorrentHeadline') || 'Храни безотказно в нескольких местах одновременно за микроплатежи'}
        </p>
        <p style={{ fontSize: '12px', color: colors.textSecondary, margin: '0 0 16px 0' }}>
          {t('createTorrentHeadlineSub') ||
            'subdom не хранит данные и не участвует в раздаче — после успешных подтверждений от провайдеров о скачивании вашего файла папка на сервисе очищается.'}
        </p>

        <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
          <button style={tabButtonStyle(tab === 'create')} onClick={() => setTab('create')}>
            {t('createTorrentTabCreate') || 'Создать'}
          </button>
          <button style={tabButtonStyle(tab === 'download')} onClick={() => setTab('download')}>
            {t('createTorrentTabDownload') || 'Загрузить'}
          </button>
        </div>

        {tab === 'create' && (
          <>
            <p style={{ fontSize: '12px', color: colors.textSecondary, marginBottom: '8px' }}>
              {t('createTorrentDescription') ||
                'Всего 3 шага: загрузить файлы → выбрать провайдеров → запустить и оплатить.'}
            </p>
            <div
              onClick={() => setShowSanitizationInfo((v) => !v)}
              style={infoTriggerStyle(showSanitizationInfo)}
            >
              <span style={{ fontSize: '13px', flexShrink: 0 }}>ℹ️</span>
              <span style={{ fontSize: '11px', color: '#D97706', fontWeight: 600, flex: 1 }}>
                {t('createTorrentSanitizationShortLabel') || 'Метаданные, санитизация и валидация ваших данных'}
              </span>
              <span style={{ fontSize: '10px', color: '#D97706' }}>{showSanitizationInfo ? '▲' : '▼'}</span>
            </div>
            {showSanitizationInfo && (
              <div style={{ fontSize: '11px', color: colors.textSecondary, opacity: 0.85, marginBottom: '16px' }}>
                {renderBulletList(
                  t('createTorrentSanitizationScope') ||
                    'Имя файла — у всех файлов очищается от скрытых/направление-меняющих символов и проверяется на допустимые символы (защита от подмены видимого расширения и инъекций).\nФото и аудио/видео (JPEG/PNG/WebP/HEIC/TIFF/GIF/BMP, MP3/WAV/FLAC/M4A/AAC/OGG/MP4/MOV/MKV/WebM/AVI) — метаданные (GPS, автор, устройство и т.п.) стираются полностью.\nДокументы (PDF/DOCX/XLSX/PPTX) — удаляются только свойства-метаданные (автор, компания), содержимое самого документа не проверяется и не меняется.\nОстальные форматы (включая архивы) — передаются без обработки. Платформа не сканирует содержимое файлов ни у одной категории, см. отметку на каждом файле.'
                )}
              </div>
            )}

            <StepHeader n={1} title={t('createTorrentStep1') || 'Файлы'} done={files.length > 0} />

            {/* ====== DROPZONE ====== */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: `2px dashed ${dragActive ? colors.accent : colors.border}`,
                borderRadius: '12px',
                padding: '24px 16px',
                textAlign: 'center',
                cursor: 'pointer',
                marginBottom: '8px',
                background: dragActive ? `${colors.accent}11` : 'transparent',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ fontSize: '28px', marginBottom: '8px' }}>📁</div>
              <div style={{ fontSize: '13px', color: colors.text, fontWeight: 600 }}>
                {t('createTorrentDropzoneTitle') || 'Перетащи файлы сюда или нажми, чтобы выбрать'}
              </div>
              <div style={{ fontSize: '11px', color: colors.textSecondary, marginTop: '6px' }}>
                {t('createTorrentDropzoneHint') ||
                  'Любые файлы и архивы, несколько штук за раз. До 2 ГБ на файл, до 50 файлов.'}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={(e) => e.target.files && addFiles(e.target.files)}
                style={{ display: 'none' }}
              />
            </div>

            {files.length > 0 && (
              <div style={{ marginBottom: '12px' }}>
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 10px',
                      borderRadius: '8px',
                      background: colors.background,
                      border: `1px solid ${colors.border}`,
                      marginBottom: '6px',
                      fontSize: '12px',
                    }}
                  >
                    <span style={{ color: colors.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, marginRight: '8px' }}>
                      {f.name}
                    </span>
                    <span
                      title={
                        isSanitizedFileName(f.name)
                          ? (t('createTorrentSanitizedBadgeHint') || 'Метаданные будут очищены перед публикацией')
                          : (t('createTorrentUnsanitizedBadgeHint') || 'Формат не обрабатывается — метаданные останутся как есть')
                      }
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '6px',
                        marginRight: '8px',
                        whiteSpace: 'nowrap',
                        color: isSanitizedFileName(f.name) ? '#16A34A' : '#D97706',
                        background: isSanitizedFileName(f.name) ? 'rgba(22,163,74,0.12)' : 'rgba(217,119,6,0.12)',
                      }}
                    >
                      {isSanitizedFileName(f.name)
                        ? `✓ ${t('createTorrentSanitizedBadge') || 'очистим метаданные'}`
                        : `⚠ ${t('createTorrentUnsanitizedBadge') || 'без обработки'}`}
                    </span>
                    <span style={{ color: colors.textSecondary, marginRight: '8px', whiteSpace: 'nowrap' }}>
                      {formatBytes(f.size)}
                    </span>
                    <button
                      onClick={(e) => { e.stopPropagation(); removeFile(idx); }}
                      style={{ background: 'none', border: 'none', color: colors.error, cursor: 'pointer', fontSize: '14px', padding: 0 }}
                      aria-label={t('createTorrentRemoveFile') || 'Убрать файл'}
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <p style={{ fontSize: '11px', color: colors.textSecondary, margin: '4px 0 0 0' }}>
                  {t('createTorrentTotalSize') || 'Итого'}: {formatBytes(totalBytes)}
                  {oversizeProvider && (
                    <span style={{ color: colors.error }}>
                      {' '}— {t('createTorrentTooBigForProvider') || 'больше лимита у'}: {oversizeProviderNames}
                    </span>
                  )}
                </p>
              </div>
            )}

            <input
              type="text"
              placeholder={t('createTorrentDescriptionPlaceholder') || 'Описание (необязательно)'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={inputStyle}
            />

            <StepHeader n={2} title={t('createTorrentStep2') || 'Провайдеры хранения'} done={selectedProviders.length > 0} />

            {/* ====== КОЛИЧЕСТВО ИСТОЧНИКОВ ====== */}
            <label style={{ fontSize: '12px', color: colors.textSecondary, display: 'block', marginBottom: '6px' }}>
              {t('createTorrentProviderCountLabel') || 'Количество независимых провайдеров'}{' '}
              <span style={{ opacity: 0.7 }}>
                ({t('createTorrentProviderCountHint') || 'subdom рекомендует 3–5 источников для надёжности'})
              </span>
            </label>
            <select
              value={providerCount}
              onChange={(e) => setProviderCount(Number(e.target.value))}
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <option key={n} value={n}>
                  {n} {n >= 3 && n <= 5 ? `— ${t('createTorrentRecommended') || 'рекомендуется'}` : ''}
                </option>
              ))}
            </select>

            {/* ====== ПРОВАЙДЕРЫ + СОРТИРОВКА ====== */}
            <label style={{ fontSize: '12px', color: colors.textSecondary, display: 'block', margin: '12px 0 6px 0' }}>
              {t('createTorrentProviderLabel') || 'Провайдеры хранения'}
              {!providersLoading && !providersError && (
                <span style={{ opacity: 0.7 }}>
                  {' '}({t('createTorrentProvidersSelected') || 'выбрано'}: {selectedProviders.length} {t('createTorrentProvidersOf') || 'из'} {providers.length})
                </span>
              )}
            </label>

            {!providersLoading && !providersError && (
              <div style={{ display: 'flex', gap: '6px', marginBottom: '8px', overflowX: 'auto' }}>
                {([
                  ['rating', t('createTorrentSortRating') || 'Рейтинг'],
                  ['price', t('createTorrentSortPrice') || 'Цена'],
                  ['uptime', t('createTorrentSortUptime') || 'Uptime'],
                  ['freeSpace', t('createTorrentSortSpace') || 'Свободно'],
                ] as [SortField, string][]).map(([field, label]) => (
                  <button
                    key={field}
                    onClick={() => {
                      if (sortField === field) setSortDesc((v) => !v);
                      else { setSortField(field); setSortDesc(true); }
                    }}
                    style={sortButtonStyle(sortField === field)}
                  >
                    {label} {sortField === field ? (sortDesc ? '↓' : '↑') : ''}
                  </button>
                ))}
              </div>
            )}

            {providersLoading && (
              <p style={{ fontSize: '12px', color: colors.textSecondary }}>{t('loading') || 'Загрузка...'}</p>
            )}
            {providersError && <p style={{ fontSize: '12px', color: colors.error }}>{providersError}</p>}
            {!providersLoading && !providersError && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px', maxHeight: '340px', overflowY: 'auto', paddingRight: '2px' }}>
                {sortedProviders.map((p) => {
                  const isChecked = selectedProviders.includes(p.pubkey);
                  const stat = (label: string, value: React.ReactNode) => (
                    <div>
                      <div style={{ fontSize: '9px', color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: '0.03em' }}>{label}</div>
                      <div style={{ fontSize: '12px', color: colors.text, fontWeight: 600 }}>{value}</div>
                    </div>
                  );
                  return (
                    <label
                      key={p.pubkey}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                        padding: '10px',
                        borderRadius: '10px',
                        border: `1px solid ${isChecked ? colors.accent : colors.border}`,
                        background: isChecked ? `${colors.accent}11` : 'transparent',
                        cursor: 'pointer',
                      }}
                    >
                      <input type="checkbox" checked={isChecked} onChange={() => toggleProvider(p.pubkey)} style={{ marginTop: '3px', flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: colors.text, marginBottom: '6px' }}>
                          {p.location?.country || '?'}{p.location?.city ? `, ${p.location.city}` : ''}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '4px' }}>
                          {stat(t('createTorrentSortRating') || 'Рейтинг', `${p.rating.toFixed(1)}★`)}
                          {stat(t('createTorrentSortPrice') || 'Цена', <CoinAmount amount={formatTon(p.price)} />)}
                          {stat(t('createTorrentSortUptime') || 'Uptime', `${p.uptime.toFixed(0)}%`)}
                          {stat(t('createTorrentSortSpace') || 'Свободно', formatSpace(freeSpaceGb(p)))}
                          {stat(
                            t('createTorrentMaxSpanLabel') || 'time_limit',
                            `${Math.floor(p.max_span / SECONDS_PER_DAY)} ${t('createTorrentDays') || 'дн.'}`
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            {/* ====== ТАРИФ / ДНИ / ИТОГО ====== */}
            <label style={{ fontSize: '12px', color: colors.textSecondary, display: 'block', marginBottom: '6px' }}>
              {t('createTorrentDaysLabel') || 'Сколько дней хранить'}
            </label>
            <input
              type="number"
              min={1}
              max={3650}
              value={daysInput}
              onChange={(e) => {
                const raw = e.target.value;
                setDaysInput(raw);
                const parsed = parseInt(raw, 10);
                if (!isNaN(parsed)) setDays(Math.max(1, Math.min(3650, parsed)));
              }}
              onBlur={() => {
                const parsed = parseInt(daysInput, 10);
                const clamped = isNaN(parsed) ? 1 : Math.max(1, Math.min(3650, parsed));
                setDays(clamped);
                setDaysInput(String(clamped));
              }}
              style={inputStyle}
            />

            {selectedProviderObjs.length > 0 && (
              <div
                style={{
                  border: `1px solid ${colors.accent}55`,
                  borderRadius: '10px',
                  padding: '12px',
                  marginBottom: '16px',
                  fontSize: '12px',
                  color: colors.text,
                }}
              >
                <div style={{ marginBottom: '6px', color: colors.textSecondary }}>
                  {t('createTorrentTariffMultiLabel') || 'Оплата провайдерам'}: {selectedProviderObjs.length} × {t('createTorrentTariffPer200gb30d') || 'ставка своя за 200 ГБ / 30 дней'}
                </div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: colors.accent }}>
                  {t('createTorrentTotalCostLabel') || 'Итого за'} {days} {t('createTorrentDays') || 'дн.'}: <CoinAmount amount={totalBytes > 0 ? formatTon(totalCostNanoTon) : '0'} />
                </div>
                {totalBytes === 0 && (
                  <div style={{ fontSize: '11px', color: colors.textSecondary, marginTop: '4px' }}>
                    {t('createTorrentAddFilesForEstimate') || 'Добавь файлы, чтобы увидеть точную сумму'}
                  </div>
                )}
                {oversizeProvider && (
                  <div style={{ fontSize: '11px', color: colors.error, marginTop: '4px' }}>
                    {t('createTorrentTooBigForProvider') || 'Больше лимита у'}: {oversizeProviderNames}
                  </div>
                )}
                {exceedsMaxSpanProvider && (
                  <div style={{ fontSize: '11px', color: colors.error, marginTop: '4px' }}>
                    {t('createTorrentExceedsMaxSpan') || 'Дольше реального максимума у'}: {exceedsMaxSpanProviderNames}
                  </div>
                )}
              </div>
            )}

            <StepHeader n={3} title={t('createTorrentStep3') || 'Запуск и оплата'} done={dealSent} />

            {/* ====== ПРИВЯЗКА К ДОМЕНУ ====== */}
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12px',
                color: colors.text,
                marginBottom: '8px',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={bindImmediately}
                onChange={(e) => setBindImmediately(e.target.checked)}
              />
              {t('createTorrentBindCheckbox') || 'Сразу привязать bagID к домену'}
            </label>
            {bindImmediately && (
              <input
                type="text"
                placeholder={t('createTorrentBindDomainPlaceholder') || 'Имя домена или адрес NFT (например: mysite.ton или EQ...)'}
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                style={inputStyle}
              />
            )}

            {/* После получения bagId этот шаг закрыт — кнопка "Оплатить" ниже
                становится единственным живым действием. Раньше обе кнопки
                оставались активны одновременно, что путало: непонятно, какую
                нажимать дальше (и повторный клик "Создать" на уже готовый
                bagId не давал ничего нового, только сбивал с толку). */}
            <button onClick={handleCreate} disabled={files.length === 0 || creating || oversizeProvider || !!bagId} style={primaryButtonStyle(files.length === 0 || creating || oversizeProvider || !!bagId)}>
              {finalizing ? (
                `⏳ ${t('createTorrentProcessing') || 'Обрабатываем файлы (проверка, очистка метаданных)...'}`
              ) : creating ? (
                <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', lineHeight: 1.3 }}>
                  <span>{t('createTorrentUploading') || 'Загрузка провайдерам'}...</span>
                  <span style={{ fontSize: '12px', fontWeight: 500, opacity: 0.85 }}>
                    {formatBytes(uploadedBytes)} / {formatBytes(totalBytes)}
                    {totalBytes > 0 && ` (${Math.min(100, Math.round((uploadedBytes / totalBytes) * 100))}%)`}
                  </span>
                  {currentUploadFile && currentUploadFile.total > 1 && (
                    <span style={{ fontSize: '11px', fontWeight: 500, opacity: 0.75, maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {(t('createTorrentUploadingFileOf') || 'Файл {current} из {total}')
                        .replace('{current}', String(currentUploadFile.index))
                        .replace('{total}', String(currentUploadFile.total))}
                      : {currentUploadFile.name}
                    </span>
                  )}
                </span>
              ) : (
                t('createTorrentButton') || 'Создать bagID'
              )}
            </button>

            {finalizing && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: '4px' }}>
                <img src={searchDog} alt="" style={{ width: '60px', height: '60px' }} />
                <p style={{ fontSize: '11px', color: colors.textSecondary, marginTop: '2px', textAlign: 'center' }}>
                  {t('createTorrentProcessingHint') || 'Это может занять до пары минут на больших файлах — не закрывайте страницу.'}
                </p>
              </div>
            )}

            {creating && !finalizing && totalBytes > 0 && (
              <div style={{ height: '4px', borderRadius: '2px', background: colors.border, marginTop: '6px', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${Math.min(100, (uploadedBytes / totalBytes) * 100)}%`,
                    background: colors.accent,
                    transition: 'width 0.2s ease',
                  }}
                />
              </div>
            )}

            {tutorial.active && !tutorial.isStepDone('torrent_created') && (
              <TutorialTooltip
                blockLabel={t('tutorialBlock4Label') || 'Блок 4'}
                stepLabel={t('tutorialStep2Label') || 'Шаг 2'}
                text={t('tutorialCreateTorrentHint') || 'Загрузите файл и создайте торрент — так ваш сайт можно будет раздавать через TON Storage.'}
                buttons={[]}
                style={{ position: 'static', width: '280px', marginTop: '8px' }}
              />
            )}

            {createError && <p style={{ fontSize: '12px', color: colors.error, marginTop: '12px' }}>{createError}</p>}

            {bagId && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '12px',
                  borderRadius: '10px',
                  border: `1px solid ${colors.accent}`,
                  fontSize: '12px',
                  color: colors.text,
                  wordBreak: 'break-all',
                }}
              >
                <strong>bagID:</strong> {bagId}
                {!bagDetails && (
                  <p style={{ color: colors.textSecondary, marginTop: '8px', marginBottom: 0 }}>
                    {t('createTorrentLoadingDetails') || 'Считаем размер и merkle-хеш...'}
                  </p>
                )}

                {binding && (
                  <p style={{ color: colors.textSecondary, marginTop: '8px', marginBottom: 0 }}>
                    {t('createTorrentBinding') || 'Привязываем к домену...'}
                  </p>
                )}
                {bindResult === 'success' && (
                  <p style={{ color: colors.success, marginTop: '8px', marginBottom: 0 }}>
                    ✅ {t('createTorrentBindSuccess') || 'bagID записан в DNS-запись домена'}
                  </p>
                )}
                {bindResult === 'error' && (
                  <p style={{ color: colors.error, marginTop: '8px', marginBottom: 0 }}>
                    {bindMessage}
                  </p>
                )}
                {bagDetails && !bindImmediately && bindResult !== 'success' && (
                  <div style={{ marginTop: '10px' }}>
                    <p style={{ color: colors.textSecondary, marginBottom: '8px' }}>
                      {t('createTorrentPaymentHint') || 'Дальше — оплати провайдеру ниже, чтобы он начал реально раздавать файлы. Привязать bagID к домену можно и сейчас:'}
                    </p>
                    <input
                      type="text"
                      placeholder={t('createTorrentBindDomainPlaceholder') || 'Имя домена или адрес NFT (например: mysite.ton или EQ...)'}
                      value={domainInput}
                      onChange={(e) => setDomainInput(e.target.value)}
                      style={{ ...inputStyle, marginBottom: '8px' }}
                    />
                    <button
                      onClick={() => handleBind()}
                      disabled={!domainInput.trim() || binding}
                      style={primaryButtonStyle(!domainInput.trim() || binding)}
                    >
                      {binding ? (t('createTorrentBinding') || 'Привязываем к домену...') : (t('createTorrentBindNowButton') || 'Привязать')}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Только подтверждение состава bag'а (имя/размер/бейдж
                санитизации) — без кнопок "Скачать", по прямому фидбеку
                юзера: на этом шаге провайдеры ещё не оплачены, предлагать
                скачивание рано и сбивает с толку. Удаление отдельного файла
                здесь технически не имеет смысла реализовывать — bagId и
                merkle-хеш уже посчитаны ОТ ТОЧНОГО набора файлов в finalize
                (createBag), убрать один файл без создания нового bag'а
                (заново через весь флоу) нельзя. Если юзер передумал — проще
                начать заново (resetCreateFlow), а не чинить пересчёт на
                месте. Зависшие неоплаченные сессии на диске — см. отдельную
                задачу автоочистки в Kanban/Log.md. */}
            {bagId && bagDetails?.files && bagDetails.files.length > 0 && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '12px',
                  borderRadius: '10px',
                  border: `1px solid ${colors.border}`,
                  fontSize: '12px',
                  color: colors.text,
                }}
              >
                <TorrentFileList filesBagId={bagId} bagFiles={bagDetails.files} canDownload={false} />
              </div>
            )}

            {/* ====== ОПЛАТА ПРОВАЙДЕРУ ====== */}
            {bagId && bagDetails && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '14px',
                  borderRadius: '10px',
                  border: `1px solid ${colors.border}`,
                }}
              >
                <h3 style={{ fontSize: '14px', color: colors.text, margin: '0 0 8px 0' }}>
                  {t('createTorrentDealSectionTitle') || 'Оплата провайдеру'}
                </h3>
                <p style={{ fontSize: '11px', color: colors.textSecondary, marginBottom: '10px' }}>
                  {t('createTorrentDealSectionHint') ||
                    'Разворачивает storage-contract на чейне и сразу финансирует его на сумму выше — провайдер увидит контракт и начнёт хранить файлы.'}
                </p>
                <button
                  onClick={handleDeploy}
                  disabled={!canDeploy || dealPreparing}
                  style={primaryButtonStyle(!canDeploy || dealPreparing)}
                >
                  {dealPreparing ? (
                    t('processing') || 'Отправка...'
                  ) : (
                    <>
                      {t('createTorrentDealButton') || 'Оплатить и запустить хранение'} (<CoinAmount amount={formatTon(totalCostNanoTon)} />)
                    </>
                  )}
                </button>
                {dealError && <p style={{ fontSize: '12px', color: colors.error, marginTop: '8px' }}>{dealError}</p>}
                {dealContractAddress && (
                  <p style={{ fontSize: '12px', marginTop: '10px' }}>
                    {dealSent
                      ? `✅ ${t('createTorrentDealSuccess') || 'Транзакция отправлена'}. `
                      : `${t('createTorrentDealAddressPreview') || 'Адрес будущего контракта'}: `}
                    <a
                      href={tonscanAddressUrl(dealContractAddress, isTestnet)}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: colors.accent }}
                    >
                      {t('createTorrentViewOnTonscan') || 'Посмотреть на tonscan'} →
                    </a>
                  </p>
                )}
              </div>
            )}
          </>
        )}

        {tab === 'download' && (
          <>
            <p style={{ fontSize: '12px', color: colors.textSecondary, marginBottom: '8px' }}>
              {t('createTorrentDownloadDescription') ||
                'Введи bagID или имя домена/субдомена, привязанного к bagID — скачаем содержимое через демон TON Storage.'}
            </p>
            <div
              onClick={() => setShowDownloadRiskInfo((v) => !v)}
              style={infoTriggerStyle(showDownloadRiskInfo)}
            >
              <span style={{ fontSize: '13px', flexShrink: 0 }}>ℹ️</span>
              <span style={{ fontSize: '11px', color: '#D97706', fontWeight: 600, flex: 1 }}>
                {t('createTorrentDownloadRiskShortLabel') || 'Безопасность и ответственность при скачивании'}
              </span>
              <span style={{ fontSize: '10px', color: '#D97706' }}>{showDownloadRiskInfo ? '▲' : '▼'}</span>
            </div>
            {showDownloadRiskInfo && (
              <div style={{ fontSize: '11px', color: colors.textSecondary, opacity: 0.85, marginBottom: '16px' }}>
                {renderBulletList(
                  t('createTorrentDownloadSanitizationScope') ||
                    'Имя файла — у всех файлов было очищено от скрытых/направление-меняющих символов при публикации.\nФото и аудио/видео — метаданные (GPS, автор, устройство) стирались полностью.\nДокументы (PDF/DOCX/XLSX/PPTX) — удалялись только свойства-метаданные, содержимое самого документа не проверялось.\nОстальные форматы (включая архивы) — обработки не было вообще. Статус конкретного файла — в отметке рядом с его именем ниже.'
                )}
              </div>
            )}
            {showDownloadRiskInfo && (
              <p style={{ fontSize: '11px', color: colors.textSecondary, opacity: 0.85, marginBottom: '16px' }}>
                {t('createTorrentDownloadRiskDisclaimer') ||
                  'В любом случае subdom не модерирует и не сканирует содержимое файлов на вирусы/уязвимости ни у одной категории — скачиваете на свой страх и риск.'}
              </p>
            )}

            {showManualEntryHint && (
              <div
                style={{
                  fontSize: '12px',
                  color: colors.text,
                  background: `${colors.accent}15`,
                  border: `1px solid ${colors.accent}55`,
                  borderRadius: '8px',
                  padding: '10px 12px',
                  marginBottom: '12px',
                }}
              >
                {t('createTorrentManualEntryHint') ||
                  'Не удалось автоматически подставить bagID из ссылки — введите bagID или домен вручную ниже.'}
              </div>
            )}

            <input
              type="text"
              placeholder={t('createTorrentDownloadPlaceholder') || 'bagID или домен (например: mysite.ton)'}
              value={downloadInput}
              onChange={(e) => {
                setDownloadInput(e.target.value);
                if (showManualEntryHint) setShowManualEntryHint(false);
              }}
              style={inputStyle}
            />

            {downloadButtonPulse && (
              <style>{`
                @keyframes downloadButtonPulse {
                  0%, 100% { box-shadow: 0 0 4px rgba(76, 175, 80, 0.6); }
                  50% { box-shadow: 0 0 16px rgba(76, 175, 80, 1); }
                }
              `}</style>
            )}
            <button
              onClick={() => {
                setDownloadButtonPulse(false);
                handleDownloadStart();
              }}
              disabled={!downloadInput.trim() || downloadResolving}
              style={{
                ...primaryButtonStyle(!downloadInput.trim() || downloadResolving),
                ...(downloadButtonPulse ? { animation: 'downloadButtonPulse 1.3s ease-in-out infinite' } : {}),
              }}
            >
              {downloadResolving ? (t('processing') || 'Обработка...') : (t('createTorrentDownloadButton') || 'Загрузить')}
            </button>

            {downloadError && <p style={{ fontSize: '12px', color: colors.error, marginTop: '12px' }}>{downloadError}</p>}

            {downloadDomainProfile && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '12px',
                  borderRadius: '10px',
                  border: `1px solid ${colors.border}`,
                  display: 'flex',
                  gap: '12px',
                  alignItems: 'flex-start',
                }}
              >
                {downloadDomainProfile.avatarUrl && (
                  <img
                    src={downloadDomainProfile.avatarUrl}
                    alt=""
                    style={{ width: '56px', height: '56px', borderRadius: '10px', objectFit: 'cover', flexShrink: 0 }}
                  />
                )}
                <div style={{ fontSize: '12px', color: colors.text, minWidth: 0 }}>
                  {downloadDomainProfile.title && (
                    <div style={{ fontWeight: 700, marginBottom: '2px' }}>{downloadDomainProfile.title}</div>
                  )}
                  {downloadDomainProfile.description && (
                    <div style={{ color: colors.textSecondary, marginBottom: '2px' }}>{downloadDomainProfile.description}</div>
                  )}
                  {downloadDomainProfile.category && (
                    <div style={{ fontSize: '11px', color: colors.accent }}>{downloadDomainProfile.category}</div>
                  )}
                </div>
              </div>
            )}

            {downloadBagId && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '12px',
                  borderRadius: '10px',
                  border: `1px solid ${colors.accent}`,
                  fontSize: '12px',
                  color: colors.text,
                  wordBreak: 'break-all',
                }}
              >
                <strong>bagID:</strong> {downloadBagId}

                {downloadDetails && (
                  <div style={{ marginTop: '10px' }}>
                    <div style={{ color: colors.textSecondary, marginBottom: '6px' }}>
                      {downloadDetails.completed
                        ? (t('createTorrentDownloadCompleted') || 'Скачано полностью')
                        : `${t('createTorrentDownloadInProgress') || 'Скачивается'}${
                            downloadDetails.downloaded !== undefined
                              ? ` — ${formatBytes(downloadDetails.downloaded)} / ${formatBytes(downloadDetails.size)}`
                              : '...'
                          }`}
                    </div>

                    {downloadDetails.completed && (
                      <button
                        onClick={() => handleShareBagId(downloadBagId)}
                        style={{ ...primaryButtonStyle(false), marginBottom: '10px' }}
                      >
                        📤 {t('createTorrentCompleteShareButton') || 'Поделиться'}
                      </button>
                    )}

                    {!downloadDetails.completed && downloadStalled && (
                      <div
                        style={{
                          fontSize: '11px',
                          color: colors.error,
                          background: `${colors.error}15`,
                          border: `1px solid ${colors.error}55`,
                          borderRadius: '8px',
                          padding: '8px 10px',
                          marginBottom: '8px',
                        }}
                      >
                        {t('createTorrentDownloadStalled') ||
                          'Похоже, сейчас никто в сети TON Storage не раздаёт этот файл (0 активных пиров) — скачивание может не начаться. Попробуйте позже или свяжитесь с владельцем файла, чтобы он снова запустил раздачу.'}
                      </div>
                    )}

                    {downloadDetails.files && downloadDetails.files.length > 0 && (
                      <TorrentFileList
                        filesBagId={downloadBagId}
                        bagFiles={downloadDetails.files}
                        canDownload={!!downloadDetails.completed}
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {showCompleteModal && bagId && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={resetCreateFlow}
        >
          <div
            style={{
              backgroundColor: colors.background,
              borderRadius: '12px',
              padding: '24px',
              maxWidth: '400px',
              width: '100%',
              border: `1px solid ${colors.border}`,
              boxShadow: '0 10px 40px rgba(0, 0, 0, 0.3)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: '40px', textAlign: 'center', marginBottom: '12px' }}>✅</div>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '17px', fontWeight: 700, color: colors.text, textAlign: 'center' }}>
              {t('createTorrentCompleteTitle') || 'Торрент создан и записан!'}
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '12px', color: colors.textSecondary, textAlign: 'center', lineHeight: '1.4' }}>
              {t('createTorrentCompleteSubtitle') ||
                'Провайдеры получили оплату и начали хранить файлы. Сохраните bagID — он понадобится, чтобы раздавать или скачивать файлы.'}
            </p>

            <div
              style={{
                background: isDark ? '#111827' : '#F3F4F6',
                borderRadius: '8px',
                padding: '10px 12px',
                marginBottom: '12px',
                fontSize: '12px',
                color: colors.text,
              }}
            >
              <div style={{ marginBottom: '6px' }}>
                <div style={{ fontSize: '10px', color: colors.textSecondary, textTransform: 'uppercase', marginBottom: '2px' }}>
                  {t('createTorrentCompleteFilesLabel') || 'Файлы'}
                </div>
                {files.map((f) => (
                  <div key={f.name} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                    <span style={{ color: colors.textSecondary, whiteSpace: 'nowrap' }}>{formatBytes(f.size)}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '6px', borderTop: `1px solid ${colors.border}` }}>
                <span style={{ color: colors.textSecondary }}>{t('createTorrentCompleteProvidersLabel') || 'Провайдеров'}</span>
                <span>{selectedProviderObjs.length}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: colors.textSecondary }}>{t('createTorrentTotalCostLabel') || 'Итого за'} {days} {t('createTorrentDays') || 'дн.'}</span>
                <span style={{ fontWeight: 700, color: colors.accent }}><CoinAmount amount={formatTon(totalCostNanoTon)} /></span>
              </div>
            </div>

            <div
              style={{
                background: isDark ? '#111827' : '#F3F4F6',
                borderRadius: '8px',
                padding: '10px 12px',
                marginBottom: '12px',
              }}
            >
              <div style={{ fontSize: '10px', color: colors.textSecondary, marginBottom: '4px', textTransform: 'uppercase' }}>
                {t('createTorrentCompleteBagIdLabel') || 'bagID'}
              </div>
              <div style={{ fontSize: '12px', color: colors.text, wordBreak: 'break-all', fontFamily: 'monospace' }}>
                {bagId}
              </div>
            </div>

            <button
              onClick={() => {
                navigator.clipboard.writeText(bagId);
                setBagIdCopied(true);
                setTimeout(() => setBagIdCopied(false), 2000);
              }}
              style={{ ...primaryButtonStyle(false), marginBottom: '8px' }}
            >
              {bagIdCopied
                ? `✓ ${t('createTorrentCompleteCopied') || 'Скопировано!'}`
                : `📋 ${t('createTorrentCompleteCopyButton') || 'Скопировать bagID'}`}
            </button>

            {dealContractAddress && (
              <a
                href={tonscanAddressUrl(dealContractAddress, isTestnet)}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'block',
                  textAlign: 'center',
                  fontSize: '12px',
                  color: colors.accent,
                  marginBottom: '14px',
                }}
              >
                {t('createTorrentViewOnTonscan') || 'Посмотреть на tonscan'} →
              </a>
            )}

            <button
              onClick={() => handleShareBagId(bagId, bindResult === 'success' ? domainInput.trim() : undefined)}
              style={{ ...primaryButtonStyle(false), marginBottom: '8px' }}
            >
              📤 {t('createTorrentCompleteShareButton') || 'Поделиться'}
            </button>

            <button
              onClick={resetCreateFlow}
              style={{
                width: '100%',
                background: 'transparent',
                border: `1px solid ${colors.border}`,
                color: colors.text,
                borderRadius: '10px',
                padding: '10px',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              {t('createTorrentCompleteDoneButton') || 'Готово'}
            </button>
          </div>
        </div>
      )}

      {shareModalBagId && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: isDark ? 'rgba(0, 0, 0, 0.7)' : 'rgba(0, 0, 0, 0.5)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={closeShareModal}
        >
          <div
            style={{
              backgroundColor: colors.background,
              borderRadius: '16px',
              padding: '24px',
              maxWidth: '380px',
              width: '100%',
              border: `1px solid ${colors.border}`,
              boxShadow: '0 10px 40px rgba(0, 0, 0, 0.3)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: '40px', textAlign: 'center', marginBottom: '12px' }}>📤</div>
            <h3
              style={{
                margin: '0 0 16px 0',
                fontSize: '17px',
                fontWeight: 700,
                color: colors.text,
                textAlign: 'center',
              }}
            >
              {t('createTorrentShareChoiceTitle') || 'Как поделиться?'}
            </h3>

            <button
              onClick={() => handleShareToTelegram(shareModalBagId)}
              disabled={botShareSent}
              style={{ ...primaryButtonStyle(botShareSent), marginBottom: '8px' }}
            >
              {botShareSent
                ? `✓ ${t('createTorrentShareSentToBot') || 'Отправлено вам в Telegram!'}`
                : `✈️ ${t('createTorrentShareViaTelegram') || 'Поделиться в Telegram'}`}
            </button>

            <button
              onClick={() => handleCopyShareLink(shareModalBagId)}
              style={{
                width: '100%',
                background: 'transparent',
                border: `1px solid ${colors.border}`,
                color: colors.text,
                borderRadius: '10px',
                padding: '10px',
                fontSize: '13px',
                cursor: 'pointer',
                marginBottom: '8px',
              }}
            >
              {linkCopied
                ? `✓ ${t('createTorrentCompleteCopied') || 'Скопировано!'}`
                : `🔗 ${t('createTorrentCopyWebLink') || 'Скопировать веб-ссылку'}`}
            </button>

            <button
              onClick={closeShareModal}
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                color: colors.textSecondary,
                borderRadius: '10px',
                padding: '8px',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              {t('cancel') || 'Отмена'}
            </button>
          </div>
        </div>
      )}
    </Page>
  );
};

export default CreateTorrentPage;
