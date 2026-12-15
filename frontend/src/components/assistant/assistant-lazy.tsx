"use client";

import dynamic from "next/dynamic";

/** The chat widget is never needed for the first paint, so its code loads after the page is interactive. */
export const Assistant = dynamic(() => import("./assistant").then((m) => m.Assistant), { ssr: false });
