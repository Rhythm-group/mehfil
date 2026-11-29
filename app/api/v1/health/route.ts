import { health } from "@/server/production/operations";

export async function GET() {
  return health();
}
