// tma/src/pages/GiftDnsPage/GiftsClubTab.tsx
//
// Содержимое самостоятельной страницы «Gift+DNS» (/gift-dns, обёртка
// GiftDnsPage.tsx; концепт «Гифто-домен», Obsidian
// Projects/subdom/Гифто-домен (концепт).md, итерация 1). Страница начинается
// сразу с заголовка GIFT + DNS — без шапки блокчейн-профиля (решение
// владельца продукта 2026-12-11, вкладочное разделение убрано как лишнее).
// Нарратив — рулетка «перевода подарка в лимитированный»: юзер вводит
// номер 0000–9999, горизонтальный барабан с разгоном/торможением по
// Безье показывает все существующие гифты этого номера по коллекциям,
// клик по карточке вливает статичную картинку в аватар домена через
// существующий dns_text picture-флоу (ownerMetaService). Домен номера
// свободен → ссылка на минт webdom с реферальным параметром; занят →
// показываем владельца. Проверка владения перед записью — fail-closed,
// как в AvatarSecretPage.

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Lottie from 'lottie-react';
import { Input } from '@telegram-apps/telegram-ui';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

import { ShowSnackbar } from '@/components/ShowSnackbar';
import { apiService } from '@/services/api';
import { useBlockchainItems } from '@/services/blockchainItems/blockchain-items-context.tsx';
import { cleanZoneDisplayName } from '@/services/blockchainItems/blockchain-items-utils';
import { convertUserFriendlyToRaw, getNftOwnerAddress, resolveAddressToDomain } from '@/utils/tonUtils';
import { TransactionService } from '@/services/transactionService';
import { track } from '@/utils/analytics';
import { hapticImpact, hapticNotification, hapticSelection } from '@/utils/haptics';
import { sanitizeGiftLottie, stripGiftBackdrop } from '@/utils/giftLottie';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTonWallet, useTonConnectUI } from '@tonconnect/ui-react';
import { buildOwnerDnsTextPayloads, buildOwnerPicturePayload, resolveDomainNftAddress } from '@/services/ownerMetaService';
import { useDispatch, useSelector } from 'react-redux';
import { fetchNfts } from '@/store/nft/actions';
import { selectAllNfts, selectWalletAddress } from '@/store/nft/nftReducer';
import type { AppDispatch } from '@/store/store';
import type { RootState } from '@/store/rootReducer';
import { GIFT_COLLECTIONS, giftImageUrl, giftTelegramUrl } from '@/data/giftCollections';
import tgLogo from '/src/pages/ManageDomainPage/img/tg_logo.svg';

// То же покрытие газа, что в AvatarSecretPage.handleSave (одно внутреннее
// сообщение change_dns_record).
const MESSAGE_AMOUNT_NANO = '20000000'; // 0.02 TON

const CARD_W = 120;
const CARD_GAP = 12;
const ITEM_W = CARD_W + CARD_GAP;
const SPIN_MS = 3800;
const PROBE_TIMEOUT_MS = 10000;
// Барабан рендерит список несколько раз подряд, чтобы прокрутка всегда
// шла вперёд с видимым разгоном, а не дёргалась на короткой ленте.
const TRACK_REPEAT = 4;

// Турбо (идея владельца продукта 2026-12-11, механика «поймай свою
// коллекцию»): удержание = разгон ленты («кручу сам»), отпускание =
// попытка поймать выбранную коллекцию в огненной зоне по центру.
// Попадание → резкое торможение на своей коллекции; 5 промахов →
// случайная ДРУГАЯ коллекция с тем же номером (ставка — азарт).
const TURBO_ATTEMPTS = 5;
const TURBO_BASE_SPEED = 780; // px/s — спокойная крутка
const TURBO_HOLD_SPEED = 2100; // px/s — разгон при удержании
const TURBO_ACCEL = 2600; // px/s² — скорость подхода к целевой скорости
const TURBO_STOP_MS = 550; // резкое торможение при попадании
const TURBO_FAIL_STOP_MS = 800; // торможение после 5 промахов

// Режим «10k Club» — ТОЛЬКО ResistanceDog (решение владельца продукта 2026-12-11):
// движущая сила — дефицит REDO (~500 GRAM в официальной коллекции) против
// ~100 GRAM за 4-значный домен, дающий доступ к той же картинке в новом
// функциональном NFT. Все остальные коллекции — в «Свободном» режиме.
const CLUB_COLLECTION_SLUG = 'resistancedog';

// Витрина (уточнение владельца продукта 2026-12-11): до ввода номера — медленно
// зацикленная лента REDO с «красивыми» номерами, чтоб визуально было
// понятно, что произойдёт при крутке. 0911 = 911 (ведущий ноль в подписи).
const SHOWCASE_NUMS = [7777, 8080, 5353, 2022, 1011, 7707, 911];

// Очередь «впечатывания» авто-значений при «Создать НФТ»: по одному шагу
// с задержкой 1.5с (азарт лотереи, значения открываются поочерёдно).
const REVEAL_STEP_MS = 1500;
const REVEAL_FIRST_MS = 800;

// Цена минта (уточнение владельца продукта 2026-12-11: старт 0.1 GRAM — заменяет
// ранее фиксированные 0.05). Повышается с каждым минтом на фиксированный
// шаг; кто раньше — дешевле. Шаг под формулу 10k: последняя ≈ 99.99 < 100.
// Реальная цена от числа минтов читается ончейн с контрактом (раунд 1) —
// пока показываем стартовую и следующую как превью механики.
const MINT_START_PRICE_GRAM = 0.1;
const MINT_PRICE_STEP_GRAM = 0.00999;

// Реферальный код webdom (заводится владельцем продукта на webdom.market/referrals).
// Пока пуст — ссылка работает без рефералки; код подставляется через env,
// не хардкодом (см. память subdom-webdom-referral-links).
const WEBDOM_REFERRAL_CODE = (import.meta.env.VITE_WEBDOM_REFERRAL_CODE || '').trim();

interface GiftItem {
  slug: string;
  name: string;
  num: number;
  smallUrl: string;
  largeUrl: string;
  tmeUrl: string;
}

type Phase = 'idle' | 'loading' | 'ready' | 'spinning' | 'stopped';

interface DomainState {
  status: 'free' | 'mine' | 'owned';
  nftAddress?: string;
  owner?: string;
  ownerDomain?: string | null;
}

interface GiftsClubTabProps {
  isTestnet: boolean;
  isDark: boolean;
  colors: {
    accent: string;
    accentGradient: string;
    background: string;
    cardBg: string;
    text: string;
    textSecondary: string;
    border: string;
    shadow: string;
  };
  initialNumber: string | null;
}

// easeInOutCubic — разгон в первой половине, торможение во второй
// (та же форма, что cubic-bezier(0.65, 0, 0.35, 1)); сэмплируем в rAF,
// потому что скролл-позицию барабана анимируем вручную.
const easeInOutCubic = (x: number): number =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

