import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/vehicle-search", "/login"],
        disallow: [
          "/api/",
          "/activity",
          "/analytics",
          "/auction-accounts",
          "/bids",
          "/broker-dashboard",
          "/brokers",
          "/customer-desk",
          "/customers",
          "/dashboard",
          "/dealers",
          "/diagnostics",
          "/invoices",
          "/live-auction",
          "/live-auctions",
          "/live-bidding",
          "/my-bids",
          "/my-purchases",
          "/my-vehicles",
          "/notifications",
          "/open-bids",
          "/operations",
          "/payments",
          "/profile",
          "/purchases",
          "/reset-password",
          "/saved-searches",
          "/settings",
          "/vehicle-gallery",
          "/vehicles",
          "/verify-email",
          "/watchlist",
        ],
      },
    ],
    sitemap: "https://bidnix.io/sitemap.xml",
  };
}
