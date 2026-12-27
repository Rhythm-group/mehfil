"use client";

import FeedBrowser from "@/components/live/FeedBrowser";
import TodayCard from "@/components/live/TodayCard";
import { useLive } from "@/components/live/LiveContext";
import { profileIsComplete } from "@/lib/live-flow";

/** For signed-in people. Everyone else browses on the landing page. */
export default function DiscoverView() {
  const live = useLive();
  const { state, profile, linkTo } = live;
  return <>
    <TodayCard role="guest" />
    <div className="mf">
      <div className="disc-head">
        <div>
          {profile && profileIsComplete(profile) && <p className="disc-hey">Hey {profile.name.split(" ")[0]}</p>}
          <h1>What are we doing this week?</h1>
        </div>
        <a className="mf-btn mf-btn--quiet" {...linkTo("host")}>Host a gathering</a>
      </div>
      <FeedBrowser aside feed={live} gatheringLink={(id) => linkTo("event", id)} hostLink={linkTo("host")} hiddenHosts={state.blocked.map((b) => b.id)} />
    </div>
  </>;
}
