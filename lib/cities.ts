import data from "./indian-cities.json";
export type IndianCity = (typeof data)[number];
export const indianCities: IndianCity[] = data;
export function findCity(value: string) {
  const q = value.trim().toLowerCase();
  return indianCities.find(
    (city) =>
      city.id === q ||
      `${city.name}, ${city.state} [${city.id}]`.toLowerCase() === q ||
      `${city.name}, ${city.state}`.toLowerCase() === q ||
      city.name.toLowerCase() === q,
  );
}
export function searchCities(value: string) {
  const q = (findCity(value)?.name || value).trim().toLowerCase();
  return indianCities
    .filter((city) =>
      `${city.name} ${city.state} ${city.aliases}`.toLowerCase().includes(q),
    )
    .sort(
      (a, b) =>
        Number(b.name.toLowerCase().startsWith(q)) -
        Number(a.name.toLowerCase().startsWith(q)),
    )
    .slice(0, 12);
}

export function cityValue(city: IndianCity) {
  if (
    indianCities.filter(
      (item) => item.name === city.name && item.state === city.state,
    ).length > 1
  )
    return `${city.name}, ${city.state} [${city.id}]`;
  return indianCities.filter((item) => item.name === city.name).length > 1
    ? `${city.name}, ${city.state}`
    : city.name;
}
export function sameCity(a: string, b: string) {
  const x = findCity(a),
    y = findCity(b);
  return !!x && !!y && x.id === y.id;
}
