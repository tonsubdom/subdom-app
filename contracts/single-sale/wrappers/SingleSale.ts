import {
    Address,
    beginCell,
    Cell,
    Contract,
    contractAddress,
    ContractProvider,
    Sender,
    SendMode,
} from '@ton/core';

export const SingleSaleOpCodes = {
    ownershipAssigned: 0x05138d91,
    transfer: 0x5fcc3d14,
    excesses: 0xd53276db,
    buy: 0x2,
    cancel: 0x3,
    sweep: 0x4,
    payout: 0x5,
} as const;

export type SingleSaleConfig = {
    sellerAddress: Address; // продавец — только он cancel/sweep
    itemAddress: Address; // ожидаемый NFT-итем
    price: bigint; // nanotons, >= 0.5 TON (min_price в контракте)
    dealId: bigint; // соль уникальности адреса — один инстанс на листинг
};

export function singleSaleConfigToCell(config: SingleSaleConfig): Cell {
    return beginCell()
        .storeAddress(config.sellerAddress)
        .storeAddress(config.itemAddress)
        .storeCoins(config.price)
        .storeUint(config.dealId, 64)
        .storeUint(0, 8) // status: 0 = ждёт NFT
        .endCell();
}

export class SingleSale implements Contract {
    constructor(
        readonly address: Address,
        readonly init?: { code: Cell; data: Cell }
    ) {}

    static createFromAddress(address: Address) {
        return new SingleSale(address);
    }

    static createFromConfig(config: SingleSaleConfig, code: Cell, workchain = 0) {
        const data = singleSaleConfigToCell(config);
        const init = { code, data };
        return new SingleSale(contractAddress(workchain, init), init);
    }

    // Деплой + пополнение: голое сообщение (пустое тело) со stateInit.
    // Листинг активируется отдельно — переводом NFT в контракт.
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
            body: beginCell().storeUint(SingleSaleOpCodes.buy, 32).storeUint(queryId, 64).endCell(),
        });
    }

    async sendCancel(provider: ContractProvider, via: Sender, value = 30000000n, queryId = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().storeUint(SingleSaleOpCodes.cancel, 32).storeUint(queryId, 64).endCell(),
        });
    }

    async sendSweep(provider: ContractProvider, via: Sender, value = 30000000n, queryId = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().storeUint(SingleSaleOpCodes.sweep, 32).storeUint(queryId, 64).endCell(),
        });
    }

    async getSaleData(provider: ContractProvider): Promise<{
        sellerAddress: Address;
        itemAddress: Address;
        price: bigint;
        dealId: bigint;
        status: number;
    }> {
        const result = await provider.get('get_sale_data', []);
        return {
            sellerAddress: result.stack.readAddress(),
            itemAddress: result.stack.readAddress(),
            price: result.stack.readBigNumber(),
            dealId: result.stack.readBigNumber(),
            status: result.stack.readNumber(),
        };
    }
}