// tma/src/pages/GiftDnsPage/GiftsClubTab.tsx
//
// Содержимое самостоятельной страницы «Gift+DNS» (/gift-dns, обёртка
// GiftDnsPage.tsx; концепт «Гифто-домен», Obsidian
// Projects/subdom/Гифто-домен (концепт).md, итерация 1). Страница начинается
// сразу с заголовка GIFT + DNS — без шапки блокчейн-профиля (решение
// Виктора 2026-12-11, вкладочное разделение убрано как лишнее).
// Нарратив — рулетка «перевода подарка в лимитированный»: юзер вводит
// номер 0000–9999, горизонтальный барабан с разгоном/торможением по
// Безье показывает все существующие гифты этого номера по коллекциям,
// клик по карточке вливает статичную картинку в аватар домена через
// существующий dns_text picture-флоу (ownerMetaService). Домен номера
// свободен → ссылка на минт webdom с реферальным параметром; занят →
// показываем владельца. Проверка владения перед записью — fail-closed,
// как в AvatarSecretPage.

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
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
import { useLanguage } from '@/contexts/LanguageContext';
import { useTonWallet, useTonConnectUI } from '@tonconnect/ui-react';
import { buildOwnerPicturePayload, resolveDomainNftAddress } from '@/services/ownerMetaService';
import { GIFT_COLLECTIONS, giftImageUrl, giftTelegramUrl } from '@/data/giftCollections';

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

// Реферальный код webdom (заводится Виктором на webdom.market/referrals).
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

