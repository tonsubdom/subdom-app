// src/pages/MarketPage/SubdomainSalesTab.tsx
//
// Market -> «Субдомены» -> под-табы «Соло» / «Наборы»: публичная витрина
// листингов продажи (наши single-sale/bulk-sale контракты). Покупка атомарна
// ончейн (op::buy custody-контракта). Бэкенд — реестр-витрина, статусы зеркалят
// чейн. Выставление — из ProfileWidget.
//
// Доработки 2026-12-20: поиск/фильтр (п.2), кнопка «Отменить продажу» владельцу
// (п.3), карточка набора — сетка аватаров 4 столбца сверху над названием/ценой
// (п.6), продавец — домен вместо сырого адреса (п.7, resolveAddressToDomain).

import React, { useEffect, useMemo, useState } from 'react';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { toNano } from '@ton/core';
import { apiService } from '@/services/api';
import { TransactionService } from '@/services/transactionService';
import { buildSingleSaleBuy, buildBulkSaleBuy, buildSingleSaleCancel, buildBulkSaleCancel } from '@/services/payloadBuilder';
import { decodeDomainForDisplay } from '@/utils/domainPunycode';
import { resolveAddressToDomain, normalizeAddress } from '@/utils/tonUtils';
import { useBlockchainItems } from '@/services/blockchainItems/blockchain-items-context.tsx';
import { getImageFromMetadata } from '@/services/blockchainItems/blockchain-items-types';

interface SubdomainSalesTabProps {
  colors: Record<string, string>;
  isTestnet: boolean;
  t: (key: string) => string;
  walletAddress?: string;
  mode: 'solo' | 'sets';
  highlightId?: number | null;
}

interface SaleListing {
  id: number;
  saleAddress: string;
  sellerAddress: string;
  priceTon: number;
  status: string;
  itemName?: string;
  name?: string;
  itemAddresses?: string;
  itemNames?: string;
}

const NO_IMAGE =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60"><rect width="60" height="60" fill="%23e5e7eb"/><text x="30" y="34" font-family="Arial" font-size="9" fill="%239ca3af" text-anchor="middle">NFT</text></svg>';

function shortAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function tonviewerLink(address: string, isTestnet: boolean): string {
  return `https://${isTestnet ? 'testnet.' : ''}tonviewer.com/${address}`;
}

function parseJsonArray(raw?: string): string[] {
  if (!raw) return [];
  try { const a = JSON.parse(raw); return Array.isArray(a) ? a : []; } catch { return []; }
}

