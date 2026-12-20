// Порт contracts/bulk-sale/contracts/bulk-sale.fc (этот репо) на TS.
// Массовая продажа комплекта proxy-субдоменов (до 16 NFT, любые зоны).
// Отдельный контракт от одиночной продажи (решение юзера: не смешивать
// логику «на один» и «на несколько»). Custody: контракт держит присланные
// NFT и сам пересылает их покупателю при оплате. Продавец деплоит контракт
// со списком item-адресов и ценой, затем шлёт каждый NFT transfer'ом с
// forward_amount > 0; все N получены → листинг активен. cancel возвращает
// всё полученное (включая неполный сбор). Название комплекта — только в
// бэкенде, on-chain не хранится.

import { Address, beginCell, Builder, Cell, contractAddress, Dictionary, Slice } from '@ton/core';
import { BulkSaleCode } from './codes';
import { MIN_SALE_PRICE_TON } from './singleSale';

export { MIN_SALE_PRICE_TON };

export const BULK_SALE_MAX_ITEMS = 16;

// Газ-константы (зеркало constants.fc + запас).
export const BULK_DEPLOY_TOPUP = '100000000'; // 0.1 TON (возвраты финансируются forward_amount доставок)
export const BULK_LIST_TRANSFER_VALUE = '100000000'; // 0.1 TON каждому transfer
export const BULK_LIST_FORWARD_AMOUNT = 50000000n; // 0.05 TON — ownership_assigned
export const BULK_BUY_GAS_EXTRA = '150000000'; // 0.15 TON сверх цены и N*0.05
export const BULK_CANCEL_VALUE = '100000000'; // 0.1 TON на gas cancel (до 16 возвратов из баланса)
export const BULK_SWEEP_VALUE = '30000000';

const OpCode = {
  buy: 0x2,
  cancel: 0x3,
  sweep: 0x4,
} as const;

export interface BulkSaleConfig {
  seller_address: string;
  price_nanotons: bigint; // цена всего комплекта, >= 0.5 TON
  deal_id: bigint;
  item_addresses: string[]; // состав комплекта (1..16)
}

// Словарь items как в контракте: ключ 256 = hash ячейки адреса,
// значение 268 бит = addr_std (267) + флаг получения (1).
const itemValueCodec = {
  serialize(src: { addr: Address; received: number }, builder: Builder) {
    builder.storeAddress(src.addr).storeUint(src.received, 1);
  },
  parse(slice: Slice): { addr: Address; received: number } {
    return { addr: slice.loadAddress(), received: slice.loadUint(1) };
  },
};

function itemKey(addr: Address): bigint {
  return BigInt('0x' + beginCell().storeAddress(addr).endCell().hash().toString('hex'));
}

function serializeBulkSaleData(c: BulkSaleConfig): Cell {
  if (c.item_addresses.length < 1 || c.item_addresses.length > BULK_SALE_MAX_ITEMS) {
    throw new Error(`bulk sale: item count must be 1..${BULK_SALE_MAX_ITEMS}`);
  }
  const items = Dictionary.empty(Dictionary.Keys.BigUint(256), itemValueCodec);
  for (const raw of c.item_addresses) {
    const addr = Address.parse(raw);
    items.set(itemKey(addr), { addr, received: 0 });
  }
  return beginCell()
    .storeAddress(Address.parse(c.seller_address))
    .storeCoins(c.price_nanotons)
    .storeUint(c.deal_id, 64)
    .storeUint(0, 8) // status: 0 = сбор
    .storeUint(c.item_addresses.length, 8) // total
    .storeUint(0, 8) // received
    .storeDict(items)
    .endCell();
}

let bulkSaleCodeCell: Cell | null = null;
function getBulkSaleCode(): Cell {
  if (!bulkSaleCodeCell) bulkSaleCodeCell = Cell.fromBoc(Buffer.from(BulkSaleCode, 'hex'))[0];
  return bulkSaleCodeCell;
}

export interface PreparedBulkSale {
  address: Address;
  stateInit: { code: Cell; data: Cell };
}

export function prepareBulkSale(config: BulkSaleConfig): PreparedBulkSale {
  const code = getBulkSaleCode();
  const data = serializeBulkSaleData(config);
  const address = contractAddress(0, { code, data });
  return { address, stateInit: { code, data } };
}

export function buildBulkSaleBuyBody(queryId = 0): Cell {
  return beginCell().storeUint(OpCode.buy, 32).storeUint(queryId, 64).endCell();
}

export function buildBulkSaleCancelBody(queryId = 0): Cell {
  return beginCell().storeUint(OpCode.cancel, 32).storeUint(queryId, 64).endCell();
}

export function buildBulkSaleSweepBody(queryId = 0): Cell {
  return beginCell().storeUint(OpCode.sweep, 32).storeUint(queryId, 64).endCell();
}