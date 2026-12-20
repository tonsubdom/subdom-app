// Локальный (клиентский) построитель payload'ов — порт builder-api-master
// (Python/FastAPI) на TypeScript. Устраняет сетевую зависимость минта/DNS-
// операций от аптайма отдельного бэкенда (тот же принцип, что уже применён
// к чтению через toncenter — см. заметку "Миграция на ончейн" в Obsidian).
//
// Публичный Swagger/SDK-бэкенд (api.subdom.org) НЕ выводится из эксплуатации
// этим модулем — он остаётся для партнёров и как справочный источник правды
// для TL-B-схем. Этот модуль — независимая, но эквивалентная реализация той
// же логики на клиенте, портированная 1:1 из его исходников (см. комментарии
// в каждом файле подпапки).
//
// ⚠️ Не проверено вживую (нет тестового кошелька в песочнице агента) —
// прежде чем подключать взамен реальных вызовов API, юзеру нужно прогнать
// каждую операцию на testnet и сверить итоговый адрес/payload с тем, что
// сейчас отдаёт бэкенд на тех же входных данных.

import { Address, beginCell, Cell, storeStateInit } from '@ton/core';
import * as Dns from './dns';
import * as ProxyItem from './proxyItem';
import * as SubdomainItem from './subdomainItem';
import { prepareSubdomainCollection, buildTopUpBody as buildSubdomainTopUpBody, buildChangePartnerShareBody, type SubdomainCollectionData, type PartnerShare } from './subdomainCollection';
import {
  prepareEscrow,
  buildDepositBody as buildEscrowDepositBody,
  buildReleaseBody as buildEscrowReleaseBody,
  buildRefundBody as buildEscrowRefundBody,
  buildClaimTimeoutRefundBody as buildEscrowClaimTimeoutRefundBody,
  buildAdminSweepBody as buildEscrowAdminSweepBody,
  MIN_ESCROW_DEPOSIT_TON,
  type EscrowConfig,
} from './escrow';

export { MIN_ESCROW_DEPOSIT_TON };
import {
  prepareSingleSale,
  buildSingleSaleBuyBody,
  buildSingleSaleCancelBody,
  buildSingleSaleSweepBody,
  MIN_SALE_PRICE_TON,
  SALE_DEPLOY_TOPUP,
  SALE_LIST_TRANSFER_VALUE,
  SALE_LIST_FORWARD_AMOUNT,
  SALE_BUY_GAS_EXTRA,
  SALE_CANCEL_VALUE,
  SALE_SWEEP_VALUE,
  type SingleSaleConfig,
} from './singleSale';
import {
  prepareBulkSale,
  buildBulkSaleBuyBody,
  buildBulkSaleCancelBody,
  buildBulkSaleSweepBody,
  BULK_SALE_MAX_ITEMS,
  BULK_DEPLOY_TOPUP,
  BULK_LIST_TRANSFER_VALUE,
  BULK_LIST_FORWARD_AMOUNT,
  BULK_BUY_GAS_EXTRA,
  BULK_CANCEL_VALUE,
  BULK_SWEEP_VALUE,
  type BulkSaleConfig,
} from './bulkSale';

export { MIN_SALE_PRICE_TON, BULK_SALE_MAX_ITEMS };
export type { SingleSaleConfig, BulkSaleConfig };
import { prepareSbtSubdomainCollection, buildTopUpBody as buildSbtTopUpBody, buildChangeContentBody, type SbtSubdomainCollectionData, type SbtOffchainContent } from './sbtSubdomainCollection';

export interface TonConnectMessage {
  address: string;
  amount: string;
  payload: string;
  stateInit?: string;
}

export interface TransactionResponse {
  validUntil: number;
  messages: TonConnectMessage[];
}

function validUntil(): number {
  return Math.floor(Date.now() / 1000) + 360;
}

function cellToBase64(cell: Cell): string {
  return cell.toBoc().toString('base64');
}

function stateInitToBase64(stateInit: { code: Cell; data: Cell }): string {
  return beginCell().store(storeStateInit(stateInit)).endCell().toBoc().toString('base64');
}

function friendly(address: Address, isTestnet: boolean): string {
  return address.toString({ bounceable: true, testOnly: isTestnet });
}

// ============ deploy_bundle (Proxy: коллекция + next_resolver + минт) ============

export interface DeployBundlePayload {
  proxy_collection_address: string;
  user_wallet_address: string;
  dns_item_address: string;
  dns_item_name: string;
  query_id?: number;
  owner_address: string;
  second_owner_address: string;
  content: SubdomainCollectionData['content'];
  royalty_params: SubdomainCollectionData['royalty_params'];
  config: SubdomainCollectionData['config'];
}

