import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import type { ReactNode } from "react";

const walletPurchase = vi.fn();
const initializePayment = vi.fn();
const walletBalance = vi.fn();
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a> }));
vi.mock("@/lib/payments.functions", () => ({ purchaseWithWallet: (input: unknown) => walletPurchase(input), initializeOrderPayment: (input: unknown) => initializePayment(input) }));
vi.mock("@/lib/checkout.functions", () => ({
  getWalletBalance: () => walletBalance(),
  getDeliveryNotices: async () => ({ mtn: "Approved MTN notice", telecel: "", airteltigo: "" }),
  getDeliveryTracker: async () => ({ available: false, reason: "unreachable", fetchedAt: new Date().toISOString() }),
}));

import { CheckoutFlow } from "@/components/checkout-flow";
import { AuthContext } from "@/hooks/auth-context";

const bundle = { id: "11111111-1111-4111-8111-111111111111", name: "1GB MTN Bundle", size_label: "1GB", price_pesewas: 399, validity: "No Expiry" };
const customer = { id: "user-1", email: "ama@example.com" } as User;
function open(user: User | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  render(<QueryClientProvider client={client}><AuthContext.Provider value={{ user, loading: false }}><CheckoutFlow bundle={bundle} networkName="MTN" networkSlug="mtn" initialPhone="0241234567" onClose={onClose} /></AuthContext.Provider></QueryClientProvider>);
  return { onClose };
}

beforeEach(() => {
  walletPurchase.mockReset(); initializePayment.mockReset(); walletBalance.mockReset();
  Object.defineProperty(window, "location", { writable: true, value: { origin: "https://mydatalinkgh.vercel.app", href: "" } });
});

describe("checkout popups", () => {
  it("pays from the wallet once, for the chosen bundle and number, then shows the order", async () => {
    walletBalance.mockResolvedValue({ balancePesewas: 2631 });
    let finish: (value: unknown) => void = () => {};
    walletPurchase.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    open(customer);
    expect(await screen.findByText("Balance: GH₵26.31")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /MyDataLinkGH Wallet/ }));
    expect(screen.getByText("Confirm Wallet Payment")).toBeInTheDocument();
    expect(screen.getByText("0241234567")).toBeInTheDocument();
    expect(screen.getByText("Processing fee").nextSibling).toHaveTextContent("GH₵0.00");
    expect(await screen.findByText("Approved MTN notice")).toBeInTheDocument();
    const pay = screen.getByRole("button", { name: "Pay GH₵3.99" });
    fireEvent.click(pay);
    await waitFor(() => expect(screen.getByRole("button", { name: /Processing/ })).toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: /Processing/ }));
    expect(walletPurchase).toHaveBeenCalledTimes(1);
    expect(walletPurchase.mock.calls[0]![0].data).toMatchObject({ bundleId: bundle.id, recipientPhone: "0241234567" });
    finish({ orderId: "o1", reference: "MDL-TEST-1", fulfilment: { status: "PROCESSING" } });
    expect(await screen.findByText("Thank you for your purchase!")).toBeInTheDocument();
    expect(screen.getByText(/MDL-TEST-1/)).toBeInTheDocument();
  });

  it("will not offer the wallet when the balance is too low", async () => {
    walletBalance.mockResolvedValue({ balancePesewas: 100 });
    open(customer);
    expect(await screen.findByText("Not enough balance")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /MyDataLinkGH Wallet/ })).toBeDisabled();
  });

  it("shows a wallet failure and leaves the customer on the confirmation", async () => {
    walletBalance.mockResolvedValue({ balancePesewas: 2631 });
    walletPurchase.mockRejectedValue(new Error("Insufficient wallet balance"));
    open(customer);
    await screen.findByText("Balance: GH₵26.31");
    fireEvent.click(screen.getByRole("button", { name: /MyDataLinkGH Wallet/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pay GH₵3.99" }));
    expect(await screen.findByText(/Insufficient wallet balance/)).toBeInTheDocument();
    expect(screen.getByText("Confirm Wallet Payment")).toBeInTheDocument();
  });

  it("sends a guest's MoMo payment to the payment page with their email and the same number", async () => {
    initializePayment.mockResolvedValue({ authorizationUrl: "https://checkout.paystack.com/abc", accessCode: "abc", reference: "order-1", orderReference: "MDL-TEST-2" });
    open(null);
    expect(screen.queryByRole("button", { name: /MyDataLinkGH Wallet/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /MoMo Direct/ }));
    expect(screen.getByText("Confirm MoMo Payment")).toBeInTheDocument();
    expect(screen.getByText("Processing fee (3%)").nextSibling).toHaveTextContent("GH₵0.12");
    expect(screen.getByText("Total to pay").nextSibling).toHaveTextContent("GH₵4.11");
    const pay = screen.getByRole("button", { name: "Pay GH₵4.11" });
    expect(pay).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Email for receipt and order tracking"), { target: { value: "kofi@example.com" } });
    fireEvent.click(pay);
    await waitFor(() => expect(window.location.href).toBe("https://checkout.paystack.com/abc"));
    expect(initializePayment).toHaveBeenCalledTimes(1);
    expect(initializePayment.mock.calls[0]![0].data).toMatchObject({ bundleId: bundle.id, recipientPhone: "0241234567", customerEmail: "kofi@example.com" });
    expect(walletPurchase).not.toHaveBeenCalled();
  });
});
