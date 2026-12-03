import { REGIONS, schools } from "@/lib/config";
import { apiJson, apiOptions } from "@/lib/api";

export function GET(request: Request) {
  return apiJson(
    {
      regions: REGIONS,
      schools: schools.map((school) => ({
        id: school.id,
        name: school.name,
        short: school.short,
        region: school.region,
        town: school.town,
      })),
    },
    200,
    "public, max-age=300",
    request,
  );
}

export function OPTIONS(request: Request) {
  return apiOptions(request);
}