export const SubdomainSalesTab: React.FC<SubdomainSalesTabProps> = ({
  colors, isTestnet, t, walletAddress, mode, highlightId,
}) => {
  const [tonConnectUI] = useTonConnectUI();
  const { proxySubdomains, nftWrappers } = useBlockchainItems();
  const [listings, setListings] = useState<SaleListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [cancelBusyId, setCancelBusyId] = useState<number | null>(null);
  const [errorById, setErrorById] = useState<Record<number, string>>({});
  const [search, setSearch] = useState('');
  const [sellerDomains, setSellerDomains] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      const result = mode === 'solo'
        ? await apiService.getSubdomainSaleListings({ status: 'active' })
        : await apiService.getBulkSaleListings({ status: 'active' });
      setListings(result.success ? (result.data || []) : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [mode]);

  // Карта address→картинка для аватаров набора (п.6): из blockchain-items.
  const imageByAddress = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of [...(proxySubdomains || []), ...(nftWrappers || [])]) {
      const key = normalizeAddress(item.address);
      const img = getImageFromMetadata(item.metadata as any) || item.metadata?.image;
      if (img) map[key] = img;
    }
    return map;
  }, [proxySubdomains, nftWrappers]);

  // Обратный резолв адрес→домен продавца (п.7), кэш по адресу.
  useEffect(() => {
    const addrs = Array.from(new Set(listings.map((l) => l.sellerAddress).filter(Boolean)));
    let cancelled = false;
    (async () => {
      for (const addr of addrs) {
        if (sellerDomains[addr]) continue;
        const domain = await resolveAddressToDomain(addr, isTestnet);
        if (!cancelled && domain) setSellerDomains((p) => ({ ...p, [addr]: domain }));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listings, isTestnet]);

  useEffect(() => {
    if (!highlightId || loading) return;
    const el = document.getElementById(`sale-listing-${highlightId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlightId, loading, listings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return listings;
    return listings.filter((l) => {
      const title = mode === 'solo' ? (l.itemName || '') : (l.name || '');
      const names = parseJsonArray(l.itemNames).join(' ');
      return title.toLowerCase().includes(q) || names.toLowerCase().includes(q);
    });
  }, [listings, search, mode]);

  const handleBuy = async (listing: SaleListing) => {
    if (!walletAddress) {
      setErrorById((p) => ({ ...p, [listing.id]: t('marketConnectWallet') || 'Подключите кошелёк' }));
      return;
    }
    setBusyId(listing.id);
    setErrorById((p) => ({ ...p, [listing.id]: '' }));
    try {
      const itemCount = mode === 'sets' ? parseJsonArray(listing.itemAddresses).length || 1 : 1;
      const txResponse = mode === 'solo'
        ? buildSingleSaleBuy(listing.saleAddress, toNano(String(listing.priceTon)), isTestnet)
        : buildBulkSaleBuy(listing.saleAddress, toNano(String(listing.priceTon)), itemCount, isTestnet);
      const sendResult = await TransactionService.sendTransaction(tonConnectUI, txResponse, {
        network: isTestnet ? 'testnet' : 'mainnet',
        verifyBlockchain: true,
        action: mode === 'solo' ? 'subdomain_sale_buy' : 'bulk_sale_buy',
      });
      if (!sendResult.success || !sendResult.confirmedInBlock) {
        throw new Error(sendResult.error || t('saleTxNotConfirmed') || 'Транзакция не подтверждена');
      }
      if (mode === 'solo') {
        await apiService.markSubdomainSaleSold(listing.id, walletAddress, sendResult.hash);
      } else {
        await apiService.markBulkSaleSold(listing.id, walletAddress, sendResult.hash);
      }
      await load();
    } catch (error: any) {
      setErrorById((p) => ({ ...p, [listing.id]: error?.message || t('saleError') || 'Ошибка покупки' }));
    } finally {
      setBusyId(null);
    }
  };

  const isOwner = (listing: SaleListing) =>
    !!walletAddress && normalizeAddress(walletAddress) === normalizeAddress(listing.sellerAddress);

  const handleCancel = async (listing: SaleListing) => {
    setCancelBusyId(listing.id);
    setErrorById((p) => ({ ...p, [listing.id]: '' }));
    try {
      const txResponse = mode === 'solo'
        ? buildSingleSaleCancel(listing.saleAddress, isTestnet)
        : buildBulkSaleCancel(listing.saleAddress, isTestnet);
      const sendResult = await TransactionService.sendTransaction(tonConnectUI, txResponse, {
        network: isTestnet ? 'testnet' : 'mainnet',
        verifyBlockchain: false,
        action: mode === 'solo' ? 'subdomain_sale_cancel' : 'bulk_sale_cancel',
      });
      if (!sendResult.success) {
        throw new Error(sendResult.error || t('saleTxNotConfirmed') || 'Транзакция не подтверждена');
      }
      if (mode === 'solo') {
        await apiService.cancelSubdomainSaleListing(listing.id, walletAddress!);
      } else {
        await apiService.cancelBulkSaleListing(listing.id, walletAddress!);
      }
      await load();
    } catch (error: any) {
      setErrorById((p) => ({ ...p, [listing.id]: error?.message || t('saleError') || 'Ошибка отмены' }));
    } finally {
      setCancelBusyId(null);
    }
  };

  const sellerLabel = (addr: string) => sellerDomains[addr] || shortAddress(addr);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '12px 0' }}>
      {/* Поиск/фильтр (п.2) */}
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={mode === 'solo' ? (t('marketSearchPlaceholder') || 'Поиск субдомена...') : (t('marketSetSearchPlaceholder') || 'Поиск набора...')}
        style={{
          width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: '10px',
          border: `1px solid ${colors.border}`, background: colors.secondaryBg, color: colors.text, fontSize: '13px',
        }}
      />

      {loading ? (
        <div style={{ padding: '24px', textAlign: 'center', color: colors.text, opacity: 0.7 }}>{t('loading') || 'Загрузка...'}</div>
      ) : filtered.length === 0 ? (
        <div style={{ padding: '32px 24px', textAlign: 'center', color: colors.text, opacity: 0.7 }}>
          {search
            ? (t('marketNothingFound') || 'Ничего не найдено')
            : mode === 'solo'
              ? (t('marketNoSoloListings') || 'Пока нет субдоменов, выставленных на продажу')
              : (t('marketNoSetListings') || 'Пока нет наборов, выставленных на продажу')}
        </div>
      ) : (
        filtered.map((listing) => {
          const isHighlighted = highlightId === listing.id;
          const title = mode === 'solo' ? decodeDomainForDisplay(listing.itemName || '') : (listing.name || '');
          const setAddresses = mode === 'sets' ? parseJsonArray(listing.itemAddresses) : [];
          const owner = isOwner(listing);
          return (
            <div
              key={listing.id}
              id={`sale-listing-${listing.id}`}
              style={{
                border: `1px solid ${isHighlighted ? colors.primary : colors.border}`,
                borderRadius: '12px', padding: '14px', background: colors.secondaryBg,
                boxShadow: isHighlighted ? `0 0 0 2px ${colors.primary}` : 'none',
              }}
            >
              {/* Карточка набора: сетка аватаров 4 столбца СВЕРХУ, над названием/ценой (п.6) */}
              {mode === 'sets' && setAddresses.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginBottom: '12px' }}>
                  {setAddresses.slice(0, 8).map((addr, i) => (
                    <div key={i} style={{ aspectRatio: '1 / 1', borderRadius: '8px', overflow: 'hidden', border: `1px solid ${colors.border}`, background: colors.background }}>
                      <img src={imageByAddress[normalizeAddress(addr)] || NO_IMAGE} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '15px', fontWeight: 700, color: colors.text, wordBreak: 'break-word' }}>{title}</div>
                  <div style={{ fontSize: '11px', color: colors.text, opacity: 0.6, marginTop: '2px' }}>
                    {t('marketSeller') || 'Продавец'}: <a href={tonviewerLink(listing.sellerAddress, isTestnet)} target="_blank" rel="noreferrer" style={{ color: colors.primary }}>{sellerLabel(listing.sellerAddress)}</a>
                  </div>
                </div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: colors.primary, whiteSpace: 'nowrap' }}>{listing.priceTon} GRAM</div>
              </div>

              {mode === 'sets' && (
                <div style={{ fontSize: '11px', color: colors.text, opacity: 0.6, marginTop: '6px' }}>
                  {setAddresses.length} {t('marketSubdomains') || 'субдоменов'}
                </div>
              )}

              {errorById[listing.id] && (
                <div style={{ fontSize: '12px', color: '#f87171', marginTop: '8px' }}>{errorById[listing.id]}</div>
              )}

              {owner ? (
                <button
                  onClick={() => handleCancel(listing)}
                  disabled={cancelBusyId === listing.id}
                  style={{
                    marginTop: '12px', width: '100%', padding: '10px', borderRadius: '10px',
                    border: `1px solid ${colors.border}`, background: 'transparent', color: colors.text,
                    fontSize: '14px', fontWeight: 700, cursor: cancelBusyId === listing.id ? 'default' : 'pointer',
                  }}
                >
                  {cancelBusyId === listing.id ? (t('processing') || 'Отправка...') : (t('marketCancelSale') || 'Отменить продажу')}
                </button>
              ) : (
                <button
                  onClick={() => handleBuy(listing)}
                  disabled={busyId === listing.id}
                  style={{
                    marginTop: '12px', width: '100%', padding: '10px', borderRadius: '10px', border: 'none',
                    background: busyId === listing.id ? colors.border : colors.primary, color: '#FFFFFF',
                    fontSize: '14px', fontWeight: 700, cursor: busyId === listing.id ? 'default' : 'pointer',
                  }}
                >
                  {busyId === listing.id ? (t('processing') || 'Отправка...') : (t('marketBuy') || 'Купить')}
                </button>
              )}
            </div>
          );
        })
      )}
    </div>
  );
};