export function buildDeployBundle(payload: DeployBundlePayload, isTestnet: boolean): TransactionResponse {
  const queryId = payload.query_id ?? 0;
  const collection = prepareSubdomainCollection({
    owner_address: payload.owner_address,
    second_owner_address: payload.second_owner_address,
    content: payload.content,
    royalty_params: payload.royalty_params,
    config: payload.config,
  });
  const collectionAddress = friendly(collection.address, isTestnet);
  const dnsItemAddress = friendly(Address.parse(payload.dns_item_address), isTestnet);
  const userWalletAddress = friendly(Address.parse(payload.user_wallet_address), isTestnet);

  return {
    validUntil: validUntil(),
    messages: [
      {
        address: collectionAddress,
        amount: '50000000', // 0.05 TON
        payload: cellToBase64(buildSubdomainTopUpBody(queryId)),
        stateInit: stateInitToBase64(collection.stateInit),
      },
      {
        address: dnsItemAddress,
        amount: '20000000', // 0.02 TON — сумма именно бандл-контекста (не 0.025, как у отдельного dns-роута)
        payload: cellToBase64(Dns.buildSetNextResolverBody(collection.address, queryId)),
      },
      {
        address: dnsItemAddress,
        amount: '1000000000', // 1 TON
        payload: cellToBase64(
          ProxyItem.buildMintItemBody(payload.dns_item_name, payload.proxy_collection_address, userWalletAddress, queryId)
        ),
      },
    ],
  };
}

// ============ sbt-subdomain/deploy_collection_and_set_dns ============

export interface DeploySBTCollectionPayload {
  owner_address: string;
  second_owner_address: string;
  partner_address: string;
  content: SbtSubdomainCollectionData['content'];
  config: SbtSubdomainCollectionData['config'];
  query_id?: number;
  dns_item_address: string;
}

export function buildDeploySbtCollectionWithDns(payload: DeploySBTCollectionPayload, isTestnet: boolean): TransactionResponse {
  const queryId = payload.query_id ?? 0;
  const collection = prepareSbtSubdomainCollection({
    owner_address: payload.owner_address,
    second_owner_address: payload.second_owner_address,
    partner_address: payload.partner_address,
    content: payload.content,
    config: payload.config,
  });
  const collectionAddress = friendly(collection.address, isTestnet);
  const dnsItemAddress = friendly(Address.parse(payload.dns_item_address), isTestnet);

  return {
    validUntil: validUntil(),
    messages: [
      {
        address: collectionAddress,
        amount: '50000000', // 0.05 TON
        payload: cellToBase64(buildSbtTopUpBody(queryId)),
        stateInit: stateInitToBase64(collection.stateInit),
      },
      {
        address: dnsItemAddress,
        amount: '25000000', // 0.025 TON
        payload: cellToBase64(Dns.buildSetNextResolverBody(collection.address, queryId)),
      },
    ],
  };
}

// ============ sbt-subdomain/{address}/change_content (деактивация зоны, PendingActionsPanel) ============

export function buildChangeContent(
  collectionAddress: string,
  newContent: SbtOffchainContent,
  isTestnet: boolean,
  queryId = 0
): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(collectionAddress), isTestnet),
        amount: '50000000', // 0.05 TON
        payload: cellToBase64(buildChangeContentBody(newContent, queryId)),
      },
    ],
  };
}

// ============ change_partner_share (продажа бенефициарства, PendingActionsPanel) ============
// НЕ путать с change_owner (buildChangeOwnerBody в subdomainCollection.ts) —
// тот меняет админского owner_addr коллекции (платформенный адрес), а не
// получателя 90% с аукционов. share/denominator в newPartnerShare должны
// быть текущими значениями с ончейна (см. getPartnerShare в tonUtils.ts) —
// меняем только адрес.

export function buildChangePartnerShare(
  collectionAddress: string,
  newPartnerShare: PartnerShare,
  isTestnet: boolean,
  queryId = 0
): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(collectionAddress), isTestnet),
        amount: '50000000', // 0.05 TON
        payload: cellToBase64(buildChangePartnerShareBody(newPartnerShare, queryId)),
      },
    ],
  };
}

// ============ Escrow (Market -> Коллекции, продажа бенефициарства) ============
// Один эскроу-контракт на одну сделку. Покупатель одной транзакцией
// деплоит его и вносит депозит (buildEscrowDeposit) — тот же паттерн, что
// deploy_bundle: stateInit + value в одном сообщении. Площадка одним
// кликом одновременно высвобождает деньги продавцу И меняет получателя
// на зоне (buildBeneficiaryTransferAndRelease, два сообщения в одной
// транзакции) — так деньги не зависают отдельно от факта смены владельца
// дивидендов. claim_timeout_refund — путь покупателя вернуть себе деньги
// самостоятельно, если площадка не отреагирует до deadline, не зависит от
// площадки вообще.

