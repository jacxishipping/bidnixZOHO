import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://bidnix.io/",
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: "https://bidnix.io/vehicle-search",
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: "https://bidnix.io/login",
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];
}
