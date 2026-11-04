export type { Point } from "@/types/location";
import type { Point } from "@/types/location";
import { findCity } from "./cities";
export function distanceKm(a: Point, b: Point) {
  const radians = (n: number) => (n * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude),
    dLon = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
export function cityDistance(point: Point, city?: string) {
  const centre = findCity(city || "");
  return centre ? distanceKm(point, centre) : null;
}

export function gatheringDistance(
  point: Point,
  event: { city?: string; publicPoint?: Point },
) {
  return event.publicPoint
    ? distanceKm(point, event.publicPoint)
    : cityDistance(point, event.city);
}
