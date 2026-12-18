# Product photos

Drop a JPEG here named after the product's SKU in lower case and it shows up in the shop with no setup:

    maize flour 2kg   ->  ung-2kg.jpg
    pishori rice 1kg  ->  ric-1kg.jpg

Use photos you took or are licensed to use. Aim for about 800 x 600 pixels (4:3) and under 150 KB each.
A product with a photo link set in the admin form uses that link instead. With neither, the category icon shows.


## Seed catalogue photos

The 22 demo SKUs now have representative real product-pack photos wired into the storefront fallback. These are loaded from the image hosts listed in [SOURCES.md](./SOURCES.md); they are remote images, not bundled files, so an internet connection is required to display them. A shop-specific `image_url` entered by an administrator still takes priority. For production use, replace demo photos with supplier-provided or properly licensed product images.
