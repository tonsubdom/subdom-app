import {
    Address,
    beginCell,
    Builder,
    Cell,
    Contract,
    contractAddress,
    ContractProvider,
    Dictionary,
    Sender,
    SendMode,
    Slice,
} from '@ton/core';

export const BulkSaleOpCodes = {
    ownershipAssigned: 0x05138d91,
    transfer: 0x5fcc3d14,
    excesses: 0xd53276db,
    buy: 0x2,
    cancel: 0x3,
    sweep: 0x4,
    payout: 0x5,
} as const;

export const BULK_SALE_MAX_ITEMS = 16;

export type BulkSaleConfig = {
    sellerAddress: Address;
    price: bigint; // цена всего комплекта, >= 0.5 TON
    dealId: bigint; // соль уникальности адреса
    itemAddresses: Address[]; // состав комплекта (1..16, любые зоны)
};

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

export function itemKey(addr: Address): bigint {
    return BigInt('0x' + beginCell().storeAddress(addr).endCell().hash().toString('hex'));
}

export function bulkSaleConfigToCell(config: BulkSaleConfig): Cell {
    if (config.itemAddresses.length < 1 || config.itemAddresses.length > BULK_SALE_MAX_ITEMS) {
        throw new Error(`bulk sale: item count must be 1..${BULK_SALE_MAX_ITEMS}`);
    }
    const items = Dictionary.empty(Dictionary.Keys.BigUint(256), itemValueCodec);
    for (const addr of config.itemAddresses) {
        items.set(itemKey(addr), { addr, received: 0 });
    }
    return beginCell()
        .storeAddress(config.sellerAddress)
        .storeCoins(config.price)
        .storeUint(config.dealId, 64)
        .storeUint(0, 8) // status: 0 = сбор
        .storeUint(config.itemAddresses.length, 8) // total
        .storeUint(0, 8) // received
        .storeDict(items)
        .endCell();
}

export class BulkSale implements Contract {
    constructor(
        readonly address: Address,
        readonly init?: { code: Cell; data: Cell }
    ) {}

    static createFromAddress(address: Address) {
        return new BulkSale(address);
    }

    static createFromConfig(config: BulkSaleConfig, code: Cell, workchain = 0) {
        const data = bulkSaleConfigToCell(config);
        const init = { code, data };
        return new BulkSale(contractAddress(workchain, init), init);
    }

    async sendTopUp(provider: ContractProvider, via: Sender, value: bigint, queryId = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().endCell(),
        });
    }

    async sendBuy(provider: ContractProvider, via: Sender, value: bigint, queryId = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().storeUint(BulkSaleOpCodes.buy, 32).storeUint(queryId, 64).endCell(),
        });
    }

    async sendCancel(provider: ContractProvider, via: Sender, value = 100000000n, queryId = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().storeUint(BulkSaleOpCodes.cancel, 32).storeUint(queryId, 64).endCell(),
        });
    }

    async sendSweep(provider: ContractProvider, via: Sender, value = 30000000n, queryId = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().storeUint(BulkSaleOpCodes.sweep, 32).storeUint(queryId, 64).endCell(),
        });
    }

    async getSaleData(provider: ContractProvider): Promise<{
        sellerAddress: Address;
        price: bigint;
        dealId: bigint;
        status: number;
        total: number;
        received: number;
        items: Cell;
    }> {
        const result = await provider.get('get_sale_data', []);
        return {
            sellerAddress: result.stack.readAddress(),
            price: result.stack.readBigNumber(),
            dealId: result.stack.readBigNumber(),
            status: result.stack.readNumber(),
            total: result.stack.readNumber(),
            received: result.stack.readNumber(),
            items: result.stack.readCell(),
        };
    }
}