// Raw-формат ("0:hex"), а не friendly (base64url) — этот адрес сохраняется
// в БД и проходит через .toLowerCase() при записи в beneficiary_listings/
// offers/pending_admin_actions (тот же приём, что и у zoneAddress/
// collectionAddress везде в проекте). Friendly-адрес регистро-зависим
// (содержит чек-сумму) — lowercase на нём ломает Address.parse() ниже по
// цепочке ("Invalid checksum", поймано юзером вживую на реальном тесте).
export function computeEscrowAddress(config: EscrowConfig, _isTestnet: boolean): string {
  const { address } = prepareEscrow(config);
  return address.toRawString();
}

export function buildEscrowDeposit(config: EscrowConfig, amountNanotons: string, isTestnet: boolean, queryId = 0): TransactionResponse {
  const escrow = prepareEscrow(config);
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(escrow.address, isTestnet),
        amount: amountNanotons,
        payload: cellToBase64(buildEscrowDepositBody(queryId)),
        stateInit: stateInitToBase64(escrow.stateInit),
      },
    ],
  };
}

// Главное "одним кликом" действие площадки: релиз эскроу продавцу +
// change_partner_share на коллекции зоны — в одной транзакции, чтобы не
// было окна, где деньги уже переданы, а бенефициар ещё не сменился (или
// наоборот). share/denominator в newPartnerShare должны быть текущими
// значениями с ончейна (см. getPartnerShare в tonUtils.ts).
export function buildBeneficiaryTransferAndRelease(
  escrowAddress: string,
  collectionAddress: string,
  newPartnerShare: PartnerShare,
  isTestnet: boolean,
  queryId = 0
): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(escrowAddress), isTestnet),
        amount: '20000000', // 0.02 TON на газ — сама выплата идёт из баланса эскроу (raw_reserve + mode 128)
        payload: cellToBase64(buildEscrowReleaseBody(queryId)),
      },
      {
        address: friendly(Address.parse(collectionAddress), isTestnet),
        amount: '50000000', // 0.05 TON
        payload: cellToBase64(buildChangePartnerShareBody(newPartnerShare, queryId)),
      },
    ],
  };
}

export function buildEscrowRefund(escrowAddress: string, isTestnet: boolean, queryId = 0): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(escrowAddress), isTestnet),
        amount: '20000000',
        payload: cellToBase64(buildEscrowRefundBody(queryId)),
      },
    ],
  };
}

export function buildEscrowClaimTimeoutRefund(escrowAddress: string, isTestnet: boolean, queryId = 0): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(escrowAddress), isTestnet),
        amount: '20000000',
        payload: cellToBase64(buildEscrowClaimTimeoutRefundBody(queryId)),
      },
    ],
  };
}

// Только владелец площадки, только на уже settled (status != 0) эскроу —
// см. комментарий у op::admin_sweep в escrow.fc. Забирает застрявший
// остаток, не может тронуть активную (status==0) сделку.
export function buildEscrowAdminSweep(escrowAddress: string, isTestnet: boolean, queryId = 0): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(escrowAddress), isTestnet),
        amount: '20000000',
        payload: cellToBase64(buildEscrowAdminSweepBody(queryId)),
      },
    ],
  };
}

// ============ claim_subdomain ============

export function buildClaimSubdomain(subdomainItemAddress: string, queryId = 0, isTestnet = false): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(subdomainItemAddress), isTestnet),
        amount: '50000000', // 0.05 TON
        payload: cellToBase64(SubdomainItem.buildClaimBody(queryId)),
      },
    ],
  };
}

// ============ transfer item (кнопка "Передать", ProfileWidget) ============
// Прямой TEP-62 transfer NFT-итема (proxy-субдомен/wrapper) на другой
// адрес — не нужен для SBT (см. ProfileWidget.tsx, кнопка скрыта там же,
// где скрыт Sell) и не нужен для зон/коллекций (там это change_partner_share
// через pending_admin_actions, другой механизм).

export function buildTransferItem(
  itemAddress: string,
  newOwnerAddress: string,
  responseAddress: string,
  isTestnet: boolean,
  queryId = 0
): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(itemAddress), isTestnet),
        amount: '50000000', // 0.05 TON
        payload: cellToBase64(SubdomainItem.buildTransferBody(newOwnerAddress, responseAddress, queryId)),
      },
    ],
  };
}

