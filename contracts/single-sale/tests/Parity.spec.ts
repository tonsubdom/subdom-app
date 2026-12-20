// Сверка: data-cell и адрес из payloadBuilder (tma) === wrapper контракта.
// Объекты Cell/Address НЕ передаются между копиями @ton/core (tma и
// контрактов) — сравниваются только hex-строки BOC и raw-адреса.
import { Address, Cell, contractAddress, toNano } from '@ton/core';
import { Address as BulkAddress, Cell as BulkCell, contractAddress as bulkContractAddress } from '../../bulk-sale/node_modules/@ton/core';
import { prepareSingleSale } from '../../../tma/src/services/payloadBuilder/singleSale';
import { prepareBulkSale } from '../../../tma/src/services/payloadBuilder/bulkSale';
import { SingleSaleCode, BulkSaleCode } from '../../../tma/src/services/payloadBuilder/codes';
import { singleSaleConfigToCell } from '../wrappers/SingleSale';
import { bulkSaleConfigToCell } from '../../bulk-sale/wrappers/BulkSale';

const sellerStr = 'EQAvlWFDxGF2lXm67y4yzC17wYKD9A0guwPkMs1gOsM__NOT';
const itemStr = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs';
const item2Raw = '0:' + 'ab'.repeat(32);

describe('payloadBuilder parity', () => {
    it('single-sale: data и адрес совпадают', () => {
        const ps = prepareSingleSale({
            seller_address: sellerStr,
            item_address: itemStr,
            price_nanotons: toNano('1'),
            deal_id: 42n,
        });
        const wdata = singleSaleConfigToCell({
            sellerAddress: Address.parse(sellerStr),
            itemAddress: Address.parse(itemStr),
            price: toNano('1'),
            dealId: 42n,
        });
        expect(ps.stateInit.data.toBoc().toString('hex')).toBe(wdata.toBoc().toString('hex'));
        const waddr = contractAddress(0, {
            code: Cell.fromBoc(Buffer.from(SingleSaleCode, 'hex'))[0],
            data: wdata,
        });
        expect(ps.address.toRawString()).toBe(waddr.toRawString());
    });

    it('bulk-sale: data и адрес совпадают', () => {
        const pb = prepareBulkSale({
            seller_address: sellerStr,
            price_nanotons: toNano('2'),
            deal_id: 777n,
            item_addresses: [itemStr, item2Raw],
        });
        const wdata = bulkSaleConfigToCell({
            sellerAddress: BulkAddress.parse(sellerStr),
            price: toNano('2'),
            dealId: 777n,
            itemAddresses: [BulkAddress.parse(itemStr), BulkAddress.parseRaw(item2Raw)],
        });
        expect(pb.stateInit.data.toBoc().toString('hex')).toBe(wdata.toBoc().toString('hex'));
        const waddr = bulkContractAddress(0, {
            code: BulkCell.fromBoc(Buffer.from(BulkSaleCode, 'hex'))[0],
            data: wdata,
        });
        expect(pb.address.toRawString()).toBe(waddr.toRawString());
    });
});