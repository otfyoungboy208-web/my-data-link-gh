export function formatGhs(pesewas: number) {
  return new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS", minimumFractionDigits: 2 }).format(pesewas / 100).replace("GHS", "GH₵");
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function maskPhone(phone: string) {
  return phone.length === 10 ? `${phone.slice(0, 4)}•••${phone.slice(-3)}` : phone;
}

export function makeReference(prefix = "MDL") {
  const random = crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${random}`;
}
