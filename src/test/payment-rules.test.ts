import {providerNetwork,providerCapacity,mapProviderStatus,canCancelProviderOrder} from '@/lib/datamart-rules';
import {describe,it,expect} from 'vitest';
import {isVerifiedPayment,isFinalOrder,isConfirmedDelivery,isConfirmedRefund} from '@/lib/payment-rules';
import {returnOrigin} from '@/lib/paystack.server';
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

describe('Production payment returns',()=>{
 // The preview address belongs to one specific Lovable project. Pin it so the rule is tested the same way on every machine.
 beforeEach(()=>{vi.stubEnv('__LOVABLE_PROJECT_ID','520a6f94-46fa-40d6-8391-7b17f8500b1e');vi.stubEnv('VERCEL_URL','');vi.stubEnv('VERCEL_BRANCH_URL','');});
 afterEach(()=>{vi.unstubAllEnvs();});
 it('does not accept another project\'s preview address',()=>{expect(returnOrigin('https://id-preview--00000000-0000-0000-0000-000000000000.lovable.app')).toBe('https://mydatalinkgh.vercel.app');});
 it('returns Vercel customers to the official production domain',()=>{expect(returnOrigin('https://mydatalinkgh.vercel.app')).toBe('https://mydatalinkgh.vercel.app');});
 it('keeps preview checkout on the same preview host',()=>{const origin='https://id-preview--520a6f94-46fa-40d6-8391-7b17f8500b1e.lovable.app';expect(returnOrigin(origin)).toBe(origin);});
 it('rejects outside and insecure return addresses',()=>{expect(returnOrigin('https://example.com')).toBe('https://mydatalinkgh.vercel.app');expect(returnOrigin('http://mydatalinkgh.vercel.app')).toBe('https://mydatalinkgh.vercel.app');});
});
