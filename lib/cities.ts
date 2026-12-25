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
