// src/pages/MarketPage/SubdomainSalesTab.tsx
//
// Market -> «Субдомены» -> под-табы «Соло» / «Наборы»: публичная витрина
// листингов продажи субдоменов (наши контракты single-sale/bulk-sale,
// решение 2026-12-20). Покупка атомарна ончейн (op::buy custody-контракта):
// контракт сам пересылает NFT покупателю и выплачивает цену продавцу
// (комиссия 0%). Бэкенд — реестр-витрина (subdomain_sale_listings /
// bulk_sale_listings), статусы зеркалят чейн после верифицированных
// транзакций. Выставление — только из ProfileWidget (Market = витрина).

import React, { useEffect, useState } from 'react';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { toNano } from '@ton/core';
import { apiService } from '@/services/api';
import { TransactionService } from '@/services/transactionService';
import { buildSingleSaleBuy, buildBulkSaleBuy } from '@/services/payloadBuilder';
import { decodeDomainForDisplay } from '@/utils/domainPunycode';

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

function shortAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function tonviewerLink(address: string, isTestnet: boolean): string {
  return `https://${isTestnet ? 'testnet.' : ''}tonviewer.com/${address}`;
}

export const SubdomainSalesTab: React.FC<SubdomainSalesTabProps> = ({
  colors, isTestnet, t, walletAddress, mode, highlightId,
}) => {
  const [tonConnectUI] = useTonConnectUI();
  const [listings, setListings] = useState<SaleListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [errorById, setErrorById] = useState<Record<number, string>>({});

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

  // Подсветка/скролл к листингу из диплинка (кнопка в bot-уведомлении).
  useEffect(() => {
    if (!highlightId || loading) return;
    const el = document.getElementById(`sale-listing-${highlightId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlightId, loading, listings]);

  const handleBuy = async (listing: SaleListing) => {
    if (!walletAddress) {
      setErrorById((p) => ({ ...p, [listing.id]: t('marketConnectWallet') || 'Подключите кошелёк' }));
      return;
    }
    setBusyId(listing.id);
    setErrorById((p) => ({ ...p, [listing.id]: '' }));
    try {
      const itemCount = mode === 'sets' && listing.itemAddresses
        ? (JSON.parse(listing.itemAddresses) as string[]).length
        : 1;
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

  if (loading) {
    return <div style={{ padding: '24px', textAlign: 'center', color: colors.text, opacity: 0.7 }}>{t('loading') || 'Загрузка...'}</div>;
  }

  if (listings.length === 0) {
    return (
      <div style={{ padding: '32px 24px', textAlign: 'center', color: colors.text, opacity: 0.7 }}>
        {mode === 'solo'
          ? (t('marketNoSoloListings') || 'Пока нет субдоменов, выставленных на продажу')
          : (t('marketNoSetListings') || 'Пока нет наборов, выставленных на продажу')}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '12px 0' }}>
      {listings.map((listing) => {
        const isHighlighted = highlightId === listing.id;
        const title = mode === 'solo'
          ? decodeDomainForDisplay(listing.itemName || '')
          : (listing.name || '');
        const setItems: string[] = mode === 'sets' && listing.itemNames
          ? (() => { try { return JSON.parse(listing.itemNames) as string[]; } catch { return []; } })()
          : [];
        const setAddresses: string[] = mode === 'sets' && listing.itemAddresses
          ? (() => { try { return JSON.parse(listing.itemAddresses) as string[]; } catch { return []; } })()
          : [];
        return (
          <div
            key={listing.id}
            id={`sale-listing-${listing.id}`}
            style={{
              border: `1px solid ${isHighlighted ? colors.primary : colors.border}`,
              borderRadius: '12px',
              padding: '14px',
              background: colors.secondaryBg,
              boxShadow: isHighlighted ? `0 0 0 2px ${colors.primary}` : 'none',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '15px', fontWeight: 700, color: colors.text, wordBreak: 'break-word' }}>
                  {title}
                </div>
                <div style={{ fontSize: '11px', color: colors.text, opacity: 0.6, marginTop: '2px' }}>
                  {t('marketSeller') || 'Продавец'}: <a href={tonviewerLink(listing.sellerAddress, isTestnet)} target="_blank" rel="noreferrer" style={{ color: colors.primary }}>{shortAddress(listing.sellerAddress)}</a>
                </div>
              </div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: colors.primary, whiteSpace: 'nowrap' }}>
                {listing.priceTon} GRAM
              </div>
            </div>

            {mode === 'sets' && setItems.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '6px', marginTop: '10px' }}>
                {setItems.map((n, i) => (
                  <div key={i} style={{ fontSize: '11px', color: colors.text, opacity: 0.85, padding: '4px 6px', border: `1px solid ${colors.border}`, borderRadius: '6px', wordBreak: 'break-word' }}>
                    {decodeDomainForDisplay(n)}
                  </div>
                ))}
              </div>
            )}
            {mode === 'sets' && (
              <div style={{ fontSize: '11px', color: colors.text, opacity: 0.6, marginTop: '6px' }}>
                {setAddresses.length} {t('marketSubdomains') || 'субдоменов'}
              </div>
            )}

            {errorById[listing.id] && (
              <div style={{ fontSize: '12px', color: '#f87171', marginTop: '8px' }}>{errorById[listing.id]}</div>
            )}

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
          </div>
        );
      })}
    </div>
  );
};