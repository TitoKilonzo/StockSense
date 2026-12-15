"use client";

import dynamic from "next/dynamic";

/** Dialog code is fetched the first time a dialog opens, not with the table. Render these only while open. */
export const AdjustStockModal = dynamic(() => import("./product-modals").then((m) => m.AdjustStockModal), { ssr: false });
export const ProductFormModal = dynamic(() => import("./product-modals").then((m) => m.ProductFormModal), { ssr: false });
export const CategoriesModal = dynamic(() => import("./product-modals").then((m) => m.CategoriesModal), { ssr: false });
export const MovementsModal = dynamic(() => import("./product-modals").then((m) => m.MovementsModal), { ssr: false });