// Авто-якорь (уточнение владельца продукта 2026-12-11): при действии страница сама
// плавно скроллится к той части, где сейчас происходит процесс, — она
// всегда в фокусе. rAF — чтобы скроллиться уже после рендера цели.
const scrollToRef = (ref: { current: HTMLDivElement | null }) => {
  requestAnimationFrame(() => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
};

// Хедер (уточнение владельца продукта 2026-12-11): вместо стокового 🎁 — маленькая
// Lottie REDO #7777 на чёрном (выбор владельца продукта — НЕ самый дорогой; для
// справки: топ листинга Fragment #15367 за 7999 GRAM). Справа от DNS —
// BigYears «First website» (#7470) на чёрном — тот же логотип, что в карточке
// «Каталог .ton-сайтов» IndexPage (поправка 2026-12-12, заменил REDO #1991).
// Рендер — тот же паттерн, что у карточки «Каталог» IndexPage (lottie-react +
// кэш на модуле). Фолбэк при ошибке загрузки — статичная картинка.
const HEADER_REDO_LOTTIE_URL = 'https://nft.fragment.com/gift/resistancedog-7777.lottie.json';
const HEADER_DNS_LOTTIE_URL = 'https://nft.fragment.com/gift/bigyear-7470.lottie.json';
// Иконки списка возможностей — НЕ стоковые эмодзи (поправка владельца
// продукта 2026-12-12): Аватар — lottie Plush Pepe «Pepemint» (#1579,
// зелёная стоковая пепа с сердцем — выбор владельца продукта); Сайт —
// BigYears «First website»; Кнопки на маркетплейсе — lottie Input Key
// «Verification» (#76017). Фон гифтов снимается (stripGiftBackdrop) —
// модельки анимируются поверх фона страницы; размеры увеличены для
// читаемости (фидбек 2026-12-12).
const FEATURE_AVATAR_LOTTIE_URL = 'https://nft.fragment.com/gift/plushpepe-1579.lottie.json';
const FEATURE_BUTTONS_LOTTIE_URL = 'https://nft.fragment.com/gift/inputkey-76017.lottie.json';
const headerLottieCache: Record<string, object> = {};
const headerLottiePromises: Record<string, Promise<object>> = {};

function loadHeaderLottie(url: string): Promise<object> {
  if (headerLottieCache[url]) return Promise.resolve(headerLottieCache[url]);
  if (!headerLottiePromises[url]) {
    headerLottiePromises[url] = fetch(url)
      .then((res) => res.json())
      .then((data) => {
        const clean = stripGiftBackdrop(sanitizeGiftLottie(data));
        headerLottieCache[url] = clean;
        return clean;
      });
  }
  return headerLottiePromises[url];
}

const HeaderLottie: React.FC<{ url: string; fallbackSrc: string; size: number }> = ({ url, fallbackSrc, size }) => {
  const [animationData, setAnimationData] = useState<object | null>(headerLottieCache[url] ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (animationData) return;
    let cancelled = false;
    loadHeaderLottie(url)
      .then((data) => {
        if (!cancelled) setAnimationData(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [url, animationData]);

  // Каждый инстанс получает СВОЮ глубокую копию animationData: lottie-web
  // мутирует переданный объект при инициализации, и два <Lottie> с одним
  // общим объектом (кэш на модуле) могут упасть на чтении .length у
  // уже изменённых слоёв/assets (REDO с precomp-assets особенно).
  const animationCopy = useMemo(
    () => (animationData ? (JSON.parse(JSON.stringify(animationData)) as object) : null),
    [animationData]
  );

  if (failed) {
    return <img src={fallbackSrc} alt="" style={{ width: size, height: size, objectFit: 'cover', borderRadius: 6 }} />;
  }
  if (!animationCopy) return <Box sx={{ width: size, height: size }} />;
  return <Lottie animationData={animationCopy} loop style={{ width: size, height: size }} />;
};

// Неоновая подсветка ТЕКУЩЕГО шага (договорённость 2026-12-11): инпут,
// куда надо кликнуть сейчас, мигает акцентом — поэтапная интуитивная
// навигация. Единый хелпер для всех инпутов/селектов.
const neonPulseSx = (active: boolean, colors: { accent: string; shadow: string; border: string }) =>
  active
    ? {
        border: `1px solid ${colors.accent}`,
        '@keyframes giftNeon': {
          '0%, 100%': { boxShadow: `0 0 3px ${colors.shadow}` },
          '50%': { boxShadow: `0 0 16px ${colors.shadow}` },
        },
        animation: 'giftNeon 1.2s ease-in-out infinite',
      }
    : { border: `1px solid ${colors.border}` };

// Шеврон справа внутри селекта (appearance:none убирает нативную стрелку) —
// чтоб было видно, что список раскрывается.
const SelectChevron: React.FC<{ color: string }> = ({ color }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const probeImage = (url: string): Promise<boolean> =>
  new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => {
      img.src = '';
      resolve(false);
    }, PROBE_TIMEOUT_MS);
    img.onload = () => {
      clearTimeout(timer);
      resolve(true);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    img.src = url;
  });

// Клубный домен — 4н имя. Единый предикат для гейта и исключения филлеров
// (ревью f5: две копии разъезжаются при следующей поправке определения).
const clubDomainsOf = (ds: { name: string }[]) => ds.filter((d) => /^\d{1,4}\.ton$/.test(d.name));

// Общий механизм «случайные существующие номера гифтов» (ревью f4/f7/f8):
// сэмплинг 1–9999 с учётом ВСЕХ draws (drawCap — защита от фриза, когда
// исключения покрывают почти весь диапазон) + батч-пробинг с early-resolve
// по want-му успеху (не ждём медленнейший probe ради уже набранных).
// Стратегии путей сохраняются параметрами: Клубы — 1 батч ≤24, «По номеру»
// — до 6 раундов по 10.
async function probeRandomGiftNums(
  slug: string,
  want: number,
  exclude: Set<number>,
  opts: { rounds: number; batchSize: number; drawCap: number }
): Promise<number[]> {
  const found: number[] = [];
  const tried = new Set<number>();
  let draws = 0;
  for (let round = 0; round < opts.rounds && found.length < want; round += 1) {
    const batch: number[] = [];
    while (batch.length < opts.batchSize && draws < opts.drawCap) {
      draws += 1;
      const x = 1 + Math.floor(Math.random() * 9999);
      if (exclude.has(x) || tried.has(x)) continue;
      tried.add(x);
      batch.push(x);
    }
    if (batch.length === 0) break;
    const okNums = await new Promise<number[]>((resolve) => {
      const ok: number[] = [];
      let settled = 0;
      batch.forEach((x) => {
        probeImage(giftImageUrl(slug, x, 'small')).then((good) => {
          settled += 1;
          if (good) ok.push(x);
          if (ok.length >= want || settled === batch.length) resolve(ok.slice(0, want));
        });
      });
    });
    found.push(...okNums);
  }
  return found;
}

export const GiftsClubTab: React.FC<GiftsClubTabProps> = ({ isTestnet, isDark, colors, initialNumber }) => {
  const { t } = useLanguage();
  const wallet = useTonWallet();
  const [tonConnectUI] = useTonConnectUI();
  const { proxyCollections, sbtCollections, ensureData } = useBlockchainItems();

  // Режимы блока «Gift+DNS» (структура 2026-12-11): Клубы (цифры, под-табы
  // 10k/100k/1m — активен только 10k, остальные откроются по заполнению),
  // Слова (буквы, скоро), Свободный (любая коллекция), TOP HOLDERS (скоро).
  const [mode, setMode] = useState<'clubs' | 'words' | 'free' | 'holders'>('clubs');
  const [freeCollection, setFreeCollection] = useState('');
  // Свободный — двухэтажный (решение владельца продукта 2026-12-11):
  // «По номеру» = селект коллекции + случайный номер 1–9999 (под него
  // webdom mint-диплинк); «По коллекциям» = инпут номера (как в Клубах),
  // рулетка останавливается на случайной коллекции с этим номером.
  const [freeSubTab, setFreeSubTab] = useState<'byNumber' | 'byCollection'>('byNumber');
  // Telegram-профиль — опциональный шаг (решение владельца продукта 2026-12-11):
  // галочка СТОИТ изначально, юзер может СНЯТЬ её и отключить шаг —
  // не заставляем деанониться. Юзернейм сам по себе тоже по желанию.
  const [tgUsername, setTgUsername] = useState('');
  const [tgEnabled, setTgEnabled] = useState(true);
  // 10k Club — один шаг без инпута (решение 2026-12-11): номер берётся из
  const [numberInput, setNumberInput] = useState(initialNumber ?? '');
  const [num, setNum] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [gifts, setGifts] = useState<GiftItem[]>([]);
  // Остановка рулетки ПРЕДРЕШЕНА вводом (без рандома): индекс цели в списке.
  const [spinTargetIdx, setSpinTargetIdx] = useState(0);
  const [selected, setSelected] = useState<GiftItem | null>(null);
  const [domainState, setDomainState] = useState<DomainState | null>(null);
  const [domainLoading, setDomainLoading] = useState(false);
  const [targetDomain, setTargetDomain] = useState<{ name: string; address: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // «Печать» авто-значений финальной карточки: revealStep — сколько строк
  // уже открыто (0–4), revealing — идёт очередь, mintRevealed — всё открыто.
  const [revealStep, setRevealStep] = useState(0);
  const [revealing, setRevealing] = useState(false);
  const [mintRevealed, setMintRevealed] = useState(false);
  const [snackbar, setSnackbar] = useState<React.ReactElement | null>(null);

  const trackRef = useRef<HTMLDivElement>(null);
  const rouletteRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLDivElement>(null);
  const spinRafRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const lastTickIdxRef = useRef<number>(-1);

  // Турбо-состояние: active — лента крутится по кругу, holding — кнопка
  // зажата (разгон), attempts — оставшиеся попытки поймать момент,
  // flash — короткая вспышка «попал/промах» для визуала.
  const [turboActive, setTurboActive] = useState(false);
  const [turboHolding, setTurboHolding] = useState(false);
  const [turboAttempts, setTurboAttempts] = useState(TURBO_ATTEMPTS);
  const [turboFlash, setTurboFlash] = useState<'hit' | 'miss' | null>(null);
  const turboRafRef = useRef<number | null>(null);
  const turboPosRef = useRef(0);
  const turboSpeedRef = useRef(TURBO_BASE_SPEED);
  const turboHoldingRef = useRef(false);
  const turboLastTsRef = useRef(0);
  const turboListRef = useRef<{ list: GiftItem[]; targetIdx: number } | null>(null);
  const turboFlashTimerRef = useRef<number | null>(null);

  const showSnackbar = (message: string, type: 'success' | 'error' = 'success') => {
    setSnackbar(<ShowSnackbar message={message} type={type} onClose={() => setSnackbar(null)} />);
  };

  // Свои домены для вливания аватара, если домен номера занят не юзером —
  // тот же фильтр по creator_address/owner_address, что в AvatarSecretPage
  // (tutorialUserDomains) и ProfileWidget.getUserZones.
  // DNS-домены аккаунта (4н из webdom и прочие .ton NFT) в платформенных
  // коллекциях НЕ лежат — гейт Клубов ложно говорил «нет домена» при полном
  // портфеле (баг 2026-12-12). Переиспользуем готовый механизм «Менеджера
  // записей»: fetchNfts (toncenter, платный ключ, пагинация) собирает ВСЕ
  // NFT аккаунта в store/nft, имена DNS-доменов — в content.domain.
  const dispatch = useDispatch<AppDispatch>();
  const nftStoreWallet = useSelector(selectWalletAddress);
  const allNfts = useSelector((state: RootState) => selectAllNfts(state, isTestnet));
  useEffect(() => {
    const addr = wallet?.account?.address;
    if (!addr) return;
    if ((nftStoreWallet || '').toLowerCase() !== addr.toLowerCase()) {
      dispatch(fetchNfts({ walletAddress: addr, isTestnet }));
    }
  }, [wallet?.account?.address, nftStoreWallet, dispatch, isTestnet]);

  const walletDnsDomains = useMemo(
    () =>
      allNfts
        .map((n) => ({ name: String(n.dns || n.title || '').toLowerCase(), address: n.address }))
        .filter((d) => /^[a-z0-9-]+\.ton$/.test(d.name)),
    [allNfts]
  );

  const myDomains = useMemo(() => {
    const myAddress = wallet?.account?.address;
    if (!myAddress) return [];
    const normalized = convertUserFriendlyToRaw(myAddress).toLowerCase();
    const fromCollections = (cols: any[]) =>
      cols
        .filter((col) => (col.creator_address || col.owner_address || '').toLowerCase() === normalized)
        .map((col) => ({
          name: cleanZoneDisplayName(col.name || '').toLowerCase(),
          address: col.address as string,
        }));
    const platform = [...fromCollections(proxyCollections), ...fromCollections(sbtCollections)];
    const seen = new Set(platform.map((d) => d.name));
    return [...platform, ...walletDnsDomains.filter((d) => !seen.has(d.name))];
  }, [wallet?.account?.address, proxyCollections, sbtCollections, walletDnsDomains]);

  // Страница Gift+DNS — самостоятельная (в т.ч. вход по диплинку): сама
  // подключаемся к УЖЕ существующему сбору списка при подключении кошелька
  // (ensureData — single-flight, повторные вызовы ждут тот же обход).
  // Без этого на прямом заходе коллекции пусты и гейт Клубов ложно
  // показывал «нет домена» при полном портфеле (баг 2026-12-12).
  useEffect(() => {
    ensureData().catch(() => {
      /* ошибка загрузки не блокирует страницу — гейт покажет подсказку */
    });
  }, [ensureData]);

  const stopSpinAnimation = useCallback(() => {
    if (spinRafRef.current !== null) {
      cancelAnimationFrame(spinRafRef.current);
      spinRafRef.current = null;
    }
    if (turboRafRef.current !== null) {
      cancelAnimationFrame(turboRafRef.current);
      turboRafRef.current = null;
    }
    turboListRef.current = null;
    turboHoldingRef.current = false;
    setTurboActive(false);
    setTurboHolding(false);
  }, []);

  const resetReveal = useCallback(() => {
    if (revealTimerRef.current !== null) {
      clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    setRevealStep(0);
    setRevealing(false);
    setMintRevealed(false);
  }, []);

  useEffect(
    () => () => {
      stopSpinAnimation();
      if (revealTimerRef.current !== null) clearTimeout(revealTimerRef.current);
      if (turboFlashTimerRef.current !== null) clearTimeout(turboFlashTimerRef.current);
    },
    [stopSpinAnimation]
  );

  // Статус домена номера: свободен (не найден резолвером) / мой / чужой.
  // Резолв — существующий resolveDomainNftAddress (с ретраем на 429),
  // владельца дотягиваем через getNftOwnerAddress, как в AvatarSecretPage.
  const checkDomain = useCallback(
    async (n: number) => {
      setDomainLoading(true);
      setDomainState(null);
      try {
        const resolved = await resolveDomainNftAddress(`${n}.ton`, isTestnet);
        if (!resolved) {
          setDomainState({ status: 'free' });
          return;
        }
        const owner = await getNftOwnerAddress(resolved.nftAddress, isTestnet);
        const myAddress = wallet?.account?.address;
        const isMine =
          !!myAddress &&
          !!owner &&
          convertUserFriendlyToRaw(myAddress).toLowerCase() === convertUserFriendlyToRaw(owner).toLowerCase();
        if (isMine) {
          setDomainState({ status: 'mine', nftAddress: resolved.nftAddress, owner: owner ?? undefined });
          setTargetDomain({ name: `${n}.ton`, address: resolved.nftAddress });
        } else {
          const ownerDomain = owner ? await resolveAddressToDomain(owner, isTestnet) : null;
          setDomainState({
            status: 'owned',
            nftAddress: resolved.nftAddress,
            owner: owner ?? undefined,
            ownerDomain,
          });
        }
      } catch {
        setDomainState(null);
      } finally {
        setDomainLoading(false);
      }
    },
    [isTestnet, wallet?.account?.address]
  );

  // anchorScroll=false — вход по диплинку: страница остаётся на верху
  // (шапка не обрезана), рулетка крутится на своём месте внизу экрана.
  // Якоря при действиях юзера остаются (уточнение владельца продукта 2026-12-11).
  const spin = useCallback(
    (list: GiftItem[], targetIdx: number, anchorScroll = true) => {
      const el = trackRef.current;
      if (!el || list.length === 0) {
        setPhase('stopped');
        return;
      }
      stopSpinAnimation();
      setPhase('spinning');
      setSelected(null);
      hapticImpact('light');
      if (anchorScroll) scrollToRef(rouletteRef);

      // Цель предрешена ВЫБОРОМ до спина (ввод/селект в free, случайный
      // выбор среди своих доменов в Клубах) — во второй копии ленты,
      // чтобы прокрутка всегда шла вперёд.
      let target = (list.length * 2 + targetIdx) * ITEM_W - (el.clientWidth - CARD_W) / 2;
      const start = el.scrollLeft;
      while (target < start + el.clientWidth * 2) target += list.length * ITEM_W;
      const t0 = performance.now();
      lastTickIdxRef.current = -1;

      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / SPIN_MS);
        el.scrollLeft = start + (target - start) * easeInOutCubic(p);
        // Тактильные щелчки при пересечении карточек — «эффект присутствия».
        const centerIdx = Math.floor((el.scrollLeft + (el.clientWidth - CARD_W) / 2) / ITEM_W);
        if (centerIdx !== lastTickIdxRef.current) {
          lastTickIdxRef.current = centerIdx;
          hapticSelection();
        }
        if (p < 1) {
          spinRafRef.current = requestAnimationFrame(step);
        } else {
          spinRafRef.current = null;
          setSelected(list[targetIdx]);
          setPhase('stopped');
          hapticImpact('medium');
          hapticNotification('success');
          track('gifts_spin_stopped', { count: list.length });
          if (anchorScroll) scrollToRef(selectedRef);
        }
      };
      spinRafRef.current = requestAnimationFrame(step);
    },
    [stopSpinAnimation]
  );

  const loadNumber = useCallback(
    async (n: number, anchorScroll = true) => {
      stopSpinAnimation();
      setNum(n);
      setSelected(null);
      setTargetDomain(null);
      resetReveal();
      setPhase('loading');
      setGifts([]);
      track('gifts_number_submitted', { num: n });
      checkDomain(n);

      // Нумерация гифтов с 1 (resistancedog-0000 → 404, проверено) —
      // для 0 гифтов не существует, статус домена всё равно показываем.
      if (n < 1) {
        setPhase('ready');
        return;
      }
      const colName = GIFT_COLLECTIONS.find((c) => c.slug === CLUB_COLLECTION_SLUG)?.name ?? 'Resistance Dogs';
      const target: GiftItem = {
        slug: CLUB_COLLECTION_SLUG,
        name: colName,
        num: n,
        smallUrl: giftImageUrl(CLUB_COLLECTION_SLUG, n, 'small'),
        largeUrl: giftImageUrl(CLUB_COLLECTION_SLUG, n, 'large'),
        tmeUrl: giftTelegramUrl(CLUB_COLLECTION_SLUG, n),
      };
      const targetExists = await probeImage(target.smallUrl);
      if (!targetExists) {
        setPhase('ready');
        return;
      }
      // Филлеры — ЛЮБЫЕ существующие номера «по всем» 1–9999; исключён
      // только целевой (не дублировать карточку). Модель владельца
      // продукта 2026-12-12: выпасть может любой номер; свои номера
      // больше не прячем из ленты.
      const exclude = new Set<number>([n]);
      let fillerNums = await probeRandomGiftNums(CLUB_COLLECTION_SLUG, 7, exclude, {
        rounds: 1,
        batchSize: 24,
        drawCap: 60,
      });
      if (fillerNums.length < 3) {
        fillerNums = [
          ...fillerNums,
          ...SHOWCASE_NUMS.filter((x) => x !== n && !fillerNums.includes(x)),
        ].slice(0, 7);
      }
      const fillers: GiftItem[] = fillerNums.map((x) => ({
        slug: CLUB_COLLECTION_SLUG,
        name: colName,
        num: x,
        smallUrl: giftImageUrl(CLUB_COLLECTION_SLUG, x, 'small'),
        largeUrl: giftImageUrl(CLUB_COLLECTION_SLUG, x, 'large'),
        tmeUrl: giftTelegramUrl(CLUB_COLLECTION_SLUG, x),
      }));
      const list = [...fillers.slice(0, 3), target, ...fillers.slice(3)];
      const idx = Math.min(3, list.length - 1);
      setGifts(list);
      setSpinTargetIdx(idx);
      setPhase('ready');
      // rAF: лента должна отрендериться до старта спина (trackRef иначе null).
      requestAnimationFrame(() => spin(list, idx, anchorScroll));
    },
    [checkDomain, spin, stopSpinAnimation, resetReveal]
  );

  // Приход по диплинку с номером (?gifts=7707) — сразу загружаем, но БЕЗ
  // скролла страницы: верх (шапка GIFT+DNS) не обрезан, лента рулетки
  // видна внизу экрана в стартовом положении (уточнение владельца продукта
  // 2026-12-11: центрирование при заходе обрезало верх — так не надо).
  useEffect(() => {
    if (initialNumber && /^\d{1,4}$/.test(initialNumber)) {
      loadNumber(parseInt(initialNumber, 10), false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 10k Club: один шаг — «Крутить» (модель владельца продукта 2026-12-12,
  // финальная): выпасть может ЛЮБОЙ существующий номер. У владельца 4н
  // доменов остановка — случайно на одном из СВОИХ (с живой картинкой),
  // дальше путь минта NFT с этим REDO. Без 4н доменов рулетка завлекает:
  // падает случайный существующий номер, а паспорт предлагает купить
  // ИМЕННО его на webdom (диплинк с номером + рефералка).
  const handleClubSpin = async () => {
    if (!wallet) {
      showSnackbar(t('walletNotConnected') || 'Подключите кошелёк', 'error');
      return;
    }
    const clubDomains = clubDomainsOf(myDomains);
    let n: number;
    if (clubDomains.length > 0) {
      const nums = clubDomains.map((d) => parseInt(d.name.split('.')[0], 10));
      // Рандомим только среди доменов с ЖИВЫМ REDO-изображением: иначе
      // спин abort'ился на мёртвом номере вместо рулетки.
      const alive = await Promise.all(nums.map((x) => probeImage(giftImageUrl(CLUB_COLLECTION_SLUG, x, 'small'))));
      const liveNums = nums.filter((_, i) => alive[i]);
      const pool = liveNums.length > 0 ? liveNums : nums;
      n = pool[Math.floor(Math.random() * pool.length)];
    } else {
      const found = await probeRandomGiftNums(CLUB_COLLECTION_SLUG, 1, new Set<number>(), {
        rounds: 6,
        batchSize: 10,
        drawCap: 60,
      });
      if (found.length === 0) {
        showSnackbar(t('giftsFreeNoNumber') || 'Не нашёл существующий номер в этой коллекции — попробуй ещё раз', 'error');
        return;
      }
      n = found[0];
    }
    setNumberInput(String(n).padStart(4, '0'));
    loadNumber(n);
  };

  const switchMode = (m: 'clubs' | 'words' | 'free' | 'holders') => {
    if (m === mode) return;
    stopSpinAnimation();
    setMode(m);
    setSelected(null);
    setGifts([]);
    setPhase('idle');
    setDomainState(null);
    resetReveal();
    hapticSelection();
  };

  // Свободный режим: одна выбранная коллекция + номер. Домен номера здесь
  // не проверяем (смысл режима — аватар из любой коллекции, не матч домена) —
  // целевой домен юзер выбирает пикером своих доменов ниже.
  // Общий список для спокойного спина и Турбо: гифты с ТЕМ ЖЕ номером из
  // разных коллекций (визуал), номер всегда совпадает с введённым.
  // Существование фильтруем загрузкой превью. slug=null («По коллекциям»)
  // — остановка на СЛУЧАЙНОЙ коллекции.
  const buildFreeGiftList = async (n: number, slug: string | null): Promise<{ found: GiftItem[]; idx: number } | null> => {
    if (n < 1 || (slug !== null && !GIFT_COLLECTIONS.some((c) => c.slug === slug))) return null;
    const candidates: GiftItem[] = GIFT_COLLECTIONS.map((c) => ({
      slug: c.slug,
      name: c.name,
      num: n,
      smallUrl: giftImageUrl(c.slug, n, 'small'),
      largeUrl: giftImageUrl(c.slug, n, 'large'),
      tmeUrl: giftTelegramUrl(c.slug, n),
    }));
    const exists = await Promise.all(candidates.map((c) => probeImage(c.smallUrl)));
    const found = candidates.filter((_, i) => exists[i]);
    if (found.length === 0) return null;
    const idx = slug === null ? Math.floor(Math.random() * found.length) : found.findIndex((g) => g.slug === slug);
    return idx < 0 ? null : { found, idx };
  };

  const handleFreeSubmit = async () => {
    if (!/^\d{1,4}$/.test(numberInput)) return;
    const n = parseInt(numberInput, 10);
    stopSpinAnimation();
    setNum(n);
    setSelected(null);
    setTargetDomain(null);
    setDomainState(null);
    resetReveal();
    setPhase('loading');
    setGifts([]);
    track('gifts_free_submitted', { num: n });
    const built = await buildFreeGiftList(n, null);
    if (!built) {
      setPhase('ready');
      return;
    }
    setGifts(built.found);
    setSpinTargetIdx(built.idx);
    setPhase('ready');
    // rAF: лента должна отрендериться до старта спина (trackRef иначе null).
    requestAnimationFrame(() => spin(built.found, built.idx));
  };

  // «По номеру»: выбрана коллекция — выпадает СЛУЧАЙНЫЙ существующий
  // номер 1–9999 (пробинг картинок батчами, тиражи коллекций неизвестны).
  // Под выпавший номер — статус домена и webdom mint-диплинк с уже
  // забитым значением (два направления: крутанул → купи домен → NFT).
  const handleFreeByNumberSpin = async () => {
    const col = GIFT_COLLECTIONS.find((c) => c.slug === freeCollection);
    if (!col) return;
    stopSpinAnimation();
    setSelected(null);
    setTargetDomain(null);
    setDomainState(null);
    resetReveal();
    setPhase('loading');
    setGifts([]);
    setNum(null);
    track('gifts_free_bynumber_started', { slug: freeCollection });
    const foundNums = await probeRandomGiftNums(col.slug, 7, new Set<number>(), {
      rounds: 6,
      batchSize: 10,
      drawCap: 60,
    });
    if (foundNums.length === 0) {
      setPhase('ready');
      showSnackbar(t('giftsFreeNoNumber') || 'Не нашёл существующий номер в этой коллекции — попробуй ещё раз', 'error');
      return;
    }
    const targetN = foundNums[0];
    const items: GiftItem[] = foundNums.map((n) => ({
      slug: col.slug,
      name: col.name,
      num: n,
      smallUrl: giftImageUrl(col.slug, n, 'small'),
      largeUrl: giftImageUrl(col.slug, n, 'large'),
      tmeUrl: giftTelegramUrl(col.slug, n),
    }));
    const fillers = items.slice(1);
    const list = [...fillers.slice(0, 3), items[0], ...fillers.slice(3)];
    const idx = Math.min(3, list.length - 1);
    setNum(targetN);
    setGifts(list);
    setSpinTargetIdx(idx);
    checkDomain(targetN);
    setPhase('ready');
    requestAnimationFrame(() => spin(list, idx));
  };

  const switchFreeSubTab = (s: 'byNumber' | 'byCollection') => {
    if (s === freeSubTab) return;
    stopSpinAnimation();
    setFreeSubTab(s);
    setSelected(null);
    setGifts([]);
    setPhase('idle');
    setNum(null);
    setDomainState(null);
    setTargetDomain(null);
    resetReveal();
    hapticSelection();
  };

  // ── Турбо: «поймай свою коллекцию» ─────────────────────────────────────
  // Бесконечная крутка по кругу: скорость плавно стремится к целевой
  // (удержание = разгон, «кручу сам»). Позиция копится в turboPosRef,
  // scrollLeft — остаток по ширине списка (лента в TRACK_REPEAT копиях).
  const turboAttemptsRef = useRef(TURBO_ATTEMPTS);

  const turboTick = useCallback((now: number) => {
    const el = trackRef.current;
    const data = turboListRef.current;
    if (!el || !data) return;
    const dt = Math.min(0.05, (now - turboLastTsRef.current) / 1000);
    turboLastTsRef.current = now;
    const targetSpeed = turboHoldingRef.current ? TURBO_HOLD_SPEED : TURBO_BASE_SPEED;
    const dv = TURBO_ACCEL * dt;
    turboSpeedRef.current += Math.max(-dv, Math.min(dv, targetSpeed - turboSpeedRef.current));
    turboPosRef.current += turboSpeedRef.current * dt;
    const listWidth = data.list.length * ITEM_W;
    el.scrollLeft = turboPosRef.current % listWidth;
    // Тактильные щелчки при удержании — «джойстик»-ощущение крутки.
    const centerIdx = Math.floor((el.scrollLeft + (el.clientWidth - CARD_W) / 2) / ITEM_W) % data.list.length;
    if (turboHoldingRef.current && centerIdx !== lastTickIdxRef.current) {
      lastTickIdxRef.current = centerIdx;
      hapticSelection();
    }
    turboRafRef.current = requestAnimationFrame(turboTick);
  }, []);

  const flashTurbo = (kind: 'hit' | 'miss') => {
    setTurboFlash(kind);
    if (turboFlashTimerRef.current !== null) clearTimeout(turboFlashTimerRef.current);
    turboFlashTimerRef.current = window.setTimeout(() => setTurboFlash(null), 650);
  };

  // Резкое торможение на карточке idx (вперёд, с выбегом) и финал спина.
  const turboStop = (idx: number, ms: number, outcome: 'hit' | 'fail') => {
    const el = trackRef.current;
    const data = turboListRef.current;
    if (!el || !data) return;
    if (turboRafRef.current !== null) {
      cancelAnimationFrame(turboRafRef.current);
      turboRafRef.current = null;
    }
    turboHoldingRef.current = false;
    setTurboHolding(false);
    const listWidth = data.list.length * ITEM_W;
    const start = turboPosRef.current;
    let target = idx * ITEM_W - (el.clientWidth - CARD_W) / 2;
    while (target < start + el.clientWidth * 0.6) target += listWidth;
    const t0 = performance.now();
    const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      turboPosRef.current = start + (target - start) * easeOut(p);
      el.scrollLeft = turboPosRef.current % listWidth;
      if (p < 1) {
        turboRafRef.current = requestAnimationFrame(step);
        return;
      }
      turboRafRef.current = null;
      turboListRef.current = null;
      setTurboActive(false);
      setSelected(data.list[idx]);
      setSpinTargetIdx(idx);
      setPhase('stopped');
      if (outcome === 'hit') {
        hapticImpact('heavy');
        hapticNotification('success');
        showSnackbar(t('giftsTurboHit') || 'Поймал свою коллекцию!');
        track('gifts_turbo_hit', { num: data.list[idx].num });
      } else {
        hapticNotification('warning');
        showSnackbar(t('giftsTurboFail') || '5 промахов — выпала случайная коллекция', 'error');
        track('gifts_turbo_fail', { num: data.list[idx].num });
      }
      scrollToRef(selectedRef);
    };
    turboRafRef.current = requestAnimationFrame(step);
  };

  // Педаль на рулетке: список уже загружен (лупа/спокойный спин) — Турбо
  // переиспользует его без повторного пробинга. Цель — выбранная
  // коллекция, если её гифт с этим номером есть в списке.
  const handleTurboStart = () => {
    if (mode !== 'free' || gifts.length < 2 || phase === 'loading') return;
    // Цель — предрешённая остановка текущего спина: в «По номеру» это
    // выпавший номер, в «По коллекциям» — случайная коллекция.
    const targetIdx = spinTargetIdx;
    stopSpinAnimation();
    setSelected(null);
    resetReveal();
    turboAttemptsRef.current = TURBO_ATTEMPTS;
    setTurboAttempts(TURBO_ATTEMPTS);
    turboListRef.current = { list: gifts, targetIdx };
    turboPosRef.current = trackRef.current?.scrollLeft ?? 0;
    turboSpeedRef.current = TURBO_BASE_SPEED;
    lastTickIdxRef.current = -1;
    setPhase('spinning');
    setTurboActive(true);
    hapticImpact('medium');
    track('gifts_turbo_started', { num: gifts[targetIdx].num, slug: gifts[targetIdx].slug });
    turboLastTsRef.current = performance.now();
    turboRafRef.current = requestAnimationFrame(turboTick);
  };

  // Зажал = разгон; отпустил = попытка. Попадание = карточка выбранной
  // коллекции под центральным маркером в момент отпускания.
  const handleTurboPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!turboActive) {
      handleTurboStart();
      return;
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    turboHoldingRef.current = true;
    setTurboHolding(true);
    hapticImpact('light');
  };

  const handleTurboRelease = () => {
    if (!turboActive || !turboHoldingRef.current) return;
    turboHoldingRef.current = false;
    setTurboHolding(false);
    const el = trackRef.current;
    const data = turboListRef.current;
    if (!el || !data) return;
    const listWidth = data.list.length * ITEM_W;
    const pos = turboPosRef.current % listWidth;
    const centerIdx = Math.floor((pos + (el.clientWidth - CARD_W) / 2) / ITEM_W) % data.list.length;
    if (centerIdx === data.targetIdx) {
      flashTurbo('hit');
      turboStop(data.targetIdx, TURBO_STOP_MS, 'hit');
      return;
    }
    turboAttemptsRef.current -= 1;
    const left = turboAttemptsRef.current;
    setTurboAttempts(left);
    flashTurbo('miss');
    hapticImpact('rigid');
    hapticNotification('error');
    track('gifts_turbo_miss', { attemptsLeft: left });
    if (left <= 0) {
      let rnd = Math.floor(Math.random() * data.list.length);
      if (rnd === data.targetIdx) rnd = (rnd + 1) % data.list.length;
      turboStop(rnd, TURBO_FAIL_STOP_MS, 'fail');
    }
  };

  const handleSelect = (g: GiftItem) => {
    // В 10k Club и «По номеру» филлеры с чужими номерами не выбираются —
    // остановка предрешена (без путаницы «домен N ↔ гифт M»).
    if ((mode === 'clubs' || (mode === 'free' && freeSubTab === 'byNumber')) && num !== null && g.num !== num) return;
    stopSpinAnimation();
    setSelected(g);
    setPhase('stopped');
    resetReveal();
    hapticSelection();
    scrollToRef(selectedRef);
  };

  const webdomMintUrl =
    num !== null
      ? `https://webdom.market/mint/specific?domain=${num}${WEBDOM_REFERRAL_CODE ? `&r=${encodeURIComponent(WEBDOM_REFERRAL_CODE)}` : ''}`
      : 'https://webdom.market/mint';

  const handleSetAvatar = async () => {
    if (!wallet) {
      showSnackbar(t('walletNotConnected') || 'Подключите кошелёк', 'error');
      return;
    }
    if (!selected) return;
    const target =
      domainState?.status === 'mine' && domainState.nftAddress && num !== null
        ? { name: `${num}.ton`, address: domainState.nftAddress }
        : targetDomain;
    if (!target) {
      showSnackbar(t('giftsPickDomain') || 'Выберите свой домен для аватара', 'error');
      return;
    }

    setSaving(true);
    scrollToRef(selectedRef);
    try {
      // Fail-closed: перепроверяем владельца прямо перед транзакцией —
      // кеш коллекций/статус домена мог устареть между выбором и отправкой.
      const owner = await getNftOwnerAddress(target.address, isTestnet);
      if (
        !owner ||
        convertUserFriendlyToRaw(owner).toLowerCase() !==
          convertUserFriendlyToRaw(wallet.account.address).toLowerCase()
      ) {
        showSnackbar(t('giftsNotOwner') || 'Редактировать может только владелец домена', 'error');
        return;
      }
      // До чеканки NFT нативно готовим блокчейн-профиль под капотом
      // (уточнение владельца продукта 2026-12-11): picture = ссылка картинки гифта,
      // title = название NFT, category = NFT, description = «Паспорт этого
      // домена находится по ссылке» → ведёт на subdom. 3 text + 1 picture =
      // ровно 4 сообщения — лимит v3/v4-кошелька (см. AvatarSecretPage).
      const passportUrl = `${window.location.origin}/gift-dns?num=${selected.num}`;
      const nftTitle = `${selected.name} #${selected.num}`;
      const nftDescription = `${t('giftsPassportDesc') || 'Паспорт этого домена находится по ссылке'}: ${passportUrl}`;
      const textPayloads = await buildOwnerDnsTextPayloads({
        title: nftTitle,
        description: nftDescription,
        category: 'NFT',
      });
      const picturePayload = await buildOwnerPicturePayload(selected.largeUrl);
      const result = await TransactionService.sendTransaction(
        tonConnectUI,
        {
          validUntil: Math.floor(Date.now() / 1000) + 300,
          messages: [...textPayloads, picturePayload].map((payload) => ({
            address: target.address,
            amount: MESSAGE_AMOUNT_NANO,
            payload,
          })),
        },
        {
          network: isTestnet ? 'testnet' : 'mainnet',
          verifyBlockchain: true,
          action: 'gifts_avatar_set',
        }
      );
      if (!result.success) {
        showSnackbar(result.error || t('giftsSaveError') || 'Транзакция не подтверждена', 'error');
        return;
      }
      apiService.setNetwork(isTestnet);
      apiService.notifyContentUpdated(target.name, target.address, wallet.account.address, {
        pictureUrl: selected.largeUrl,
        title: nftTitle,
        description: nftDescription,
        category: 'NFT',
      });
      track('gifts_avatar_set', { num: selected.num, slug: selected.slug });
      showSnackbar(t('giftsSaved') || 'Аватар сохранён ончейн', 'success');
    } catch (e: any) {
      showSnackbar(e?.message || t('giftsSaveError') || 'Ошибка сохранения', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Гейт 10k Club (решение владельца продукта 2026-12-11): минт/запись возможны, только
  // если кошелёк TonConnect владеет доменом номера (ончейн-проверка владельца
  // в checkDomain — совпадение адреса с привязанным доменом из инпута).
  // Проверки владения самим REDO-гифтом СОЗНАТЕЛЬНО НЕТ: чужой редо можно —
  // иначе отпадает мотивация покупать оставшиеся 4н домены 10k Club.
  const clubGatePassed = mode !== 'clubs' || domainState?.status === 'mine';

  // Авто-значения «печати» финальной карточки: заполняются по формуле из
  // выбранного гифта и домена. Торрент в итерации 1 не читается из DNS —
  // честно «не привязан», привязка bagID появится с минтером.
  const mintValues = [
    {
      key: 'profile',
      label: t('giftsStepProfile') || 'Профиль',
      value: targetDomain ? `${window.location.origin}/avatar-secret?address=${targetDomain.address}` : '',
    },
    {
      key: 'transfer',
      label: t('giftsStepTransfer') || 'Перевод',
      value: wallet?.account?.address ? `https://my.tt/transfer/${wallet.account.address}` : '',
    },
    {
      key: 'site',
      label: t('giftsStepSite') || 'Сайт',
      // .ton обязателен в отображаемом значении (фидбек 2026-12-12:
      // было tonsite://author, должно быть tonsite://author.ton).
      value: targetDomain
        ? `tonsite://${targetDomain.name.endsWith('.ton') ? targetDomain.name : `${targetDomain.name}.ton`}`
        : '',
    },
    {
      key: 'torrent',
      label: t('giftsStepTorrent') || 'Торрент',
      value: t('giftsTorrentUnbound') || 'не привязан',
    },
  ];

  const canMint = !!selected && !!targetDomain && clubGatePassed && !revealing && !mintRevealed;

  // «Создать НФТ»: поочерёдная печать значений поверх ??? (очередь 1.5с).
  // Сам минт NFT откроется в раунде 1 (контракт ещё не создан) — после
  // печати честно показываем «скоро»; реальное действие сейчас — «Влить в аватар».
  const handleMintPreview = () => {
    if (!canMint) return;
    setRevealing(true);
    hapticImpact('medium');
    scrollToRef(selectedRef);
    let step = 0;
    const tick = () => {
      step += 1;
      setRevealStep(step);
      hapticSelection();
      if (step < mintValues.length) {
        revealTimerRef.current = window.setTimeout(tick, REVEAL_STEP_MS);
      } else {
        revealTimerRef.current = null;
        setRevealing(false);
        setMintRevealed(true);
        hapticNotification('success');
        track('gifts_mint_preview_revealed', { num: selected?.num });
      }
    };
    revealTimerRef.current = window.setTimeout(tick, REVEAL_FIRST_MS);
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    borderRadius: '12px',
    padding: '10px 15px',
    background: isDark ? '#0D0D0D' : '#FFFFFF',
    border: `1px solid ${colors.border}`,
    color: colors.text,
  };

  const cardStyle: React.CSSProperties = {
    padding: '16px',
    borderRadius: '14px',
    marginBottom: '15px',
    background: colors.cardBg,
    border: `1px solid ${colors.border}`,
    boxShadow: `0 0 16px ${colors.shadow}`,
  };

  const buttonSx = {
    borderRadius: '25px',
    textTransform: 'none' as const,
    fontWeight: 700,
    background: colors.accentGradient,
    color: isDark ? '#000000' : '#FFFFFF',
    boxShadow: `0 4px 14px ${colors.shadow}`,
    '&:hover': { background: colors.accentGradient, opacity: 0.9 },
    '&.Mui-disabled': { background: colors.border, color: colors.textSecondary },
  };

  const spinning = phase === 'spinning';
  // Педаль Турбо: неактивна, пока рулетка не запущена (фидбек владельца
  // продукта 2026-12-11); во время вращения — горит красным и пульсирует.
  const turboPedalReady = mode === 'free' && gifts.length >= 2 && phase !== 'loading' && phase !== 'idle';
  const canSave =
    !!selected &&
    !saving &&
    clubGatePassed &&
    (domainState?.status === 'mine' || !!targetDomain);

  return (
    <Box sx={{ maxWidth: 425, mx: 'auto', px: 2, pt: 1, pb: '180px' }}>
      {snackbar}

      {/* Шапка блока (уточнение владельца продукта 2026-12-11): название GIFT + DNS,
          ниже — возможности NFT аккуратным списком, не сплошным текстом,
          ещё ниже — рулетка визуалом в центре. Стиль заголовка — как у
          страницы блокчейн-профиля (monospace + accent + свечение). */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.25, mb: 1.5 }}>
        {/* Фон гифтов снят (stripGiftBackdrop) — модельки поверх фона
            страницы, без чёрных подложек (фидбек 2026-12-12); размер 40. */}
        <Box sx={{ display: 'flex' }}>
          <HeaderLottie url={HEADER_REDO_LOTTIE_URL} fallbackSrc={giftImageUrl('resistancedog', 7777, 'small')} size={40} />
        </Box>
        <Typography
          sx={{
            fontFamily: 'monospace',
            fontSize: '22px',
            fontWeight: 700,
            letterSpacing: '1px',
            color: colors.accent,
            textShadow: `0 0 12px ${colors.shadow}`,
          }}
        >
          GIFT + DNS
        </Typography>
        <Box sx={{ display: 'flex' }}>
          <HeaderLottie url={HEADER_DNS_LOTTIE_URL} fallbackSrc={giftImageUrl('bigyear', 7470, 'small')} size={40} />
        </Box>
      </Box>

      {/* Список возможностей уплотнён (фидбек 2026-12-11): в стартовом
          положении лента-витрина должна быть видна внизу экрана. */}
      <Box style={{ ...cardStyle, padding: '10px 16px' }}>
        {[
          {
            // Аватар — lottie Plush Pepe «Pepemint» (#1579): зелёная стоковая
            // пепа с сердцем (выбор владельца продукта 2026-12-12).
            icon: <HeaderLottie url={FEATURE_AVATAR_LOTTIE_URL} fallbackSrc={giftImageUrl('plushpepe', 1579, 'small')} size={48} />,
            text: t('giftsFeatureAvatar') || 'Аватар NFT — новый NFT берёт картинку гифта',
          },
          {
            // Telegram-профиль — настоящий логотип Telegram (тот же svg, что в ManageDomainPage), не эмодзи-самолётик.
            icon: <img src={tgLogo} alt="" style={{ width: 30, height: 30, objectFit: 'contain' }} />,
            text: t('giftsFeatureTelegram') || 'Telegram-профиль — редирект на ваш аккаунт в Telegram (по желанию)',
          },
          {
            // Блокчейн-профиль — прежняя иконка 🪪 (Input Key переехал в «Кнопки», фидбек 2026-12-12).
            icon: <span style={{ fontSize: '22px', lineHeight: '30px' }}>🪪</span>,
            text: t('giftsFeatureProfile') || 'Блокчейн-профиль — имя, описание, категория ончейн',
          },
          {
            icon: <span style={{ fontSize: '22px', lineHeight: '30px' }}>💸</span>,
            text: t('giftsFeatureTransfer') || 'Перевод — диплинк в кошелёк с забитым адресатом',
          },
          {
            // Сайт — тот же BigYears «First website», что справа от DNS в шапке и в карточке «Каталог .ton-сайтов».
            icon: <HeaderLottie url={HEADER_DNS_LOTTIE_URL} fallbackSrc={giftImageUrl('bigyear', 7470, 'small')} size={48} />,
            text: t('giftsFeatureSite') || 'Сайт — tonsite на твоём домене',
          },
          {
            // Торрент — папка в палитре карточки «Создать торрент» IndexPage.
            icon: (
              <svg width="30" height="30" viewBox="0 0 24 24" fill={isDark ? '#FFA500' : '#2563EB'} aria-hidden>
                <path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z" />
              </svg>
            ),
            text: t('giftsFeatureTorrent') || 'Торрент — файлы в TON Storage по диплинку',
          },
          {
            // Кнопки на маркетплейсе — lottie Input Key «Verification» (#76017).
            icon: <HeaderLottie url={FEATURE_BUTTONS_LOTTIE_URL} fallbackSrc={giftImageUrl('inputkey', 76017, 'small')} size={48} />,
            text: t('giftsFeatureButtons') || 'Кнопки на маркетплейсе — все возможности в одном NFT',
          },
        ].map((f, i) => (
          <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 0.5 }}>
            {/* overflow visible: модель гифта занимает ~60% канваса 512×512,
                поэтому lottie рендерим крупнее бокса — визуально вровень
                с эмодзи/svg (фидбек 2026-12-12 «выглядят меньше остальных»). */}
            <Box sx={{ width: 30, height: 30, flexShrink: 0, overflow: 'visible', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {f.icon}
            </Box>
            <Typography sx={{ fontSize: '12px', color: colors.textSecondary, lineHeight: '18px' }}>
              {f.text}
            </Typography>
          </Box>
        ))}
      </Box>

      {/* Три таба режимов — НАД блоком с инпутом. Модерн-сегментед-контрол
          (уточнение владельца продукта 2026-12-11: покрасивее, современней, побольше):
          общий контейнер-карточка, крупные кнопки с иконкой над подписью,
          активная — градиент + свечение + лёгкий scale, плавные переходы. */}
      <Box
        sx={{
          display: 'flex',
          gap: 0.5,
          mb: 1.5,
          p: 0.5,
          borderRadius: '18px',
          background: colors.cardBg,
          border: `1px solid ${colors.border}`,
          boxShadow: `0 2px 12px ${isDark ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.06)'}`,
        }}
      >
        {([
          { id: 'clubs' as const, icon: '🎰', label: t('giftsModeClubs') || 'Клубы' },
          { id: 'free' as const, icon: '🎨', label: t('giftsModeFree') || 'Свободный' },
          { id: 'words' as const, icon: '🔤', label: t('giftsModeWords') || 'Слова' },
          { id: 'holders' as const, icon: '🏆', label: 'TOP HOLDERS' },
        ]).map((m) => {
          const active = mode === m.id;
          return (
            <Box
              key={m.id}
              component="button"
              onClick={() => switchMode(m.id)}
              sx={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.25,
                border: 'none',
                borderRadius: '14px',
                py: 1.25,
                px: 1,
                cursor: 'pointer',
                opacity: m.id === 'holders' ? 0.75 : 1,
                background: active ? colors.accentGradient : 'transparent',
                boxShadow: active ? `0 4px 16px ${colors.shadow}` : 'none',
                transform: active ? 'scale(1.02)' : 'scale(1)',
                transition: 'background 0.25s, box-shadow 0.25s, transform 0.25s',
                '&:hover': active ? {} : { background: `${colors.accent}14` },
              }}
            >
              <span style={{ fontSize: '18px', lineHeight: 1 }}>{m.icon}</span>
              <span
                style={{
                  fontSize: '12.5px',
                  fontWeight: 800,
                  letterSpacing: '0.4px',
                  whiteSpace: 'nowrap',
                  color: active ? (isDark ? '#000000' : '#FFFFFF') : colors.textSecondary,
                }}
              >
                {m.label}
              </span>
            </Box>
          );
        })}
      </Box>

      {/* Под-табы Клубов: 10k активен, 100k/1m задизейблены — откроются
          по заполнению (номера получаются походу, не скупаются заранее).
          Лимиты: 10k — 0000–9999, 100k — 00000–99999, 1m — 000000–999999. */}
      {mode === 'clubs' && (
        <Box sx={{ mb: 1.5 }}>
          <Box sx={{ display: 'flex', gap: 0.75, justifyContent: 'center' }}>
            {([
              { id: '10k', label: '10k', enabled: true },
              { id: '100k', label: '100k 🔒', enabled: false },
              { id: '1m', label: '1m 🔒', enabled: false },
            ]).map((tier) => (
              <Box
                key={tier.id}
                component="button"
                disabled={!tier.enabled}
                sx={{
                  border: `1px solid ${tier.enabled ? 'transparent' : colors.border}`,
                  borderRadius: '20px',
                  px: 2.5,
                  py: 0.75,
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: tier.enabled ? 'pointer' : 'not-allowed',
                  opacity: tier.enabled ? 1 : 0.55,
                  background: tier.enabled ? colors.accentGradient : colors.cardBg,
                  color: tier.enabled ? (isDark ? '#000000' : '#FFFFFF') : colors.textSecondary,
                  boxShadow: tier.enabled ? `0 2px 10px ${colors.shadow}` : 'none',
                }}
              >
                {tier.label}
              </Box>
            ))}
          </Box>
          <Typography sx={{ fontSize: '10px', color: colors.textSecondary, textAlign: 'center', mt: 0.75, lineHeight: 1.4 }}>
            {t('giftsClubsFillHint') ||
              '100k и 1m откроются по заполнению — номера получаются походу, а не скупаются заранее. Лимиты: 10k — 0000–9999, 100k — 00000–99999, 1m — 000000–999999.'}
          </Typography>
        </Box>
      )}

      {mode === 'words' && (
        <Box style={cardStyle}>
          <Alert severity="info" sx={{ fontSize: '12px' }}>
            {t('giftsWordsSoon') ||
              'Слова (буквы) — скоро. Домены-слова и их гифт-паспорта появятся в следующих раундах.'}
          </Alert>
        </Box>
      )}

      {mode === 'free' && (
        <Box style={cardStyle}>
          {/* Двухэтажный Свободный (решение владельца продукта 2026-12-11):
              «По номеру» — селект коллекции, выпадает случайный номер;
              «По коллекциям» — инпут номера, случайная коллекция.
              Названия под-вкладок — как продиктовано владельцем продукта. */}
          <Box sx={{ display: 'flex', gap: 0.75, justifyContent: 'center', mb: 1.5 }}>
            {([
              { id: 'byNumber' as const, label: t('giftsFreeByNumber') || 'По номеру' },
              { id: 'byCollection' as const, label: t('giftsFreeByCollection') || 'По коллекциям' },
            ]).map((st) => (
              <Box
                key={st.id}
                component="button"
                onClick={() => switchFreeSubTab(st.id)}
                sx={{
                  border: `1px solid ${freeSubTab === st.id ? 'transparent' : colors.border}`,
                  borderRadius: '20px',
                  px: 2.5,
                  py: 0.75,
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: freeSubTab === st.id ? colors.accentGradient : colors.cardBg,
                  color: freeSubTab === st.id ? (isDark ? '#000000' : '#FFFFFF') : colors.textSecondary,
                  boxShadow: freeSubTab === st.id ? `0 2px 10px ${colors.shadow}` : 'none',
                }}
              >
                {st.label}
              </Box>
            ))}
          </Box>
          {freeSubTab === 'byNumber' ? (
            <>
              <Typography sx={{ fontSize: '13px', color: colors.textSecondary, mb: 1.5, lineHeight: 1.5 }}>
                {t('giftsFreeByNumberIntro') ||
                  'Выбери коллекцию — выпадет случайный номер (1–9999). Под него можно сразу заминтить домен на webdom и сделать гифто-домен NFT.'}
              </Typography>
              <Box sx={{ position: 'relative', mb: '12px', borderRadius: '12px', ...neonPulseSx(!freeCollection, colors) }}>
                <select
                  value={freeCollection}
                  onChange={(e) => setFreeCollection(e.target.value)}
                  style={{ ...inputStyle, appearance: 'none' as const, cursor: 'pointer', border: 'none', marginBottom: 0, paddingRight: 36, width: '100%' }}
                >
                  <option value="">{t('giftsPickCollection') || 'Коллекция гифтов…'}</option>
                  {GIFT_COLLECTIONS.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <SelectChevron color={freeCollection ? colors.textSecondary : colors.accent} />
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'center' }}>
                <Button
                  onClick={handleFreeByNumberSpin}
                  disabled={phase === 'loading' || !freeCollection}
                  sx={{ ...buttonSx, px: 4, py: 1.25, fontSize: '15px', minWidth: 180 }}
                >
                  {phase === 'loading' ? '...' : t('giftsSpin') || 'Крутить'}
                </Button>
              </Box>
            </>
          ) : (
            <>
              <Typography sx={{ fontSize: '13px', color: colors.textSecondary, mb: 1.5, lineHeight: 1.5 }}>
                {t('giftsFreeIntro') ||
                  'Введи номер — рулетка остановится на случайной коллекции с этим номером. Создай NFT: картинка подарка + возможности DNS-записей твоего домена.'}
              </Typography>
              {/* Лимиты номеров как в Клубах (10k активен, 100k/1m — по заполнению) */}
              <Box sx={{ display: 'flex', gap: 0.75, justifyContent: 'center', mb: 1.5 }}>
                {([
                  { id: '10k', label: '10k', enabled: true },
                  { id: '100k', label: '100k 🔒', enabled: false },
                  { id: '1m', label: '1m 🔒', enabled: false },
                ]).map((tier) => (
                  <Box
                    key={tier.id}
                    component="button"
                    disabled={!tier.enabled}
                    sx={{
                      border: `1px solid ${tier.enabled ? 'transparent' : colors.border}`,
                      borderRadius: '20px',
                      px: 2.5,
                      py: 0.75,
                      fontSize: '13px',
                      fontWeight: 800,
                      cursor: tier.enabled ? 'pointer' : 'not-allowed',
                      opacity: tier.enabled ? 1 : 0.55,
                      background: tier.enabled ? colors.accentGradient : colors.cardBg,
                      color: tier.enabled ? (isDark ? '#000000' : '#FFFFFF') : colors.textSecondary,
                      boxShadow: tier.enabled ? `0 2px 10px ${colors.shadow}` : 'none',
                    }}
                  >
                    {tier.label}
                  </Box>
                ))}
              </Box>
              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
                <Box sx={{ width: '100%', maxWidth: 220, borderRadius: '14px', ...neonPulseSx(!numberInput, colors) }}>
                  <Input
                    placeholder={t('giftsNumberPlaceholder') || 'Номер 0000–9999'}
                    value={numberInput}
                    inputMode="numeric"
                    onChange={(e) => setNumberInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleFreeSubmit();
                    }}
                    style={{ ...inputStyle, border: 'none', marginBottom: 0, fontSize: '22px', fontFamily: 'monospace', fontWeight: 700, textAlign: 'center', letterSpacing: '3px', padding: '14px 16px' }}
                  />
                </Box>
                {/* Кнопка-лупа вместо текста «Показать» (фидбек 2026-12-11:
                    текст без паддингов выглядел дешево) — иконка search в духе
                    IndexPage, квадратная с паддингами, вровень с инпутом. */}
                <Button
                  onClick={handleFreeSubmit}
                  disabled={phase === 'loading' || !/^\d{1,4}$/.test(numberInput)}
                  aria-label={t('giftsShow') || 'Показать'}
                  sx={{
                    ...buttonSx,
                    minWidth: 56,
                    width: 56,
                    height: 48,
                    px: 0,
                    py: 0,
                    borderRadius: '12px',
                    flexShrink: 0,
                  }}
                >
                  {phase === 'loading' ? (
                    '…'
                  ) : (
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="11" cy="11" r="7" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  )}
                </Button>
              </Box>
            </>
          )}
          {/* Подсказка Турбо; сама кнопка-«педаль» — НА рулетке в углу
              ленты (фидбек владельца продукта 2026-12-11: не в блоке
              инпутов, а наложенной на полоску, как педаль). */}
          <Typography sx={{ fontSize: '10.5px', color: colors.textSecondary, textAlign: 'center', mt: 0.75, lineHeight: 1.4 }}>
            {t('giftsTurboHint') ||
              'Зажми и отпусти, когда твоя коллекция в огненной зоне по центру. Все 5 промахов → случайная коллекция с тем же номером.'}
          </Typography>
        </Box>
      )}

      <Box style={{ ...cardStyle, display: mode === 'clubs' ? 'block' : 'none' }}>
        <Typography sx={{ fontSize: '13px', color: colors.textSecondary, mb: 1.5, lineHeight: 1.5 }}>
          {t('giftsIntro') ||
            'Один шаг: нажмите «Крутить» — рулетка остановится на REDO с номером вашего 4-значного домена.'}
        </Typography>
        {/* Один шаг без инпута (решение 2026-12-11): смысл рулетки —
            интрига «что выпадет», а по итогу выпадает номер привязанного
            домена. Инпут остаётся только в «Свободном» режиме. */}
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
          <Button
            sx={{ ...buttonSx, px: 4, py: 1.25, fontSize: '15px', minWidth: 180 }}
            onClick={handleClubSpin}
            disabled={phase === 'loading' || spinning}
          >
            {phase === 'loading' ? '...' : t('giftsSpin') || 'Крутить'}
          </Button>
        </Box>
      </Box>

      {mode === 'holders' && (
        <Box style={cardStyle}>
          <Alert severity="info" sx={{ fontSize: '12px' }}>
            {t('giftsHoldersSoon') ||
              'Коллекция маскотов TOP HOLDERS — скоро. Минт откроется в раунде 1 запуска, только для владельцев доменов из whitelist.'}
          </Alert>
        </Box>
      )}

      {/* Витрина: idle-состояние режима 10k Club — бесконечная медленная
          лента (2 копии списка, translateX -50%, marginRight вместо gap —
          бесшовный цикл). Клик по карточке сразу крутит этот номер. */}
      {mode === 'clubs' && phase === 'idle' && (
        <Box style={{ ...cardStyle, padding: '12px 0' }}>
          <Box sx={{ textAlign: 'center', color: colors.accent, fontSize: '16px', lineHeight: 1, mb: 0.5 }}>
            ▼
          </Box>
          <Box sx={{ overflow: 'hidden', pb: 1 }}>
            <Box
              sx={{
                display: 'flex',
                width: 'max-content',
                '@keyframes giftMarquee': {
                  '0%': { transform: 'translateX(0)' },
                  '100%': { transform: 'translateX(-50%)' },
                },
                animation: 'giftMarquee 36s linear infinite',
                '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
              }}
            >
              {[...SHOWCASE_NUMS, ...SHOWCASE_NUMS].map((n, i) => (
                <Box
                  key={`${n}-${i}`}
                  onClick={() => {
                    setNumberInput(String(n).padStart(4, '0'));
                    loadNumber(n);
                  }}
                  sx={{
                    width: CARD_W,
                    flexShrink: 0,
                    marginRight: `${CARD_GAP}px`,
                    cursor: 'pointer',
                    borderRadius: '12px',
                    border: `2px solid ${colors.border}`,
                    background: isDark ? '#0D0D0D' : '#FFFFFF',
                    overflow: 'hidden',
                    '&:hover': { borderColor: colors.accent, boxShadow: `0 0 12px ${colors.shadow}` },
                    transition: 'border-color 0.2s, box-shadow 0.2s',
                  }}
                >
                  <img
                    src={giftImageUrl(CLUB_COLLECTION_SLUG, n, 'small')}
                    alt={`ResistanceDog #${n}`}
                    style={{ width: '100%', height: CARD_W, objectFit: 'cover', display: 'block' }}
                    draggable={false}
                  />
                  <Typography sx={{ fontSize: '11px', color: colors.textSecondary, textAlign: 'center', py: 0.5, fontFamily: 'monospace' }}>
                    #{String(n).padStart(4, '0')}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Box>
          <Typography sx={{ fontSize: '10px', color: colors.textSecondary, textAlign: 'center', px: 2 }}>
            {t('giftsShowcaseHint') || 'Витрина: так будет крутиться рулетка — введите номер или нажмите на карточку'}
          </Typography>
        </Box>
      )}

      {phase === 'loading' && (
        <Typography sx={{ fontSize: '12px', color: colors.textSecondary, textAlign: 'center', mb: 2 }}>
          {t('giftsLoading') || 'Ищем гифты с этим номером…'}
        </Typography>
      )}

      {(phase === 'ready' || spinning || phase === 'stopped') && gifts.length === 0 && num !== null && (
        <Alert severity="info" sx={{ mb: 2, fontSize: '12px' }}>
          {t('giftsNone') || 'Гифтов с этим номером не найдено'}
        </Alert>
      )}

      {(mode === 'free' || (gifts.length > 0 && mode === 'clubs')) && (
        <Box ref={rouletteRef} style={{ ...cardStyle, padding: '12px 0', position: 'relative', overflow: 'hidden' }}>
          {/* Указатель рулетки — по центру, карточка под ним после остановки */}
          <Box sx={{ textAlign: 'center', color: colors.accent, fontSize: '16px', lineHeight: 1, mb: 0.5 }}>
            ▼
          </Box>
          {turboActive && (
            <>
              {/* Огненная зона по центру — «момент» для отпускания Турбо.
                  Вспышка зелёным/красным на попадание/промах. */}
              <Box
                sx={{
                  position: 'absolute',
                  left: '50%',
                  top: 26,
                  transform: 'translateX(-50%)',
                  width: CARD_W + 10,
                  height: CARD_W + 10,
                  borderRadius: '14px',
                  border: `2px solid ${turboFlash === 'hit' ? '#22C55E' : turboFlash === 'miss' ? '#EF4444' : '#FF6B00'}`,
                  boxShadow: `0 0 ${turboHolding ? 26 : 14}px rgba(255,107,0,${turboHolding ? 0.9 : 0.55})`,
                  pointerEvents: 'none',
                  zIndex: 2,
                  transition: 'border-color 0.15s, box-shadow 0.2s',
                }}
              />
              {/* Антураж скорости по краям — «горит огнём», ярче при удержании */}
              <Box
                sx={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: 46,
                  pointerEvents: 'none',
                  zIndex: 1,
                  background: 'linear-gradient(to right, rgba(255,61,0,0.5), rgba(255,158,0,0.18), transparent)',
                  animation: 'turboFlicker 0.35s ease-in-out infinite alternate',
                  '@keyframes turboFlicker': {
                    from: { opacity: turboHolding ? 0.8 : 0.4 },
                    to: { opacity: turboHolding ? 1 : 0.65 },
                  },
                }}
              />
              <Box
                sx={{
                  position: 'absolute',
                  right: 0,
                  top: 0,
                  bottom: 0,
                  width: 46,
                  pointerEvents: 'none',
                  zIndex: 1,
                  background: 'linear-gradient(to left, rgba(255,61,0,0.5), rgba(255,158,0,0.18), transparent)',
                  animation: 'turboFlicker 0.35s ease-in-out infinite alternate',
                }}
              />
            </>
          )}
          {/* Во время Турбо — что ловить: номер («По номеру») или коллекция
              («По коллекциям»). Цель предрешена, но без подсказки не прицелиться. */}
          {turboActive && gifts[spinTargetIdx] && (
            <Box
              sx={{
                position: 'absolute',
                top: 8,
                right: 10,
                zIndex: 3,
                fontSize: '11px',
                fontWeight: 800,
                color: '#FF6B00',
                background: isDark ? 'rgba(0,0,0,0.65)' : 'rgba(255,255,255,0.85)',
                px: 1,
                py: 0.25,
                borderRadius: '8px',
                pointerEvents: 'none',
              }}
            >
              🎯 {freeSubTab === 'byNumber' ? `#${String(gifts[spinTargetIdx].num).padStart(4, '0')}` : gifts[spinTargetIdx].name}
            </Box>
          )}
          <Box
            ref={trackRef}
            sx={{
              display: 'flex',
              gap: `${CARD_GAP}px`,
              overflowX: spinning ? 'hidden' : 'auto',
              scrollSnapType: spinning ? 'none' : 'x proximity',
              px: '16px',
              pb: 1,
              // Пустая лента в Свободном до запуска: место под педаль,
              // чтобы она не обрезалась overflow:hidden карточки.
              minHeight: gifts.length === 0 ? CARD_W + 30 : undefined,
              scrollbarWidth: 'none',
              '&::-webkit-scrollbar': { display: 'none' },
            }}
          >
            {Array.from({ length: TRACK_REPEAT }).flatMap((_, rep) =>
              gifts.map((g) => {
                // Ключ с номером: в Клубах/«По номеру» все карточки одного
                // slug — без номера ключи дублируются. Подпись: там же
                // важен номер, в «По коллекциям» — название коллекции.
                const isSelected = selected?.slug === g.slug && selected?.num === g.num;
                const byNum = mode === 'clubs' || (mode === 'free' && freeSubTab === 'byNumber');
                const locked = byNum && num !== null && g.num !== num;
                return (
                  <Box
                    key={`${rep}-${g.slug}-${g.num}`}
                    onClick={() => handleSelect(g)}
                    sx={{
                      width: CARD_W,
                      flexShrink: 0,
                      scrollSnapAlign: 'center',
                      cursor: locked ? 'default' : 'pointer',
                      borderRadius: '12px',
                      border: `2px solid ${isSelected ? colors.accent : colors.border}`,
                      boxShadow: isSelected ? `0 0 12px ${colors.shadow}` : 'none',
                      background: isDark ? '#0D0D0D' : '#FFFFFF',
                      overflow: 'hidden',
                      transition: 'border-color 0.2s, box-shadow 0.2s',
                    }}
                  >
                    <img
                      src={g.smallUrl}
                      alt={`${g.name} #${g.num}`}
                      style={{ width: '100%', height: CARD_W, objectFit: 'cover', display: 'block' }}
                      draggable={false}
                    />
                    <Typography
                      sx={{
                        fontSize: '10px',
                        color: colors.textSecondary,
                        textAlign: 'center',
                        py: 0.5,
                        px: 0.5,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {byNum ? `#${String(g.num).padStart(4, '0')}` : g.name}
                    </Typography>
                  </Box>
                );
              })
            )}
          </Box>
          {/* Педаль Турбо — наложена в угол ленты (фидбек владельца
              продукта 2026-12-11: не в блоке инпутов, а на самой
              рулетке, как педаль). Зажал = разгон, отпустил = попытка.
              До запуска рулетки — неактивна; при вращении — красная
              пульсация, привлекающая внимание. */}
          {mode === 'free' && (
            <Box
              component="button"
              onPointerDown={handleTurboPointerDown}
              onPointerUp={handleTurboRelease}
              onPointerCancel={handleTurboRelease}
              disabled={!turboPedalReady}
              aria-label={t('giftsTurbo') || 'Турбо'}
              sx={{
                position: 'absolute',
                right: 10,
                bottom: 10,
                zIndex: 3,
                width: 68,
                height: 68,
                borderRadius: '50%',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.25,
                background: turboHolding
                  ? 'linear-gradient(135deg, #FF3D00 0%, #FFD700 100%)'
                  : turboPedalReady && spinning
                    ? 'linear-gradient(135deg, #FF1744 0%, #FF6B00 100%)'
                    : 'linear-gradient(135deg, #FF6B00 0%, #FF9E00 100%)',
                color: '#000000',
                boxShadow: turboActive ? '0 0 22px rgba(255,107,0,0.8)' : '0 4px 14px rgba(255,107,0,0.4)',
                transform: turboHolding ? 'scale(1.08)' : 'scale(1)',
                transition: 'transform 0.15s, box-shadow 0.2s',
                touchAction: 'none',
                userSelect: 'none',
                animation: turboPedalReady && spinning ? 'turboPedalPulse 0.9s ease-in-out infinite' : 'none',
                '@keyframes turboPedalPulse': {
                  '0%, 100%': { boxShadow: '0 0 8px rgba(255,23,68,0.45)', filter: 'brightness(1)' },
                  '50%': { boxShadow: '0 0 26px rgba(255,23,68,0.95)', filter: 'brightness(1.22)' },
                },
                '&:disabled': {
                  background: colors.border,
                  color: colors.textSecondary,
                  boxShadow: 'none',
                  cursor: 'default',
                  animation: 'none',
                  filter: 'none',
                },
              }}
            >
              <span style={{ fontSize: 22, lineHeight: 1 }}>🔥</span>
              <span style={{ fontSize: 10, fontWeight: 800, lineHeight: 1.1 }}>
                {turboActive ? `${turboAttempts}/${TURBO_ATTEMPTS}` : t('giftsTurbo') || 'Турбо'}
              </span>
            </Box>
          )}
          {phase === 'stopped' && (
            <Box sx={{ textAlign: 'center', mt: 1 }}>
              <Button size="small" sx={{ ...buttonSx, fontSize: '12px' }} onClick={() => spin(gifts, spinTargetIdx)}>
                {t('giftsSpinAgain') || 'Крутить ещё'}
              </Button>
            </Box>
          )}
        </Box>
      )}

      {selected && (
        <Box ref={selectedRef} style={cardStyle}>
          {/* «Паспорт» финальной карточки (уточнение владельца продукта 2026-12-11):
              все шаги сразу списком «ключ: значение»; пройденный шаг —
              зелёная галочка; текущий инпут мигает неоном; будущие авто-
              значения — «???» (азарт), при «Создать НФТ» впечатываются
              поочерёдно поверх вопросов; кнопка пульсирует акцентом. */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
            <Typography sx={{ fontFamily: 'monospace', fontSize: '13px', color: colors.textSecondary, minWidth: 92, flexShrink: 0 }}>
              {t('giftsStepAvatar') || 'Аватар'}:
            </Typography>
            <img
              src={selected.smallUrl}
              alt={`${selected.name} #${selected.num}`}
              style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover', border: `1px solid ${colors.border}`, flexShrink: 0 }}
            />
            <Typography sx={{ fontSize: '12px', color: colors.text, flex: 1, minWidth: 0 }}>
              {selected.name} #{selected.num}
            </Typography>
            <span style={{ color: '#22C55E', fontSize: '16px', fontWeight: 700, flexShrink: 0 }}>✓</span>
          </Box>
          <Box sx={{ textAlign: 'right', mb: 1.5 }}>
            <Button
              size="small"
              href={selected.tmeUrl}
              target="_blank"
              rel="noreferrer noopener"
              sx={{ textTransform: 'none', color: colors.accent, p: 0, fontSize: '11px' }}
            >
              {t('giftsOpenTelegram') || 'Открыть в Telegram'} ↗
            </Button>
          </Box>

          {/* Шаг «Домен» — текущий инпут: мигает неоном, пока не заполнен */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
            <Typography sx={{ fontFamily: 'monospace', fontSize: '13px', color: colors.textSecondary, minWidth: 92, flexShrink: 0 }}>
              {t('giftsStepDomain') || 'Домен'}:
            </Typography>
            {domainState?.status === 'mine' && num !== null ? (
              <>
                <Typography sx={{ fontSize: '13px', color: colors.text, flex: 1 }}>{num}.ton</Typography>
                <span style={{ color: '#22C55E', fontSize: '16px', fontWeight: 700 }}>✓</span>
              </>
            ) : mode === 'free' && freeSubTab === 'byCollection' ? (
              <>
                <Box
                  sx={{
                    position: 'relative',
                    flex: 1,
                    minWidth: 0,
                    borderRadius: '12px',
                    ...neonPulseSx(!targetDomain, colors),
                  }}
                >
                  <select
                    value={targetDomain?.address ?? ''}
                    onChange={(e) => {
                      const d = myDomains.find((x) => x.address === e.target.value);
                      setTargetDomain(d ?? null);
                    }}
                    style={{ ...inputStyle, appearance: 'none' as const, cursor: 'pointer', border: 'none', marginBottom: 0, paddingRight: 36, width: '100%' }}
                  >
                    <option value="">{t('giftsPickDomain') || 'Выберите свой домен для аватара'}</option>
                    {myDomains.map((d) => (
                      <option key={d.address} value={d.address}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <SelectChevron color={targetDomain ? colors.textSecondary : colors.accent} />
                </Box>
                {targetDomain && (
                  <span style={{ color: '#22C55E', fontSize: '16px', fontWeight: 700, flexShrink: 0 }}>✓</span>
                )}
              </>
            ) : (
              <Typography sx={{ fontSize: '13px', color: colors.textSecondary, flex: 1 }}>
                —
              </Typography>
            )}
          </Box>

          {domainLoading && (
            <Typography sx={{ fontSize: '11px', color: colors.textSecondary, mb: 1 }}>
              {t('giftsDomainChecking') || 'Проверяю домен номера…'}
            </Typography>
          )}

          {domainState?.status === 'free' && (
            <Alert severity="success" sx={{ mb: 1.5, fontSize: '12px' }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span>{t('giftsDomainFree') || 'Домен не найден — вероятно, свободен'}</span>
                <Button
                  size="small"
                  href={webdomMintUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  sx={{ ...buttonSx, alignSelf: 'flex-start', fontSize: '12px' }}
                >
                  {t('giftsMintWebdom') || 'Заминтить на webdom'} ↗
                </Button>
              </Box>
            </Alert>
          )}

          {domainState?.status === 'owned' && (
            <Alert severity="warning" sx={{ mb: 1.5, fontSize: '12px' }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                <span>
                  {t('giftsDomainOwner') || 'Владелец'}:{' '}
                  {domainState.ownerDomain ||
                    (domainState.owner
                      ? `${domainState.owner.slice(0, 6)}...${domainState.owner.slice(-4)}`
                      : '—')}
                </span>
                {domainState.owner && (
                  <Button
                    size="small"
                    href={`https://tonviewer.com/${domainState.owner}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    sx={{ textTransform: 'none', color: colors.accent, p: 0, fontSize: '12px', alignSelf: 'flex-start' }}
                  >
                    Tonviewer ↗
                  </Button>
                )}
                {mode === 'clubs' && num !== null && (
                  <>
                    <span>
                      {t('giftsClubGateOwned') ||
                        'Минт 10k Club возможен только владельцу этого домена — купите домен, и гифт-паспорт ваш.'}
                    </span>
                    <Button
                      size="small"
                      href={`https://webdom.market/domain/${num}.ton${WEBDOM_REFERRAL_CODE ? `?r=${encodeURIComponent(WEBDOM_REFERRAL_CODE)}` : ''}`}
                      target="_blank"
                      rel="noreferrer noopener"
                      sx={{ ...buttonSx, alignSelf: 'flex-start', fontSize: '12px' }}
                    >
                      {t('giftsBuyDomain') || 'Купить домен'} ↗
                    </Button>
                  </>
                )}
              </Box>
            </Alert>
          )}

          {/* Telegram-профиль — ОПЦИОНАЛЬНЫЙ шаг: инпут юзернейма + чекбокс
              «отключить» рядом (уточнение владельца продукта 2026-12-11). */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
            <Typography sx={{ fontFamily: 'monospace', fontSize: '13px', color: colors.textSecondary, minWidth: 92, flexShrink: 0 }}>
              {t('giftsStepTelegram') || 'Telegram'}:
            </Typography>
            <input
              type="text"
              value={tgUsername}
              disabled={!tgEnabled}
              placeholder={t('giftsTgPlaceholder') || 'Юзернейм (по желанию)'}
              onChange={(e) =>
                setTgUsername(e.target.value.replace(/^@/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 32))
              }
              style={{ ...inputStyle, flex: 1, marginBottom: 0, opacity: tgEnabled ? 1 : 0.5 }}
            />
            {tgUsername && tgEnabled && (
              <span style={{ color: '#22C55E', fontSize: '16px', fontWeight: 700, flexShrink: 0 }}>✓</span>
            )}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1.5, pl: '100px' }}>
            <input
              type="checkbox"
              id="giftsTgEnable"
              checked={tgEnabled}
              onChange={(e) => setTgEnabled(e.target.checked)}
              style={{ width: 14, height: 14, cursor: 'pointer' }}
            />
            <label htmlFor="giftsTgEnable" style={{ fontSize: '11px', color: colors.textSecondary, cursor: 'pointer' }}>
              {t('giftsTgInclude') || 'Добавить Telegram-профиль'}
            </label>
            {!tgEnabled && (
              <Typography sx={{ fontSize: '11px', color: colors.textSecondary }}>
                — {t('giftsTgDisabled') || 'отключено'}
              </Typography>
            )}
          </Box>

          {/* Авто-шаги: «???» до «Создать НФТ», затем поочерёдная печать */}
          {mintValues.map((row, i) => (
            <Box
              key={row.key}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                mb: 1,
                opacity: revealStep > i ? 1 : 0.55,
                transition: 'opacity 0.4s',
              }}
            >
              <Typography sx={{ fontFamily: 'monospace', fontSize: '13px', color: colors.textSecondary, minWidth: 92, flexShrink: 0 }}>
                {row.label}:
              </Typography>
              {revealStep > i ? (
                <Typography
                  sx={{
                    fontSize: '11px',
                    color: colors.text,
                    flex: 1,
                    minWidth: 0,
                    fontFamily: 'monospace',
                    wordBreak: 'break-all',
                    '@keyframes giftPrint': {
                      '0%': { opacity: 0, clipPath: 'inset(0 100% 0 0)' },
                      '100%': { opacity: 1, clipPath: 'inset(0 0 0 0)' },
                    },
                    animation: 'giftPrint 0.9s steps(14, end) both',
                  }}
                >
                  {row.value}
                </Typography>
              ) : (
                <Typography sx={{ fontSize: '13px', color: colors.textSecondary, flex: 1, fontFamily: 'monospace', letterSpacing: '3px' }}>
                  ???
                </Typography>
              )}
            </Box>
          ))}

          {/* Цена крупными цифрами — над кнопкой «Создать НФТ», в низу
              итоговой карточки (уточнение владельца продукта 2026-12-11) */}
          <Box sx={{ textAlign: 'center', my: 1.5 }}>
            <Typography
              sx={{
                fontFamily: 'monospace',
                fontSize: '34px',
                fontWeight: 800,
                lineHeight: 1.1,
                color: colors.accent,
                textShadow: `0 0 14px ${colors.shadow}`,
              }}
            >
              {MINT_START_PRICE_GRAM} GRAM
            </Typography>
            <Typography sx={{ fontSize: '11px', color: colors.textSecondary, mt: 0.25 }}>
              {t('giftsNextPrice') || 'Следующая цена'}: {(MINT_START_PRICE_GRAM + MINT_PRICE_STEP_GRAM).toFixed(2)} GRAM
            </Typography>
          </Box>

          <Button
            fullWidth
            onClick={handleMintPreview}
            disabled={!canMint}
            sx={{
              ...buttonSx,
              mt: 1,
              ...(canMint
                ? {
                    '@keyframes giftPulse': {
                      '0%, 100%': { boxShadow: `0 4px 14px ${colors.shadow}`, filter: 'brightness(1)' },
                      '50%': { boxShadow: `0 0 26px ${colors.shadow}`, filter: 'brightness(1.18)' },
                    },
                    animation: 'giftPulse 1.8s ease-in-out infinite',
                  }
                : {}),
            }}
          >
            {mintRevealed
              ? t('giftsMintSoon') || 'Минт NFT — скоро (раунд 1)'
              : revealing
                ? '…'
                : t('giftsCreateNft') || 'Создать НФТ'}
          </Button>

          <Button fullWidth onClick={handleSetAvatar} disabled={!canSave} sx={{ ...buttonSx, mt: 1.5 }}>
            {saving ? t('giftsSaving') || 'Сохранение…' : t('giftsSetAvatar') || 'Влить в аватар'}
          </Button>
          <Typography sx={{ fontSize: '10px', color: colors.textSecondary, mt: 0.75, lineHeight: 1.4 }}>
            {t('giftsAutoProfileHint') ||
              'До чеканки NFT под капотом готовится блокчейн-профиль домена: картинка гифта + название NFT + категория NFT + описание со ссылкой на паспорт. Сам NFT возьмёт картинку гифта и возможности DNS-записей домена, если вы им владеете.'}
          </Typography>
        </Box>
      )}

      {/* Футер-дисклеймер: правила минта и повышение цены (уточнение
          владельца продукта 2026-12-11) */}
      <Box sx={{ mt: 2, px: 1 }}>
        <Typography sx={{ fontSize: '10px', color: colors.textSecondary, lineHeight: 1.5, textAlign: 'center' }}>
          {t('giftsMintDisclaimer') ||
            'Правила минта: стартовая цена 0.1 GRAM, с каждым минтом цена повышается на фиксированный шаг — ранние участники платят меньше. Минт 10k Club возможен только владельцу домена с соответствующим номером; владение самим гифтом не требуется.'}
        </Typography>
      </Box>
    </Box>
  );
};

export default GiftsClubTab;