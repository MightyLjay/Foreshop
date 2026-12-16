import type { MetadataRoute } from "next";
import { SITE } from "./site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/shop/", "/shops", "/my-shop", "/report/", "/invite/", "/account"],
    },
    sitemap: new URL("/sitemap.xml", SITE).href,
  };
}
