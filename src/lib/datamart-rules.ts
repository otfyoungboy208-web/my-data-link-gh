export function providerNetwork(slug:string){const mapping:Record<string,string>={mtn:'YELLO',telecel:'TELECEL',airteltigo:'AT_PREMIUM'};const network=mapping[slug];if(!network)throw new Error('Unsupported network');return network;}
export function providerCapacity(capacityMb:number){if(!Number.isFinite(capacityMb)||capacityMb<=0)throw new Error('Invalid bundle capacity');return String(capacityMb/1024);}
export function mapProviderStatus(status:string):'PROCESSING'|'COMPLETED'|'FAILED'{if(status==='completed')return 'COMPLETED';if(['failed','refunded','cancelled'].includes(status))return 'FAILED';return 'PROCESSING';}
export function canCancelProviderOrder(status:string){return ['pending','waiting'].includes(status);}
