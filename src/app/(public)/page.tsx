import type { Metadata } from "next";
import { HomePage } from "@/components/public/home/home-page";

export const metadata: Metadata = {
  title: { absolute: "MSRIT Library, Ramaiah Institute of Technology" },
  description: "Books, journals, theses and e-resources across six libraries on the Ramaiah Institute of Technology campus. Search the catalogue, see opening hours and ask a librarian.",
};

export default function Home() {
  return <HomePage />;
}
