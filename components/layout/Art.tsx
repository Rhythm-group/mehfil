import type { Event } from "@/types";
import { seed } from "@/lib/domain";
import { punePhotos } from "@/lib/reference-photos";
import NavIcon from "./NavIcon";

export default function Art({
  kind,
  event: item,
  className = "photo-art",
}: {
  kind: string;
  event?: Event;
  className?: string;
}) {
  if (item && !seed.events.some((e) => e.id === item.id) && !item.photo)
    return (
      <div
        className="art photo-placeholder"
        role="img"
        aria-label="No gathering photo"
      >
        <NavIcon name={item.category} />
        <span>No photo yet</span>
      </div>
    );
  const photo =
    kind === "dice" ? "board-games" : kind === "record" ? "vinyl" : "park";
  return (
    <div className={`art ${className} ${kind}`}>
      <img
        src={
          item?.photo ||
          `/images/${item && punePhotos[item.id] ? punePhotos[item.id].file : photo}.webp`
        }
        alt={
          item?.photo
            ? "Gathering photo added by host"
            : item && punePhotos[item.id]
              ? punePhotos[item.id].alt
              : photo === "board-games"
                ? "Reference photograph of a carrom board in Mumbai, cropped to remove faces"
                : photo === "vinyl"
                  ? "Reference photograph of chai in clay cups in Agra"
                  : "Reference photograph of a public garden in Bengaluru"
        }
      />
    </div>
  );
}
