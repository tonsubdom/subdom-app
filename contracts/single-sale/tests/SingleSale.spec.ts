import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Cell, toNano } from '@ton/core';
import { SingleSale } from '../wrappers/SingleSale';
import { StubItem } from '../wrappers/StubItem';
import '@ton/test-utils';
import { compile } from '@ton/blueprint';

describe('SingleSale', () => {
    let code: Cell;
    let stubCode: Cell;

    beforeAll(async () => {
        code = await compile('SingleSale');
        stubCode = await compile('StubItem');
    });

    let blockchain: Blockchain;
    let seller: SandboxContract<TreasuryContract>;
    let buyer: SandboxContract<TreasuryContract>;
    let stranger: SandboxContract<TreasuryContract>;
    let item: SandboxContract<StubItem>;
    let sale: SandboxContract<SingleSale>;
    const price = toNano('1');
    const dealId = 42n;

    async function fresh(salePrice = price) {
        seller = await blockchain.treasury('seller');
        buyer = await blockchain.treasury('buyer');
        stranger = await blockchain.treasury('stranger');

        item = blockchain.openContract(
            StubItem.createFromConfig({ ownerAddress: seller.address }, stubCode)
        );
        await item.sendDeployTopUp(seller.getSender());

        sale = blockchain.openContract(
            SingleSale.createFromConfig(
                {
                    sellerAddress: seller.address,
                    itemAddress: item.address,
                    price: salePrice,
                    dealId,
                },
                code
            )
        );
        await sale.sendTopUp(seller.getSender(), toNano('0.1'));
    }

    // Листинг: стандартный TEP-62 transfer NFT в sale-контракт с
    // forward_amount > 0 → item шлёт ownership_assigned(prev_owner=seller).
    async function listNft() {
        return item.sendTransfer(seller.getSender(), {
            value: toNano('0.1'),
            newOwner: sale.address,
            responseDestination: seller.address,
            forwardAmount: toNano('0.05'),
        });
    }

    async function balanceOf(address: { address: import('@ton/core').Address }) {
        return (await blockchain.getContract(address.address)).balance;
    }

    beforeEach(async () => {
        blockchain = await Blockchain.create();
    });

    it('деплой + листинг: ownership_assigned активирует продажу', async () => {
        await fresh();
        const res = await listNft();
        expect(res.transactions).toHaveTransaction({
            from: item.address,
            to: sale.address,
            success: true,
        });
        const data = await sale.getSaleData();
        expect(data.status).toBe(1);
        expect(data.price).toBe(price);
        expect(await item.getOwner()).toEqualAddress(sale.address);
    });

    it('buy: NFT покупателю, цена продавцу, излишек покупателю', async () => {
        await fresh();
        await listNft();
        const sellerBefore = await balanceOf(seller);

        const res = await sale.sendBuy(buyer.getSender(), price + toNano('0.2'));
        expect(res.transactions).toHaveTransaction({
            from: buyer.address,
            to: sale.address,
            success: true,
        });
        // sale → item (TEP-62 transfer покупателю)
        expect(res.transactions).toHaveTransaction({
            from: sale.address,
            to: item.address,
            success: true,
        });
        // выплата продавцу ≈ цена (комиссия 0%)
        const sellerDelta = (await balanceOf(seller)) - sellerBefore;
        expect(sellerDelta).toBeGreaterThanOrEqual(price - toNano('0.01'));
        expect(sellerDelta).toBeLessThanOrEqual(price);
        expect(await item.getOwner()).toEqualAddress(buyer.address);
        expect((await sale.getSaleData()).status).toBe(2);
    });

    it('buy с нехваткой value баунсится, листинг остаётся активным', async () => {
        await fresh();
        await listNft();
        const res = await sale.sendBuy(buyer.getSender(), price - toNano('0.05'));
        expect(res.transactions).toHaveTransaction({
            from: buyer.address,
            to: sale.address,
            success: false,
        });
        expect((await sale.getSaleData()).status).toBe(1);
        expect(await item.getOwner()).toEqualAddress(sale.address);
    });

    it('повторный buy после продажи отклоняется', async () => {
        await fresh();
        await listNft();
        await sale.sendBuy(buyer.getSender(), price + toNano('0.2'));
        const res = await sale.sendBuy(stranger.getSender(), price + toNano('0.2'));
        expect(res.transactions).toHaveTransaction({
            from: stranger.address,
            to: sale.address,
            success: false,
        });
        expect((await sale.getSaleData()).status).toBe(2);
        expect(await item.getOwner()).toEqualAddress(buyer.address);
    });

    it('cancel возвращает NFT продавцу', async () => {
        await fresh();
        await listNft();
        const res = await sale.sendCancel(seller.getSender());
        expect(res.transactions).toHaveTransaction({
            from: seller.address,
            to: sale.address,
            success: true,
        });
        expect(await item.getOwner()).toEqualAddress(seller.address);
        expect((await sale.getSaleData()).status).toBe(3);
    });

    it('cancel от чужого адреса отклоняется', async () => {
        await fresh();
        await listNft();
        const res = await sale.sendCancel(stranger.getSender());
        expect(res.transactions).toHaveTransaction({
            from: stranger.address,
            to: sale.address,
            success: false,
        });
        expect((await sale.getSaleData()).status).toBe(1);
    });

    it('cancel до доставки NFT: поздний NFT возвращается отправителю', async () => {
        await fresh();
        await sale.sendCancel(seller.getSender()); // status 0 → 3, NFT ещё не слали
        expect((await sale.getSaleData()).status).toBe(3);

        await listNft(); // NFT приходит на отменённый листинг
        expect(await item.getOwner()).toEqualAddress(seller.address);
        expect((await sale.getSaleData()).status).toBe(3);
    });

    it('неверный prev_owner: NFT возвращается реальному отправителю', async () => {
        await fresh();
        // seller → stranger (без уведомления), затем stranger → sale
        await item.sendTransfer(seller.getSender(), {
            value: toNano('0.1'),
            newOwner: stranger.address,
            responseDestination: seller.address,
            forwardAmount: 0n,
        });
        await item.sendTransfer(stranger.getSender(), {
            value: toNano('0.1'),
            newOwner: sale.address,
            responseDestination: stranger.address,
            forwardAmount: toNano('0.05'),
        });
        expect(await item.getOwner()).toEqualAddress(stranger.address);
        expect((await sale.getSaleData()).status).toBe(0);
    });

    it('чужой item (не item_addr): NFT возвращается отправителю', async () => {
        await fresh();
        const otherItem = blockchain.openContract(
            StubItem.createFromConfig({ ownerAddress: seller.address, index: 1n }, stubCode)
        );
        await otherItem.sendDeployTopUp(seller.getSender());
        await otherItem.sendTransfer(seller.getSender(), {
            value: toNano('0.1'),
            newOwner: sale.address,
            responseDestination: seller.address,
            forwardAmount: toNano('0.05'),
        });
        expect(await otherItem.getOwner()).toEqualAddress(seller.address);
        expect((await sale.getSaleData()).status).toBe(0);
    });

    it('цена ниже min_price: NFT возвращается, листинг не активируется', async () => {
        await fresh(toNano('0.1'));
        await listNft();
        expect(await item.getOwner()).toEqualAddress(seller.address);
        expect((await sale.getSaleData()).status).toBe(0);
    });

    it('sweep после cancel возвращает остаток продавцу', async () => {
        await fresh();
        await listNft();
        await sale.sendCancel(seller.getSender());
        const sellerBefore = await balanceOf(seller);
        const res = await sale.sendSweep(seller.getSender());
        expect(res.transactions).toHaveTransaction({
            from: seller.address,
            to: sale.address,
            success: true,
        });
        expect(await balanceOf(seller)).toBeGreaterThan(sellerBefore);
    });

    it('sweep на активном листинге отклоняется', async () => {
        await fresh();
        await listNft();
        const res = await sale.sendSweep(seller.getSender());
        expect(res.transactions).toHaveTransaction({
            from: seller.address,
            to: sale.address,
            success: false,
        });
        expect((await sale.getSaleData()).status).toBe(1);
    });
});