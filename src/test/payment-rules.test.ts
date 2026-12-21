import {providerNetwork,providerCapacity,mapProviderStatus,canCancelProviderOrder} from '@/lib/datamart-rules';
import {describe,it,expect} from 'vitest';
import {isVerifiedPayment,isFinalOrder,isConfirmedDelivery,isConfirmedRefund} from '@/lib/payment-rules';
describe('Payment and delivery safeguards',()=>{
 it('only verifies successful payments with the exact amount and GHS currency',()=>{const payment={amount_pesewas:409,currency:'GHS'};expect(isVerifiedPayment({status:'success',amount:409,currency:'GHS'},payment)).toBe(true);expect(isVerifiedPayment({status:'success',amount:408,currency:'GHS'},payment)).toBe(false);expect(isVerifiedPayment({status:'success',amount:409,currency:'NGN'},payment)).toBe(false);expect(isVerifiedPayment({status:'abandoned',amount:409,currency:'GHS'},payment)).toBe(false);});
 it('keeps completed and refunded orders final',()=>{expect(isFinalOrder('COMPLETED')).toBe(true);expect(isFinalOrder('REFUNDED')).toBe(true);expect(isFinalOrder('PROCESSING')).toBe(false);});
 it('does not claim delivery from an accepted purchase request',()=>{expect(isConfirmedDelivery('accepted')).toBe(false);expect(isConfirmedDelivery('processing')).toBe(false);expect(isConfirmedDelivery('completed')).toBe(true);});
 it('does not claim a pending refund is returned',()=>{expect(isConfirmedRefund('pending')).toBe(false);expect(isConfirmedRefund('processed')).toBe(true);});
});

describe('DataMart GH documented mappings',()=>{
 it('maps all three Ghanaian networks to the official API identifiers',()=>{expect(providerNetwork('mtn')).toBe('YELLO');expect(providerNetwork('telecel')).toBe('TELECEL');expect(providerNetwork('airteltigo')).toBe('AT_PREMIUM');expect(()=>providerNetwork('other')).toThrow();});
 it('sends capacity in GB rather than MB',()=>{expect(providerCapacity(1024)).toBe('1');expect(providerCapacity(5120)).toBe('5');});
 it('waiting and queued purchases remain processing, not delivered',()=>{expect(mapProviderStatus('waiting')).toBe('PROCESSING');expect(mapProviderStatus('queued')).toBe('PROCESSING');expect(mapProviderStatus('completed')).toBe('COMPLETED');expect(mapProviderStatus('failed')).toBe('FAILED');});
 it('allows cancellation only before delivery starts',()=>{expect(canCancelProviderOrder('pending')).toBe(true);expect(canCancelProviderOrder('waiting')).toBe(true);expect(canCancelProviderOrder('processing')).toBe(false);expect(canCancelProviderOrder('completed')).toBe(false);});
});
