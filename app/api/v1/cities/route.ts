import type { NextRequest } from "next/server";
import { cityValue, findCity, indianCities, type IndianCity } from "@/lib/cities";
import { fail, ok } from "@/server/production/http";

const option = (city: IndianCity) => ({ name: city.name, state: city.state, value: cityValue(city) });
const aliasesOf = (city: IndianCity) => String(city.aliases || "").toLowerCase().split(",");

// Keeps the 600 KB city list on the server; the create form asks for matches as the host types.
export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
    const lower = q.toLowerCase();
    if (req.nextUrl.searchParams.get("exact") === "1") {
      if (!q) return ok([]);
      // Accept the canonical name, "Name, State", or a common alias such as "Bangalore".
      const city = findCity(q) || indianCities
        .filter((item) => aliasesOf(item).includes(lower))
        .sort((a, b) => b.population - a.population)[0];
      return ok(city ? [option(city)] : []);
    }
    if (q.length < 2) return ok([]);
    const matches = indianCities
      .map((city) => {
        const name = city.name.toLowerCase();
        const rank = name.startsWith(lower) || aliasesOf(city).some((alias) => alias.startsWith(lower)) ? 0
          : name.includes(lower) ? 1 : -1;
        return { city, rank };
      })
      .filter((item) => item.rank >= 0)
      .sort((a, b) => a.rank - b.rank || b.city.population - a.city.population)
      .slice(0, 8)
      .map(({ city }) => option(city));
    return ok(matches);
  } catch (error) { return fail(error); }
}
