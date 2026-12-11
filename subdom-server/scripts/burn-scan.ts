// subdom-server/scripts/burn-scan.ts
//
// Read-only скан NFT на адресе сжигания TON (0:000…000) для подпроекта
// «Гифто-домен» (концепт: Obsidian Projects/subdom/Гифто-домен (концепт).md).
// Раунд 2 (10k Club) стартует с сожжённых гифтов: у кого есть 4-значный
// домен, но corresponding гифт сожжён — сможет сминтить гифто-домен с этим
// номером. Скрипт собирает список сожжённых итемов, группирует по коллекциям
// (адрес + code_hash — фильтр платформенных/гифтовых коллекций делается по
// нему, см. ончейн-фильтрацию subdom) и опционально достаёт метадату с IPFS
// (имя коллекции, image/animation_url — ссылки на fragment).
//
// Запуск:
//   npx ts-node scripts/burn-scan.ts                     — отчёт по всем коллекциям (до 20 страниц × 256)
//   npx ts-node scripts/burn-scan.ts --pages=40          — больше страниц
//   npx ts-node scripts/burn-scan.ts --collection=0:…    — только одна коллекция (raw или friendly)
//   npx ts-node scripts/burn-scan.ts --resolve-metadata  — тянуть JSON метадаты с IPFS-шлюзов
//   npx ts-node scripts/burn-scan.ts --out=burn-report.json — сохранить JSON-отчёт
//
// Ничего не пишет в БД, только читает toncenter v3 и (опционально) IPFS.
// Ключ toncenter берётся из env TONCENTER_API_KEY (заголовок X-API-Key),
// в логи не попадает. IPFS-шлюзы с локальной машины могут быть недоступны
// (проверено 2026-12-11: ipfs.io/dweb/w3s отдают service-worker-заглушку) —
// на сервере список шлюзов переопределяется env IPFS_GATEWAYS (через запятую).

import { Address } from '@ton/core';

const BURN_ADDRESS_RAW = `0:${'0'.repeat(64)}`;
const TONCENTER_V3 = 'https://toncenter.com/api/v3';
const PAGE_LIMIT = 256;
const PAGE_PAUSE_MS = 300;
const FETCH_TIMEOUT_MS = 20000;

const DEFAULT_IPFS_GATEWAYS = [
  'https://ipfs.io/ipfs/',
  'https://cloudflare-ipfs.com/ipfs/',
  'https://dweb.link/ipfs/',
  'https://w3s.link/ipfs/',
];

interface BurnItem {
  address: string;
  index: string;
  collectionAddress: string;
  collectionCodeHash: string | null;
  itemCodeHash: string | null;
  contentUri: string | null;
}

interface CollectionReport {
  collectionAddress: string;
  codeHash: string | null;
  nextItemIndex: string | null;
  burnedCount: number;
  sampleIndices: string[];
  sampleContentUris: string[];
  metadata?: {
    gateway: string;
    name?: string;
    image?: string;
    animationUrl?: string;
  } | { error: string };
}

const arg = (name: string): string | null => {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : null;
};
const hasFlag = (name: string): boolean => process.argv.includes(`--${name}`);

const fetchWithTimeout = async (url: string, headers: Record<string, string> = {}): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function scanBurnedItems(pages: number, collectionFilter: string | null): Promise<BurnItem[]> {
  const headers: Record<string, string> = {};
  if (process.env.TONCENTER_API_KEY) headers['X-API-Key'] = process.env.TONCENTER_API_KEY;

  const items: BurnItem[] = [];
  let offset = 0;
  for (let page = 0; page < pages; page++) {
    const url = `${TONCENTER_V3}/nft/items?owner_address=${encodeURIComponent(BURN_ADDRESS_RAW)}&limit=${PAGE_LIMIT}&offset=${offset}`;
    const res = await fetchWithTimeout(url, headers);
    if (!res.ok) throw new Error(`toncenter v3 nft/items: HTTP ${res.status}`);
    const data: any = await res.json();
    const batch: any[] = data.nft_items ?? [];
    for (const it of batch) {
      const collectionAddress = it.collection_address ?? it.collection?.address ?? '';
      if (collectionFilter && collectionAddress.toLowerCase() !== collectionFilter.toLowerCase()) continue;
      items.push({
        address: it.address,
        index: String(it.index ?? ''),
        collectionAddress,
        collectionCodeHash: it.collection?.code_hash ?? null,
        itemCodeHash: it.code_hash ?? null,
        contentUri: it.content?.uri ?? null,
      });
    }
    console.log(`page ${page + 1}: +${batch.length} (offset ${offset})`);
    if (batch.length < PAGE_LIMIT) break;
    offset += batch.length;
    await sleep(PAGE_PAUSE_MS);
  }
  return items;
}

