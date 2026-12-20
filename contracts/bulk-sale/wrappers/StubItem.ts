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

// Тестовый стаб TEP-62 итема (contracts/stub-item.fc) — только для sandbox.
export class StubItem implements Contract {
    constructor(
        readonly address: Address,
        readonly init?: { code: Cell; data: Cell }
    ) {}

    static createFromAddress(address: Address) {
        return new StubItem(address);
    }

    static createFromConfig(config: { ownerAddress: Address; index?: bigint }, code: Cell, workchain = 0) {
        const data = beginCell()
            .storeAddress(config.ownerAddress)
            .storeUint(config.index ?? 0n, 64)
            .endCell();
        const init = { code, data };
        return new StubItem(contractAddress(workchain, init), init);
    }

    async sendDeployTopUp(provider: ContractProvider, via: Sender, value = 100000000n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().endCell(),
        });
    }

    // Стандартный TEP-62 transfer с пустым inline forward_payload.
    async sendTransfer(
        provider: ContractProvider,
        via: Sender,
        opts: {
            value: bigint;
            newOwner: Address;
            responseDestination: Address;
            forwardAmount: bigint;
            queryId?: bigint;
        }
    ) {
        const body = beginCell()
            .storeUint(0x5fcc3d14, 32)
            .storeUint(opts.queryId ?? 0n, 64)
            .storeAddress(opts.newOwner)
            .storeAddress(opts.responseDestination)
            .storeBit(false) // custom_payload: null
            .storeCoins(opts.forwardAmount)
            .storeBit(false) // forward_payload: пустой inline
            .endCell();
        await provider.internal(via, {
            value: opts.value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body,
        });
    }

    async getOwner(provider: ContractProvider): Promise<Address> {
        const result = await provider.get('get_owner', []);
        return result.stack.readAddress();
    }
}