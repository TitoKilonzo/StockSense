"use client";

import { useState } from "react";
import { CategoryIcon } from "@/lib/category-icons";
import { cn } from "@/lib/cn";

/** Genuine catalogue photos used when a product has no custom image URL of its own. */
const PRODUCT_PHOTOS: Record<string, string> = {
  "UNG-2KG": "https://media.edgexm.co.ke/photos/products/Hostess-Maize-Meal-2Kg.jpg",
  "SUG-1KG": "https://www.sunonline.lk/cdn/shop/files/RAN-WS-1-01_800x.jpg?v=1698661710",
  "RIC-1KG": "https://cdn.mafrservices.com/pim-content/KEN/media/product/31961/1720080003/31961_main.jpg?im=Resize%3D480",
  "OIL-1L": "https://mullacoonline.com/cdn/shop/products/CO-OP-Vegetable-Oil-1ltr-Oil.jpg?v=1744298352",
  "FLR-2KG": "https://cdn.mafrservices.com/sys-master-root/h6f/h8c/26798983020574/153917_main.jpg",
  "BNS-1KG": "https://cdn.mafrservices.com/sys-master-root/hf2/hae/16930288566302/9043_main.jpg",
  "SLT-500": "https://cdnprod.mafretailproxy.com/sys-master-root/haf/h4c/17328588095518/37491_main.jpg_480Wx480H",
  "MLK-500": "https://cdn.mafrservices.com/sys-master-root/h31/hda/12456824668190/55457_Main.jpg?im=Resize%3D480",
  "BRD-400": "https://cdn.mafrservices.com/pim-content/KEN/media/product/4/1757008803/4_main.jpg",
  "EGG-TRY": "https://cdn.mafrservices.com/sys-master-root/h93/h03/12456986509342/72129_Main.jpg?im=Resize%3D480",
  "SDA-500": "https://www.tawalasupermarket.co.ke/1918-large_default/coca-cola-coke-pet-bottle-500ml.jpg",
  "WTR-1L": "https://cdn.mafrservices.com/sys-master-root/hd3/h07/16871993016350/16144_main.jpg",
  "TEA-250": "https://down-my.img.susercontent.com/file/my-11134207-7rasd-m16thjfm9zym43",
  "SOP-BAR": "https://cdn.mafrservices.com/sys-master-root/hd9/h34/26950697484318/161562_main.jpg",
  "DET-1KG": "https://cdn.mafrservices.com/sys-master-root/h05/h10/62003535642654/14163_main.jpg?im=Resize%3D480",
  "TPR-4PK": "https://cdn.mafrservices.com/sys-master-root/hab/h78/62604253659166/220864_main.jpg?im=Resize%3D480",
  "TPS-100": "https://omninela.co.za/cdn/shop/files/colgate-toothpaste-regular-100ml-omninelacoza-988294_1200x1200.jpg?v=1718878018",
  "PAD-8PK": "https://bintimarvels.com/untainttedsolutions_bintimarvels_website/wp-content/uploads/2024/04/t3-1.jpg",
  "LTN-200": "https://cdn.mafrservices.com/sys-master-root/h35/hc6/14740972208158/879_main.jpg?im=Resize%3D480",
  "EXB-96P": "https://viwanda.ke/wp-content/uploads/2022/01/KS076_4228-5.jpg",
  "PEN-BLU": "https://satoytrade.co.za/20773-product_default/pen-ballpoint-blue-tip-10mm-1pc-every-deli.jpg",
  "GEO-SET": "https://cdn.salla.sa/KjyjlV/Rnf94102p2xNsOxhRoJXjZ7szW5FuJ8s3cc0sMMG.jpg",
};

/** A product photo that loads lazily and falls back gracefully if its image is unavailable. */
export function ProductImage({ src, sku, alt, category, className, eager = false }: { src?: string; sku?: string; alt: string; category: string; className?: string; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  // Admin-supplied photos take priority, then the seeded catalogue photo, then the original local SKU convention.
  const source = src || (sku ? PRODUCT_PHOTOS[sku.toUpperCase()] || `/products/${sku.toLowerCase()}.jpg` : "");
  if (!source || broken) {
    return (
      <span className={cn("grid place-items-center bg-cocoa-800 text-sand-100", className)}>
        <CategoryIcon name={category} className="h-1/3 w-1/3 min-h-6 min-w-6" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- hosted anywhere by the shop owner, so Next's image optimiser can't be pinned to a domain list
    <img
      src={source}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={cn("bg-white object-contain", className)}
    />
  );
}
