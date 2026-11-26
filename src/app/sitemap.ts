import type { MetadataRoute } from "next";
import { portfolio } from "@/config/portfolio";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.APP_URL;
  if (!baseUrl) return [];

  const lastModified = new Date();
  return [
    {
      url: baseUrl,
      lastModified,
      changeFrequency: "monthly",
      priority: 1,
    },
    ...portfolio.projects.map((project) => ({
      url: new URL(`/projects/${project.slug}`, baseUrl).toString(),
      lastModified,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];
}
