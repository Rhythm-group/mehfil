"use client";

import type { RoomMember } from "@/types/domain";
import { useLive } from "./LiveContext";
import Avatar from "./Avatar";

/** Who else is coming, for people who are in: a few faces and names. Never shown publicly. */
export default function Faces({ members }: { members: RoomMember[] }) {
  const { userId } = useLive();
  const others = members.filter((m) => m.id !== userId);
  if (!others.length) return null;
  const shown = others.slice(0, 5);
  const names = others.slice(0, 2).map((m) => m.name.split(" ")[0]);
  const rest = others.length - names.length;
  return <div className="mf-faces">
    <span className="mf-faces-row">{shown.map((m) => <Avatar key={m.id} name={m.name} id={m.id} src={m.avatar} />)}</span>
    <span>{names.join(rest ? ", " : " and ")}{rest ? ` and ${rest} more` : ""} will be there</span>
  </div>;
}
