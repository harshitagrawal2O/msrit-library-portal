import { HomeForm } from "@/components/cms/home-form";
import { SiteTabs } from "@/components/cms/site-tabs";
import { PageHeading } from "@/components/ui";
import { ensure, requireRole } from "@/lib/auth/guards";
import { getHomeConfig, mediaInfoFor } from "@/lib/cms/data";
import { can } from "@/lib/permissions";

export const metadata = { title: "Home page" };

export default async function HomeEditorPage() {
  const actor = await requireRole(["librarian", "super_admin"], { next: "/dashboard/site/home" });
  ensure(can.editSite(actor));
  const home = await getHomeConfig();
  const ids = [home.hero.imageUrl, ...home.resources.map((r) => r.image)].flatMap((u) => {
    const m = /^\/files\/site\/([0-9a-f-]{36})$/i.exec(u);
    return m ? [m[1]] : [];
  });
  const media = await mediaInfoFor(ids);
  return (
    <div>
      <PageHeading title="Home page" lead="Change the words, links, numbers and pictures on the home page, and choose which sections show and in what order. The opening hours, catalogue address and news are under Site settings and News and events." />
      <SiteTabs current="home" />
      <HomeForm initial={home} media={media} />
    </div>
  );
}
