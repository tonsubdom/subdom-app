// Порт contracts/single-sale/contracts/single-sale.fc (этот репо) на TS.
// Одиночная продажа proxy-субдомена: один контракт = один листинг (паттерн
// escrow). Custody: продавец деплоит контракт и переводит в него NFT
// стандартным TEP-62 transfer с forward_amount > 0; item шлёт сюда
// ownership_assigned(prev_owner) — листинг активируется. buy: контракт сам
// пересылает NFT покупателю и выплачивает цену продавцу (комиссия 0%).
// Решение от 2026-12-20: контракт НАШ, не GetGems (независимость + листинги
// из других кейсов/игр в нашем Market); GetGems — отдельная кнопка.

import { Address, beginCell, Cell, contractAddress } from '@ton/core';
import { SingleSaleCode } from './codes';

// Зеркало min_price в imports/constants.fc — ниже контракт возвращает NFT
// продавцу (листинг не активируется). Экспортируется для отсечения в UI.
export const MIN_SALE_PRICE_TON = 0.5;

// Газ-константы (зеркало constants.fc + запас на комиссии кошелька).
export const SALE_DEPLOY_TOPUP = '100000000'; // 0.1 TON на деплой+хранение
export const SALE_LIST_TRANSFER_VALUE = '100000000'; // 0.1 TON сообщению transfer
export const SALE_LIST_FORWARD_AMOUNT = 50000000n; // 0.05 TON — ownership_assigned
export const SALE_BUY_GAS_EXTRA = '150000000'; // 0.15 TON сверх цены (min_buy_gas 0.1 + запас)
export const SALE_CANCEL_VALUE = '50000000'; // 0.05 TON на gas cancel
export const SALE_SWEEP_VALUE = '30000000'; // 0.03 TON на gas sweep

const OpCode = {
  buy: 0x2,
  cancel: 0x3,
  sweep: 0x4,
} as const;

export interface SingleSaleConfig {
  seller_address: string;
  item_address: string; // ожидаемый NFT-итем
  price_nanotons: bigint; // >= 0.5 TON
  deal_id: bigint; // соль уникальности адреса (один инстанс на листинг)
}

function serializeSingleSaleData(c: SingleSaleConfig): Cell {
  return beginCell()
    .storeAddress(Address.parse(c.seller_address))
    .storeAddress(Address.parse(c.item_address))
    .storeCoins(c.price_nanotons)
    .storeUint(c.deal_id, 64)
    .storeUint(0, 8) // status: 0 = ждёт NFT
    .endCell();
}

let singleSaleCodeCell: Cell | null = null;
function getSingleSaleCode(): Cell {
  if (!singleSaleCodeCell) singleSaleCodeCell = Cell.fromBoc(Buffer.from(SingleSaleCode, 'hex'))[0];
  return singleSaleCodeCell;
}

export interface PreparedSingleSale {
  address: Address;
  stateInit: { code: Cell; data: Cell };
}

export function prepareSingleSale(config: SingleSaleConfig): PreparedSingleSale {
  const code = getSingleSaleCode();
  const data = serializeSingleSaleData(config);
  const address = contractAddress(0, { code, data });
  return { address, stateInit: { code, data } };
}

export function buildSingleSaleBuyBody(queryId = 0): Cell {
  return beginCell().storeUint(OpCode.buy, 32).storeUint(queryId, 64).endCell();
}

export function buildSingleSaleCancelBody(queryId = 0): Cell {
  return beginCell().storeUint(OpCode.cancel, 32).storeUint(queryId, 64).endCell();
}

export function buildSingleSaleSweepBody(queryId = 0): Cell {
  return beginCell().storeUint(OpCode.sweep, 32).storeUint(queryId, 64).endCell();
}