function groupByCollection(items: BurnItem[]): CollectionReport[] {
  const map = new Map<string, CollectionReport>();
  for (const it of items) {
    let rep = map.get(it.collectionAddress);
    if (!rep) {
      rep = {
        collectionAddress: it.collectionAddress,
        codeHash: it.collectionCodeHash,
        nextItemIndex: null,
        burnedCount: 0,
        sampleIndices: [],
        sampleContentUris: [],
      };
      map.set(it.collectionAddress, rep);
    }
    rep.burnedCount++;
    if (rep.sampleIndices.length < 10) rep.sampleIndices.push(it.index);
    if (it.contentUri && rep.sampleContentUris.length < 3 && !rep.sampleContentUris.includes(it.contentUri)) {
      rep.sampleContentUris.push(it.contentUri);
    }
  }
  return [...map.values()].sort((a, b) => b.burnedCount - a.burnedCount);
}

async function resolveMetadata(reports: CollectionReport[], gateways: string[]): Promise<void> {
  for (const rep of reports) {
    const uri = rep.sampleContentUris[0];
    if (!uri) {
      rep.metadata = { error: 'no content uri' };
      continue;
    }
    const cidPath = uri.replace(/^ipfs:\/\//, '');
    let done = false;
    for (const gw of gateways) {
      try {
        const res = await fetchWithTimeout(`${gw}${cidPath}`);
        if (!res.ok) continue;
        const text = await res.text();
        // Мёртвые шлюзы отдают HTML-заглушку вместо JSON — не принимаем.
        if (text.trimStart().startsWith('<')) continue;
        const json: any = JSON.parse(text);
        rep.metadata = {
          gateway: gw,
          name: json.name,
          image: json.image,
          animationUrl: json.animation_url ?? json.lottie,
        };
        done = true;
        break;
      } catch {
        // следующий шлюз
      }
    }
    if (!done) rep.metadata = { error: 'all gateways failed/unreachable' };
  }
}

async function main() {
  const pages = parseInt(arg('pages') ?? '20', 10);
  const out = arg('out');
  const collectionArg = arg('collection');
  let collectionFilter: string | null = null;
  if (collectionArg) {
    collectionFilter = Address.parse(collectionArg).toRawString();
  }
  const gateways = process.env.IPFS_GATEWAYS
    ? process.env.IPFS_GATEWAYS.split(',').map((s) => s.trim()).filter(Boolean)
    : DEFAULT_IPFS_GATEWAYS;

  console.log(`Scanning burn address ${BURN_ADDRESS_RAW} (pages=${pages}, collection=${collectionFilter ?? 'all'})`);
  const items = await scanBurnedItems(pages, collectionFilter);
  const reports = groupByCollection(items);
  if (hasFlag('resolve-metadata')) await resolveMetadata(reports, gateways);

  console.log(`\nBurned items: ${items.length}, collections: ${reports.length}`);
  for (const rep of reports) {
    const meta = rep.metadata && 'name' in rep.metadata ? ` — ${rep.metadata.name}` : '';
    console.log(`  ${rep.collectionAddress} | code_hash=${rep.codeHash ?? '?'} | burned=${rep.burnedCount} | indices: ${rep.sampleIndices.join(',')}${meta}`);
  }

  if (out) {
    const fs = await import('fs');
    fs.writeFileSync(out, JSON.stringify({ scannedAt: new Date().toISOString(), burnAddress: BURN_ADDRESS_RAW, totalItems: items.length, collections: reports, items }, null, 2));
    console.log(`\nReport saved: ${out}`);
  }
}

main().catch((e) => {
  console.error('burn-scan failed:', e?.message ?? e);
  process.exit(1);
});