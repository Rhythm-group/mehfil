import DemoApp from "@/components/demo/DemoApp";
import LiveApp from "@/components/live/LiveApp";
import { isDemoMode } from "@/lib/mode";

export default function Home() {
  return isDemoMode() ? <DemoApp /> : <LiveApp />;
}
