import { listCities } from "@/server/production/operations";

export async function GET() {
  return listCities();
}
