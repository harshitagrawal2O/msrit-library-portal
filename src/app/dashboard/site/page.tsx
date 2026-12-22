import { SiteSettingsForm } from "@/components/cms/site-settings-form";
import { SiteTabs } from "@/components/cms/site-tabs";
import { PageHeading } from "@/components/ui";
import { ensure, requireRole } from "@/lib/auth/guards";
import { getSiteSettings, mediaInfoFor, siteMenu } from "@/lib/cms/data";
import { can } from "@/lib/permissions";

export const metadata = { title: "Site settings" };

export default async function SiteSettingsPage() {
  const actor = await requireRole(["librarian", "super_admin"], { next: "/dashboard/site" });
  ensure(can.editSite(actor));
  const [s, menu] = await Promise.all([getSiteSettings(), siteMenu()]);
  const logoId = s["site.logoMediaId"];
  const logo = logoId ? ((await mediaInfoFor([logoId]))[logoId] ?? null) : null;
  return (
    <div>
      <PageHeading title="Site settings" lead="Click the header or footer below to change the name, logo, contact details and opening hours. Menu links, catalogue address and footer links are under the preview." />
      <SiteTabs current="settings" />
      <SiteSettingsForm
        logo={logo}
        menuPages={menu.map((m) => m.title)}
        initial={{
          name: s["site.name"],
          institute: s["site.institute"],
          tagline: s["site.tagline"],
          logoMediaId: logo ? logoId : null,
          email: s["site.contact"].email,
          phone: s["site.contact"].phone,
          address: s["site.contact"].address,
          hours: s["site.hours"],
          opacSearchUrl: s["site.opacSearchUrl"],
          remoteAccessUrl: s["site.remoteAccessUrl"],
          menuLinks: s["site.menuLinks"],
          topLinks: s["site.topLinks"],
          footerText: s["site.footer"].text,
          footerLinks: s["site.footer"].links,
          social: s["site.social"],
        }}
      />
    </div>
  );
}
