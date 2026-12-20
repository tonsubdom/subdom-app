import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Address, Cell, toNano } from '@ton/core';
import { BulkSale } from '../wrappers/BulkSale';
import { StubItem } from '../wrappers/StubItem';
import '@ton/test-utils';
import { compile } from '@ton/blueprint';

describe('BulkSale', () => {
    let code: Cell;
    let stubCode: Cell;

    beforeAll(async () => {
        code = await compile('BulkSale');
        stubCode = await compile('StubItem');
    });

    let blockchain: Blockchain;
    let seller: SandboxContract<TreasuryContract>;
    let buyer: SandboxContract<TreasuryContract>;
    let stranger: SandboxContract<TreasuryContract>;
    let items: SandboxContract<StubItem>[];
    let sale: SandboxContract<BulkSale>;
    const price = toNano('2');
    const dealId = 777n;
    const N = 3;

    async function fresh(salePrice = price, n = N) {
        seller = await blockchain.treasury('seller');
        buyer = await blockchain.treasury('buyer');
        stranger = await blockchain.treasury('stranger');

        items = [];
        for (let i = 0; i < n; i++) {
            const it = blockchain.openContract(
                StubItem.createFromConfig({ ownerAddress: seller.address, index: BigInt(i) }, stubCode)
            );
            await it.sendDeployTopUp(seller.getSender());
            items.push(it);
        }

        sale = blockchain.openContract(
            BulkSale.createFromConfig(
                {
                    sellerAddress: seller.address,
                    price: salePrice,
                    dealId,
                    itemAddresses: items.map((it) => it.address),
                },
                code
            )
        );
        await sale.sendTopUp(seller.getSender(), toNano('0.3'));
    }

    async function listItem(i: number, via: SandboxContract<TreasuryContract> = seller) {
        return items[i].sendTransfer(via.getSender(), {
            value: toNano('0.1'),
            newOwner: sale.address,
            responseDestination: via.address,
            forwardAmount: toNano('0.05'),
        });
    }

    async function listAll() {
        for (let i = 0; i < items.length; i++) {
            await listItem(i);
        }
    }

    async function balanceOf(addr: Address) {
        return (await blockchain.getContract(addr)).balance;
    }

    const buyValue = () => price + toNano('0.05') * BigInt(N) + toNano('0.2');

    beforeEach(async () => {
        blockchain = await Blockchain.create();
    });

    it('неполный сбор: статус 0, received растёт по доставкам', async () => {
        await fresh();
        await listItem(0);
        let data = await sale.getSaleData();
        expect(data.status).toBe(0);
        expect(data.received).toBe(1);
        await listItem(1);
        data = await sale.getSaleData();
        expect(data.status).toBe(0);
        expect(data.received).toBe(2);
    });

    it('полный сбор активирует листинг', async () => {
        await fresh();
        await listAll();
        const data = await sale.getSaleData();
        expect(data.status).toBe(1);
        expect(data.received).toBe(N);
        for (const it of items) {
            expect(await it.getOwner()).toEqualAddress(sale.address);
        }
    });

    it('buy: все N NFT покупателю, цена продавцу одной сделкой', async () => {
        await fresh();
        await listAll();
        const sellerBefore = await balanceOf(seller.address);

        const res = await sale.sendBuy(buyer.getSender(), buyValue());
        expect(res.transactions).toHaveTransaction({
            from: buyer.address,
            to: sale.address,
            success: true,
        });
        for (const it of items) {
            expect(res.transactions).toHaveTransaction({
                from: sale.address,
                to: it.address,
                success: true,
            });
            expect(await it.getOwner()).toEqualAddress(buyer.address);
        }
        const sellerDelta = (await balanceOf(seller.address)) - sellerBefore;
        expect(sellerDelta).toBeGreaterThanOrEqual(price - toNano('0.01'));
        expect(sellerDelta).toBeLessThanOrEqual(price);
        expect((await sale.getSaleData()).status).toBe(2);
    });

    it('buy до полного сбора отклоняется', async () => {
        await fresh();
        await listItem(0);
        const res = await sale.sendBuy(buyer.getSender(), buyValue());
        expect(res.transactions).toHaveTransaction({
            from: buyer.address,
            to: sale.address,
            success: false,
        });
        expect((await sale.getSaleData()).status).toBe(0);
    });

    it('buy с нехваткой value баунсится', async () => {
        await fresh();
        await listAll();
        const res = await sale.sendBuy(buyer.getSender(), price); // без газа на N переводов
        expect(res.transactions).toHaveTransaction({
            from: buyer.address,
            to: sale.address,
            success: false,
        });
        expect((await sale.getSaleData()).status).toBe(1);
    });

    it('повторный buy после продажи отклоняется', async () => {
        await fresh();
        await listAll();
        await sale.sendBuy(buyer.getSender(), buyValue());
        const res = await sale.sendBuy(stranger.getSender(), buyValue());
        expect(res.transactions).toHaveTransaction({
            from: stranger.address,
            to: sale.address,
            success: false,
        });
        expect((await sale.getSaleData()).status).toBe(2);
    });

    it('cancel при неполном сборе возвращает полученное, поздний NFT возвращается отправителю', async () => {
        await fresh();
        await listItem(0);
        await listItem(1);
        const res = await sale.sendCancel(seller.getSender());
        expect(res.transactions).toHaveTransaction({
            from: seller.address,
            to: sale.address,
            success: true,
        });
        expect(await items[0].getOwner()).toEqualAddress(seller.address);
        expect(await items[1].getOwner()).toEqualAddress(seller.address);
        expect((await sale.getSaleData()).status).toBe(3);

        // третий NFT приходит после отмены — должен вернуться продавцу
        await listItem(2);
        expect(await items[2].getOwner()).toEqualAddress(seller.address);
        expect((await sale.getSaleData()).status).toBe(3);
    });

    it('cancel полного комплекта возвращает все NFT', async () => {
        await fresh();
        await listAll();
        await sale.sendCancel(seller.getSender());
        for (const it of items) {
            expect(await it.getOwner()).toEqualAddress(seller.address);
        }
        expect((await sale.getSaleData()).status).toBe(3);
    });

    it('cancel от чужого адреса отклоняется', async () => {
        await fresh();
        await listAll();
        const res = await sale.sendCancel(stranger.getSender());
        expect(res.transactions).toHaveTransaction({
            from: stranger.address,
            to: sale.address,
            success: false,
        });
        expect((await sale.getSaleData()).status).toBe(1);
    });

    it('незарегистрированный item: NFT возвращается отправителю', async () => {
        await fresh();
        const outsider = blockchain.openContract(
            StubItem.createFromConfig({ ownerAddress: seller.address, index: 99n }, stubCode)
        );
        await outsider.sendDeployTopUp(seller.getSender());
        await outsider.sendTransfer(seller.getSender(), {
            value: toNano('0.1'),
            newOwner: sale.address,
            responseDestination: seller.address,
            forwardAmount: toNano('0.05'),
        });
        expect(await outsider.getOwner()).toEqualAddress(seller.address);
        const data = await sale.getSaleData();
        expect(data.received).toBe(0);
        expect(data.status).toBe(0);
    });

    it('неверный prev_owner: NFT возвращается реальному отправителю', async () => {
        await fresh();
        await items[0].sendTransfer(seller.getSender(), {
            value: toNano('0.1'),
            newOwner: stranger.address,
            responseDestination: seller.address,
            forwardAmount: 0n,
        });
        await listItem(0, stranger);
        expect(await items[0].getOwner()).toEqualAddress(stranger.address);
        const data = await sale.getSaleData();
        expect(data.received).toBe(0);
        expect(data.status).toBe(0);
    });

    it('цена ниже min_price: доставленные NFT возвращаются, листинг не активируется', async () => {
        await fresh(toNano('0.1'));
        await listAll();
        for (const it of items) {
            expect(await it.getOwner()).toEqualAddress(seller.address);
        }
        const data = await sale.getSaleData();
        expect(data.status).toBe(0);
        expect(data.received).toBe(0);
    });

    it('sweep после отмены возвращает остаток продавцу', async () => {
        await fresh();
        await listItem(0);
        await sale.sendCancel(seller.getSender());
        const sellerBefore = await balanceOf(seller.address);
        const res = await sale.sendSweep(seller.getSender());
        expect(res.transactions).toHaveTransaction({
            from: seller.address,
            to: sale.address,
            success: true,
        });
        expect(await balanceOf(seller.address)).toBeGreaterThan(sellerBefore);
    });
});