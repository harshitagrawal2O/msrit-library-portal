"use client";

import dynamic from "next/dynamic";

/** The chat widget is client-only and loaded after the page, so it adds nothing to the server-rendered page. */
const SathneWidget = dynamic(() => import("./sathne-widget").then((m) => m.SathneWidget), { ssr: false });

export function SathneLazy() {
  return <SathneWidget />;
}