// ============ массовый transfer (режим выбора карточек, ProfileWidget) ============
// Несколько transfer-сообщений в ОДНОЙ транзакции — предел (4 для v4-
// кошельков, 255 для W5) определяется на стороне кошелька, не здесь;
// вызывающий код (ProfileWidget) сам бьёт полный список на чанки нужного
// размера и шлёт каждый чанк отдельным sendTransaction.

export function buildTransferItems(
  itemAddresses: string[],
  newOwnerAddress: string,
  responseAddress: string,
  isTestnet: boolean,
  queryId = 0
): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: itemAddresses.map((itemAddress) => ({
      address: friendly(Address.parse(itemAddress), isTestnet),
      amount: '50000000',
      payload: cellToBase64(SubdomainItem.buildTransferBody(newOwnerAddress, responseAddress, queryId)),
    })),
  };
}

// ============ Продажа субдоменов (single-sale / bulk-sale, наши контракты) ============
// Решение от 2026-12-20: ОБА контракта наши (contracts/single-sale,
// contracts/bulk-sale), не GetGems — независимость + листинги из других
// кейсов/игр в нашем Market. GetGems остаётся отдельной кнопкой.
// Custody: NFT физически уходит в sale-контракт; buy сам пересылает NFT
// покупателю и платит продавцу (комиссия 0%). Raw-формат адресов для БД —
// тот же приём, что у computeEscrowAddress (lowercase ломает friendly).

export function computeSingleSaleAddress(config: SingleSaleConfig): string {
  return prepareSingleSale(config).address.toRawString();
}

// Деплой + листинг ОДНОЙ транзакцией (2 сообщения — влезает в v4):
// 1) stateInit + top-up sale-контракта; 2) TEP-62 transfer NFT в него с
// forward_amount > 0 → item шлёт ownership_assigned → листинг активен.
export function buildSingleSaleDeployAndList(
  config: SingleSaleConfig,
  isTestnet: boolean,
  queryId = 0
): TransactionResponse {
  const sale = prepareSingleSale(config);
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(sale.address, isTestnet),
        amount: SALE_DEPLOY_TOPUP,
        // Валидный BOC пустого тела (не ''): пустую строку payload со stateInit
        // TonConnect отвергает («canceled» без открытия кошелька, живой баг
        // 2026-12-20). Контракт трактует пустое тело как top-up no-op.
        payload: cellToBase64(beginCell().endCell()),
        stateInit: stateInitToBase64(sale.stateInit),
      },
      {
        address: friendly(Address.parse(config.item_address), isTestnet),
        amount: SALE_LIST_TRANSFER_VALUE,
        payload: cellToBase64(
          SubdomainItem.buildTransferBodyWithForward(
            sale.address.toString(),
            config.seller_address,
            SALE_LIST_FORWARD_AMOUNT,
            queryId
          )
        ),
      },
    ],
  };
}

export function buildSingleSaleBuy(
  saleAddress: string,
  priceNanotons: bigint,
  isTestnet: boolean,
  queryId = 0
): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(saleAddress), isTestnet),
        amount: (priceNanotons + BigInt(SALE_BUY_GAS_EXTRA)).toString(),
        payload: cellToBase64(buildSingleSaleBuyBody(queryId)),
      },
    ],
  };
}

export function buildSingleSaleCancel(saleAddress: string, isTestnet: boolean, queryId = 0): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(saleAddress), isTestnet),
        amount: SALE_CANCEL_VALUE,
        payload: cellToBase64(buildSingleSaleCancelBody(queryId)),
      },
    ],
  };
}

export function buildSingleSaleSweep(saleAddress: string, isTestnet: boolean, queryId = 0): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(saleAddress), isTestnet),
        amount: SALE_SWEEP_VALUE,
        payload: cellToBase64(buildSingleSaleSweepBody(queryId)),
      },
    ],
  };
}

export function computeBulkSaleAddress(config: BulkSaleConfig): string {
  return prepareBulkSale(config).address.toRawString();
}

// Деплой комплекта (stateInit + top-up). Список item-адресов и цена уже в
// data; название комплекта — только в бэкенде. Доставку NFT слать отдельно
// (buildBulkSaleListItems), чанками под лимит кошелька.
export function buildBulkSaleDeploy(config: BulkSaleConfig, isTestnet: boolean): TransactionResponse {
  const sale = prepareBulkSale(config);
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(sale.address, isTestnet),
        amount: BULK_DEPLOY_TOPUP,
        payload: cellToBase64(beginCell().endCell()), // BOC пустого тела, не '' (см. single-sale)
        stateInit: stateInitToBase64(sale.stateInit),
      },
    ],
  };
}

