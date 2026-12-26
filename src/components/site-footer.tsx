import { useQuery, queryOptions } from "@tanstack/react-query";
import { Clock3, Mail, MapPin, MessageCircle } from "lucide-react";
import { getFooterSettings } from "@/lib/footer.functions";
import { defaultFooterSettings, type FooterLink } from "@/lib/footer-settings";

export const footerQueryOptions = queryOptions({
  queryKey: ["footer-settings"],
  queryFn: () => getFooterSettings(),
  staleTime: 5 * 60_000,
});

const heading = "text-sm font-bold uppercase tracking-wider text-primary";
function LinkList({ links }: { links: FooterLink[] }) {
  return (
    <ul className="mt-4 grid gap-3 text-sm text-navy-foreground/75">
      {links.map((item) => (
        <li key={`${item.label}-${item.href}`}>
          <a
            href={item.href}
            className="transition-colors hover:text-navy-foreground"
            {...(item.href.startsWith("https://")
              ? { target: "_blank", rel: "noopener noreferrer" }
              : {})}
          >
            {item.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Four-column footer shared by the public and customer pages. Contact details come from the admin footer settings. */
export function SiteFooter() {
  const { data } = useQuery(footerQueryOptions);
  const footer = data ?? defaultFooterSettings;
  const social = [
    ["Facebook", footer.facebookUrl],
    ["Instagram", footer.instagramUrl],
    ["X", footer.xUrl],
    ["TikTok", footer.tiktokUrl],
  ].filter(([, url]) => url) as Array<[string, string]>;
  return (
    <footer className="mt-20 bg-navy text-navy-foreground">
      <div className="page-container grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <a
            href="/"
            aria-label="My Data Link GH home"
            className="inline-flex rounded-xl bg-card px-3 py-1"
          >
            <img
              src={footer.logoUrl || "/logo.png"}
              alt="My Data Link GH"
              className="h-10 w-auto object-contain"
            />
          </a>
          <p className="mt-4 max-w-sm text-sm leading-6 text-navy-foreground/75">
            {footer.description}
          </p>
          {footer.whatsappUrl && (
            <a
              href={footer.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-[oklch(0.68_0.17_150)] px-4 py-2 text-sm font-bold text-white transition-opacity hover:opacity-90"
            >
              <MessageCircle className="h-4 w-4" />
              Chat on WhatsApp
            </a>
          )}
        </div>
        <div>
          <h2 className={heading}>Quick links</h2>
          <LinkList links={footer.quickLinks} />
        </div>
        <div>
          <h2 className={heading}>Data bundles</h2>
          <LinkList links={footer.networkLinks} />
        </div>
        <div>
          <h2 className={heading}>Contact us</h2>
          <ul className="mt-4 grid gap-3 text-sm text-navy-foreground/75">
            <li className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0" />
              <a
                href={`mailto:${footer.supportEmail}`}
                className="break-all hover:text-navy-foreground"
              >
                {footer.supportEmail}
              </a>
            </li>
            <li className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
              {footer.location}
            </li>
            <li className="flex items-start gap-3">
              <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
              {footer.hours}
            </li>
            <li>
              <a
                href="/contact"
                className="font-semibold text-navy-foreground underline underline-offset-4"
              >
                Send us a message
              </a>
            </li>
          </ul>
          {social.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {social.map(([label, url]) => (
                <a
                  key={label}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-sidebar-border px-3 py-1.5 text-xs font-semibold hover:bg-sidebar-accent"
                >
                  {label}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="border-t border-sidebar-border">
        <div className="page-container flex flex-col gap-2 py-5 text-xs text-navy-foreground/60 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {footer.copyright}
          </p>
          <p>Prices shown in Ghana cedis (GHS).</p>
        </div>
      </div>
    </footer>
  );
}