// Авто-якорь (уточнение Виктора 2026-12-11): при действии страница сама
// плавно скроллится к той части, где сейчас происходит процесс, — она
// всегда в фокусе. rAF — чтобы скроллиться уже после рендера цели.
const scrollToRef = (ref: { current: HTMLDivElement | null }) => {
  requestAnimationFrame(() => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
};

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

export const GiftsClubTab: React.FC<GiftsClubTabProps> = ({ isTestnet, isDark, colors, initialNumber }) => {
  const { t } = useLanguage();
  const wallet = useTonWallet();
  const [tonConnectUI] = useTonConnectUI();
  const { proxyCollections, sbtCollections } = useBlockchainItems();

  // Три режима блока «Gift+DNS» (решение Виктора 2026-12-11):
  // club — рулетка по номеру across всех коллекций (10k Club),
  // holders — маскоты TOP HOLDERS (коллекция появится в раунде 1, пока скоро),
  // free — свободный режим: выбираешь конкретную коллекцию гифтов + номер.
  const [mode, setMode] = useState<'club' | 'holders' | 'free'>('club');
  const [freeCollection, setFreeCollection] = useState('');
  const [numberInput, setNumberInput] = useState(initialNumber ?? '');
  const [num, setNum] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [gifts, setGifts] = useState<GiftItem[]>([]);
  const [selected, setSelected] = useState<GiftItem | null>(null);
  const [domainState, setDomainState] = useState<DomainState | null>(null);
  const [domainLoading, setDomainLoading] = useState(false);
  const [targetDomain, setTargetDomain] = useState<{ name: string; address: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [snackbar, setSnackbar] = useState<React.ReactElement | null>(null);

  const trackRef = useRef<HTMLDivElement>(null);
  const rouletteRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLDivElement>(null);
  const spinRafRef = useRef<number | null>(null);
  const lastTickIdxRef = useRef<number>(-1);

  const showSnackbar = (message: string, type: 'success' | 'error' = 'success') => {
    setSnackbar(<ShowSnackbar message={message} type={type} onClose={() => setSnackbar(null)} />);
  };

  // Свои домены для вливания аватара, если домен номера занят не юзером —
  // тот же фильтр по creator_address/owner_address, что в AvatarSecretPage
  // (tutorialUserDomains) и ProfileWidget.getUserZones.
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
    return [...fromCollections(proxyCollections), ...fromCollections(sbtCollections)];
  }, [wallet?.account?.address, proxyCollections, sbtCollections]);

  const stopSpinAnimation = useCallback(() => {
    if (spinRafRef.current !== null) {
      cancelAnimationFrame(spinRafRef.current);
      spinRafRef.current = null;
    }
  }, []);

  useEffect(() => stopSpinAnimation, [stopSpinAnimation]);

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

  const spin = useCallback(
    (list: GiftItem[]) => {
      const el = trackRef.current;
      if (!el || list.length === 0) {
        setPhase('stopped');
        return;
      }
      stopSpinAnimation();
      setPhase('spinning');
      setSelected(null);
      hapticImpact('light');
      scrollToRef(rouletteRef);

      const targetIdx = Math.floor(Math.random() * list.length);
      // Цель — во второй копии ленты, чтобы прокрутка всегда шла вперёд.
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
          scrollToRef(selectedRef);
        }
      };
      spinRafRef.current = requestAnimationFrame(step);
    },
    [stopSpinAnimation]
  );

  const loadNumber = useCallback(
    async (n: number) => {
      stopSpinAnimation();
      setNum(n);
      setSelected(null);
      setTargetDomain(null);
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
      const candidates: GiftItem[] = GIFT_COLLECTIONS.map((c) => ({
        slug: c.slug,
        name: c.name,
        num: n,
        smallUrl: giftImageUrl(c.slug, n, 'small'),
        largeUrl: giftImageUrl(c.slug, n, 'large'),
        tmeUrl: giftTelegramUrl(c.slug, n),
      }));
      // Тиражи коллекций разные — существование номера фильтруем реальной
      // загрузкой превью (404 → не показываем), словаря тиражей нет.
      const exists = await Promise.all(candidates.map((c) => probeImage(c.smallUrl)));
      const found = candidates.filter((_, i) => exists[i]);
      setGifts(found);
      setPhase('ready');
      if (found.length > 0) spin(found);
    },
    [checkDomain, spin, stopSpinAnimation]
  );

  // Приход по диплинку с номером (?gifts=7707) — сразу загружаем.
  useEffect(() => {
    if (initialNumber && /^\d{1,4}$/.test(initialNumber)) {
      loadNumber(parseInt(initialNumber, 10));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = () => {
    if (!/^\d{1,4}$/.test(numberInput)) return;
    loadNumber(parseInt(numberInput, 10));
  };

  const switchMode = (m: 'club' | 'holders' | 'free') => {
    if (m === mode) return;
    stopSpinAnimation();
    setMode(m);
    setSelected(null);
    setGifts([]);
    setPhase('idle');
    setDomainState(null);
    hapticSelection();
  };

  // Свободный режим: одна выбранная коллекция + номер. Домен номера здесь
  // не проверяем (смысл режима — аватар из любой коллекции, не матч домена) —
  // целевой домен юзер выбирает пикером своих доменов ниже.
  const handleFreeSubmit = async () => {
    if (!freeCollection || !/^\d{1,4}$/.test(numberInput)) return;
    const n = parseInt(numberInput, 10);
    stopSpinAnimation();
    setNum(n);
    setSelected(null);
    setTargetDomain(null);
    setDomainState(null);
    setPhase('loading');
    setGifts([]);
    track('gifts_free_submitted', { num: n, slug: freeCollection });
    const col = GIFT_COLLECTIONS.find((c) => c.slug === freeCollection);
    if (!col || n < 1) {
      setPhase('ready');
      return;
    }
    const item: GiftItem = {
      slug: col.slug,
      name: col.name,
      num: n,
      smallUrl: giftImageUrl(col.slug, n, 'small'),
      largeUrl: giftImageUrl(col.slug, n, 'large'),
      tmeUrl: giftTelegramUrl(col.slug, n),
    };
    const exists = await probeImage(item.smallUrl);
    if (exists) {
      setGifts([item]);
      setSelected(item);
      setPhase('stopped');
      hapticNotification('success');
      scrollToRef(selectedRef);
    } else {
      setPhase('ready');
    }
  };

  const handleSelect = (g: GiftItem) => {
    stopSpinAnimation();
    setSelected(g);
    setPhase('stopped');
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
      const payload = await buildOwnerPicturePayload(selected.largeUrl);
      const result = await TransactionService.sendTransaction(
        tonConnectUI,
        {
          validUntil: Math.floor(Date.now() / 1000) + 300,
          messages: [{ address: target.address, amount: MESSAGE_AMOUNT_NANO, payload }],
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
      });
      track('gifts_avatar_set', { num: selected.num, slug: selected.slug });
      showSnackbar(t('giftsSaved') || 'Аватар сохранён ончейн', 'success');
    } catch (e: any) {
      showSnackbar(e?.message || t('giftsSaveError') || 'Ошибка сохранения', 'error');
    } finally {
      setSaving(false);
    }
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
  const canSave =
    !!selected &&
    !saving &&
    (domainState?.status === 'mine' || !!targetDomain);

  return (
    <Box sx={{ maxWidth: 425, mx: 'auto', px: 2, pt: 1, pb: '180px' }}>
      {snackbar}

      {/* Шапка блока (уточнение Виктора 2026-12-11): название GIFT + DNS,
          ниже — возможности NFT аккуратным списком, не сплошным текстом,
          ещё ниже — рулетка визуалом в центре. Стиль заголовка — как у
          страницы блокчейн-профиля (monospace + accent + свечение). */}
      <Box sx={{ textAlign: 'center', mb: 1.5 }}>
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
          🎁 GIFT + DNS
        </Typography>
      </Box>

      <Box style={{ ...cardStyle, padding: '12px 16px' }}>
        {[
          { icon: '🖼️', text: t('giftsFeatureAvatar') || 'Аватар из подарка — влей картинку гифта в аватар домена' },
          { icon: '🪪', text: t('giftsFeatureProfile') || 'Блокчейн-профиль — имя, описание, категория ончейн' },
          { icon: '💸', text: t('giftsFeatureTransfer') || 'Перевод — диплинк в кошелёк с забитым адресатом' },
          { icon: '🌐', text: t('giftsFeatureSite') || 'Сайт — tonsite на твоём домене' },
          { icon: '📦', text: t('giftsFeatureTorrent') || 'Торрент — файлы в TON Storage по диплинку' },
          { icon: '🔘', text: t('giftsFeatureButtons') || 'Кнопки на маркетплейсе — все возможности в одном NFT' },
        ].map((f, i) => (
          <Box key={i} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, py: 0.5 }}>
            <span style={{ fontSize: '14px', lineHeight: '18px', flexShrink: 0 }}>{f.icon}</span>
            <Typography sx={{ fontSize: '12px', color: colors.textSecondary, lineHeight: '18px' }}>
              {f.text}
            </Typography>
          </Box>
        ))}
      </Box>

      {mode === 'free' && (
        <Box style={cardStyle}>
          <Typography sx={{ fontSize: '13px', color: colors.textSecondary, mb: 1.5, lineHeight: 1.5 }}>
            {t('giftsFreeIntro') ||
              'Выберите коллекцию гифтов и номер — картинка подарка вольётся в аватар вашего домена.'}
          </Typography>
          <select
            value={freeCollection}
            onChange={(e) => setFreeCollection(e.target.value)}
            style={{ ...inputStyle, appearance: 'none' as const, cursor: 'pointer', marginBottom: '12px' }}
          >
            <option value="">{t('giftsPickCollection') || 'Коллекция гифтов…'}</option>
            {GIFT_COLLECTIONS.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <Input
              placeholder={t('giftsNumberPlaceholder') || 'Номер 0000–9999'}
              value={numberInput}
              inputMode="numeric"
              onChange={(e) => setNumberInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleFreeSubmit();
              }}
              style={{ ...inputStyle, flex: 1 }}
            />
            <Button
              sx={buttonSx}
              onClick={handleFreeSubmit}
              disabled={phase === 'loading' || !freeCollection || !/^\d{1,4}$/.test(numberInput)}
            >
              {phase === 'loading' ? '...' : t('giftsShow') || 'Показать'}
            </Button>
          </Box>
        </Box>
      )}

      <Box style={{ ...cardStyle, display: mode === 'club' ? 'block' : 'none' }}>
        <Typography sx={{ fontSize: '13px', color: colors.textSecondary, mb: 1.5, lineHeight: 1.5 }}>
          {t('giftsIntro') ||
            'Введите номер гифта — рулетка покажет все подарки с этим номером по всем коллекциям. Кликните карточку, чтобы влить картинку в аватар вашего домена.'}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
          <Input
            placeholder={t('giftsNumberPlaceholder') || 'Номер 0000–9999'}
            value={numberInput}
            inputMode="numeric"
            onChange={(e) => setNumberInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSubmit();
            }}
            style={{ ...inputStyle, flex: 1 }}
          />
          <Button
            sx={buttonSx}
            onClick={handleSubmit}
            disabled={phase === 'loading' || spinning || !/^\d{1,4}$/.test(numberInput)}
          >
            {phase === 'loading' ? '...' : t('giftsSpin') || 'Крутить'}
          </Button>
        </Box>
      </Box>

      {/* Три таба переключения режимов — непосредственно НАД рулеткой
          (уточнение Виктора 2026-12-11): 10k Club / TOP HOLDERS / Свободный */}
      <Box sx={{ display: 'flex', gap: 0.75, justifyContent: 'center', mb: 1.5, flexWrap: 'wrap' }}>
        {([
          { id: 'club' as const, label: '10k Club' },
          { id: 'holders' as const, label: 'TOP HOLDERS' },
          { id: 'free' as const, label: t('giftsModeFree') || 'Свободный' },
        ]).map((m) => {
          const active = mode === m.id;
          return (
            <Box
              key={m.id}
              component="button"
              onClick={() => switchMode(m.id)}
              sx={{
                border: `1px solid ${active ? 'transparent' : colors.border}`,
                borderRadius: '20px',
                px: 1.75,
                py: 0.5,
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                background: active ? colors.accentGradient : colors.cardBg,
                color: active ? (isDark ? '#000000' : '#FFFFFF') : colors.textSecondary,
                transition: 'background 0.2s, color 0.2s',
              }}
            >
              {m.label}
            </Box>
          );
        })}
      </Box>

      {mode === 'holders' && (
        <Box style={cardStyle}>
          <Alert severity="info" sx={{ fontSize: '12px' }}>
            {t('giftsHoldersSoon') ||
              'Коллекция маскотов TOP HOLDERS — скоро. Минт откроется в раунде 1 запуска, только для владельцев доменов из whitelist.'}
          </Alert>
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

      {gifts.length > 0 && mode === 'club' && (
        <Box ref={rouletteRef} style={{ ...cardStyle, padding: '12px 0' }}>
          {/* Указатель рулетки — по центру, карточка под ним после остановки */}
          <Box sx={{ textAlign: 'center', color: colors.accent, fontSize: '16px', lineHeight: 1, mb: 0.5 }}>
            ▼
          </Box>
          <Box
            ref={trackRef}
            sx={{
              display: 'flex',
              gap: `${CARD_GAP}px`,
              overflowX: spinning ? 'hidden' : 'auto',
              scrollSnapType: spinning ? 'none' : 'x proximity',
              px: '16px',
              pb: 1,
              scrollbarWidth: 'none',
              '&::-webkit-scrollbar': { display: 'none' },
            }}
          >
            {Array.from({ length: TRACK_REPEAT }).flatMap((_, rep) =>
              gifts.map((g) => {
                const isSelected = selected?.slug === g.slug;
                return (
                  <Box
                    key={`${rep}-${g.slug}`}
                    onClick={() => handleSelect(g)}
                    sx={{
                      width: CARD_W,
                      flexShrink: 0,
                      scrollSnapAlign: 'center',
                      cursor: 'pointer',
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
                      {g.name}
                    </Typography>
                  </Box>
                );
              })
            )}
          </Box>
          {phase === 'stopped' && (
            <Box sx={{ textAlign: 'center', mt: 1 }}>
              <Button size="small" sx={{ ...buttonSx, fontSize: '12px' }} onClick={() => spin(gifts)}>
                {t('giftsSpinAgain') || 'Крутить ещё'}
              </Button>
            </Box>
          )}
        </Box>
      )}

      {selected && (
        <Box ref={selectedRef} style={cardStyle}>
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', mb: 2 }}>
            <img
              src={selected.largeUrl}
              alt={`${selected.name} #${selected.num}`}
              style={{
                width: 96,
                height: 96,
                borderRadius: 12,
                objectFit: 'cover',
                border: `1px solid ${colors.border}`,
                boxShadow: `0 0 10px ${colors.shadow}`,
              }}
            />
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: colors.text }}>
                {selected.name} #{selected.num}
              </Typography>
              <Button
                size="small"
                href={selected.tmeUrl}
                target="_blank"
                rel="noreferrer noopener"
                sx={{ textTransform: 'none', color: colors.accent, p: 0, mt: 0.5, fontSize: '12px' }}
              >
                {t('giftsOpenTelegram') || 'Открыть в Telegram'} ↗
              </Button>
            </Box>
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

          {domainState?.status === 'mine' && (
            <Alert severity="success" sx={{ mb: 1.5, fontSize: '12px' }}>
              {t('giftsYourDomain') || 'Ваш домен'}: {num}.ton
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
              </Box>
            </Alert>
          )}

          {domainState?.status !== 'mine' && (
            <Box sx={{ mb: 1.5 }}>
              <Typography sx={{ fontSize: '12px', color: colors.textSecondary, mb: 0.5 }}>
                {t('giftsPickDomain') || 'Выберите свой домен для аватара'}
              </Typography>
              <select
                value={targetDomain?.address ?? ''}
                onChange={(e) => {
                  const d = myDomains.find((x) => x.address === e.target.value);
                  setTargetDomain(d ?? null);
                }}
                style={{ ...inputStyle, appearance: 'none' as const, cursor: 'pointer' }}
              >
                <option value="">—</option>
                {myDomains.map((d) => (
                  <option key={d.address} value={d.address}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Box>
          )}

          <Button fullWidth onClick={handleSetAvatar} disabled={!canSave} sx={buttonSx}>
            {saving ? t('giftsSaving') || 'Сохранение…' : t('giftsSetAvatar') || 'Влить в аватар'}
          </Button>
        </Box>
      )}
    </Box>
  );
};

export default GiftsClubTab;