// N transfer-сообщений (по одному на item) — вызывающий код сам бьёт на
// чанки под лимит кошелька (как buildTransferItems). Каждый transfer с
// forward_amount > 0 → ownership_assigned → отметка получения в комплекте.
export function buildBulkSaleListItems(
  config: BulkSaleConfig,
  isTestnet: boolean,
  queryId = 0
): TransactionResponse {
  const sale = prepareBulkSale(config);
  return {
    validUntil: validUntil(),
    messages: config.item_addresses.map((itemAddress) => ({
      address: friendly(Address.parse(itemAddress), isTestnet),
      amount: BULK_LIST_TRANSFER_VALUE,
      payload: cellToBase64(
        SubdomainItem.buildTransferBodyWithForward(
          sale.address.toString(),
          config.seller_address,
          BULK_LIST_FORWARD_AMOUNT,
          queryId
        )
      ),
    })),
  };
}

export function buildBulkSaleBuy(
  saleAddress: string,
  priceNanotons: bigint,
  itemCount: number,
  isTestnet: boolean,
  queryId = 0
): TransactionResponse {
  const gas = BigInt(BULK_BUY_GAS_EXTRA) + BULK_LIST_FORWARD_AMOUNT * BigInt(itemCount);
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(saleAddress), isTestnet),
        amount: (priceNanotons + gas).toString(),
        payload: cellToBase64(buildBulkSaleBuyBody(queryId)),
      },
    ],
  };
}

export function buildBulkSaleCancel(saleAddress: string, isTestnet: boolean, queryId = 0): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(saleAddress), isTestnet),
        amount: BULK_CANCEL_VALUE,
        payload: cellToBase64(buildBulkSaleCancelBody(queryId)),
      },
    ],
  };
}

export function buildBulkSaleSweep(saleAddress: string, isTestnet: boolean, queryId = 0): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [
      {
        address: friendly(Address.parse(saleAddress), isTestnet),
        amount: BULK_SWEEP_VALUE,
        payload: cellToBase64(buildBulkSaleSweepBody(queryId)),
      },
    ],
  };
}

// ============ DNS-записи (dns.py — set_*/delete_* record, вызывается из ManageDomainPage) ============

const DNS_RECORD_AMOUNT = '25000000'; // 0.025 TON, единая для всех 8 операций

function dnsResponse(dnsItemAddress: string, payload: Cell): TransactionResponse {
  return {
    validUntil: validUntil(),
    messages: [{ address: dnsItemAddress, amount: DNS_RECORD_AMOUNT, payload: cellToBase64(payload) }],
  };
}

export function buildSetNextResolverRecord(dnsItemAddress: string, resolverAddress: string, queryId = 0): TransactionResponse {
  return dnsResponse(dnsItemAddress, Dns.buildSetNextResolverBody(resolverAddress, queryId));
}

export function buildSetStorageRecord(dnsItemAddress: string, bagIdHex: string, queryId = 0): TransactionResponse {
  return dnsResponse(dnsItemAddress, Dns.buildSetStorageRecordBody(bagIdHex, queryId));
}

export function buildSetWalletRecord(dnsItemAddress: string, userWalletAddress: string, queryId = 0): TransactionResponse {
  return dnsResponse(dnsItemAddress, Dns.buildSetWalletRecordBody(userWalletAddress, queryId));
}

export function buildSetSiteRecord(dnsItemAddress: string, adnlAddressHex: string, queryId = 0): TransactionResponse {
  return dnsResponse(dnsItemAddress, Dns.buildSetSiteRecordBody(adnlAddressHex, queryId));
}

export function buildDeleteNextResolverRecord(dnsItemAddress: string, queryId = 0): TransactionResponse {
  return dnsResponse(dnsItemAddress, Dns.buildDeleteRecordBody('next_resolver', queryId));
}

export function buildDeleteStorageRecord(dnsItemAddress: string, queryId = 0): TransactionResponse {
  return dnsResponse(dnsItemAddress, Dns.buildDeleteRecordBody('storage', queryId));
}

export function buildDeleteWalletRecord(dnsItemAddress: string, queryId = 0): TransactionResponse {
  return dnsResponse(dnsItemAddress, Dns.buildDeleteRecordBody('wallet', queryId));
}

export function buildDeleteSiteRecord(dnsItemAddress: string, queryId = 0): TransactionResponse {
  return dnsResponse(dnsItemAddress, Dns.buildDeleteRecordBody('site', queryId));
}
