import type { MetadataRoute } from "next";
import { SITE } from "./site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/proof", "/new"].map((path) => ({ url: new URL(path, SITE).href }));
}
