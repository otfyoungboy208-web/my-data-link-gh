export function isVerifiedPayment(transaction: {status?:unknown;amount?:unknown;currency?:unknown}, payment:{amount_pesewas:number;currency:string}){return transaction.status==='success'&&transaction.amount===payment.amount_pesewas&&transaction.currency===payment.currency;}
export function isFinalOrder(status:string){return ['COMPLETED','REFUNDED'].includes(status);}
export function isConfirmedDelivery(status:string){return ['completed','delivered'].includes(status.toLowerCase());}
export function isConfirmedRefund(status:string){return ['processed','refunded'].includes(status.toLowerCase());}
