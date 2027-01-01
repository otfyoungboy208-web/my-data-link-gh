import { expectedTotalPesewas } from './processing-fee';
/** Paid only when Paystack reports success for the exact expected total (original amount plus any processing fee) in the right currency. */
export function isVerifiedPayment(transaction: {status?:unknown;amount?:unknown;currency?:unknown}, payment:{amount_pesewas:number;currency:string;gateway_response?:unknown}){return transaction.status==='success'&&transaction.amount===expectedTotalPesewas(payment)&&transaction.currency===payment.currency;}
export function isFinalOrder(status:string){return ['COMPLETED','REFUNDED'].includes(status);}
export function isConfirmedDelivery(status:string){return ['completed','delivered'].includes(status.toLowerCase());}
export function isConfirmedRefund(status:string){return ['processed','refunded'].includes(status.toLowerCase());}
