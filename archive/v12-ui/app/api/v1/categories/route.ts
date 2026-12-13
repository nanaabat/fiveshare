import { apiJson, apiOptions } from "@/lib/api";
import { categories } from "@/lib/events";

export function GET(request: Request) {
  return apiJson({ categories: categories() }, 200, "public, max-age=60", request);
}

export function OPTIONS(request: Request) {
  return apiOptions(request);
}
