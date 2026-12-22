import { SiteChrome } from "@/components/public/site-chrome";
import { SathneLazy } from "@/components/sathne/sathne-lazy";

// Every public page is read from the database on each request, so a publish shows up at once.
export const dynamic = "force-dynamic";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteChrome>{children}</SiteChrome>
      <SathneLazy />
    </>
  );
}
