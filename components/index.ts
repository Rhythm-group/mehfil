// Layout & Navigation
export { default as NavIcon } from "./layout/NavIcon";
export { default as Art } from "./layout/Art";
export { default as Header } from "./layout/Header";
export { default as Footer } from "./layout/Footer";
export { default as DemoTimelineControl } from "./layout/DemoTimelineControl";
export * from "./layout/formatters";

// Explore & Feed
export { default as CityPicker } from "./explore/CityPicker";
export { default as DiscoveryFeed } from "./explore/DiscoveryFeed";
export { default as HeroSection } from "./explore/HeroSection";
export { default as GuestDashboard } from "./explore/GuestDashboard";

// Events & Details
export { default as GatheringDetails } from "./events/GatheringDetails";
export { default as OpenGathering } from "./events/OpenGathering";
export { default as PaymentCheckout } from "./payment/PaymentCheckout";

// User Gatherings & Notifications
export { default as MyGatheringsView } from "./my-gatherings/MyGatheringsView";
export { default as NotificationsView } from "./notifications/NotificationsView";
// Alias for backwards compatibility
export { default as PlansView } from "./notifications/NotificationsView";

// Host Studio
export { default as HostDashboard } from "./host-studio/HostDashboard";
export { default as CreateGathering } from "./host-studio/CreateGathering";
export { default as PhotoUpload } from "./host-studio/PhotoUpload";

// Event Room & Check-in
export { default as PrivateRoomLayout } from "./event-room/PrivateRoomLayout";
export { default as GatheringRoom } from "./event-room/GatheringRoom";
export { default as EntryPass } from "./event-room/EntryPass";
export { default as QRScanner } from "./event-room/QRScanner";
export { default as ReviewsPanel } from "./event-room/ReviewsPanel";

// Auth & Profile
export { default as DemoAccount } from "./auth/DemoAccount";
export { default as HostKycModal } from "./auth/HostKycModal";

// Avatars
export { default as MehfilAvatar } from "./avatar/MehfilAvatar";
export { default as AvatarPickerModal } from "./avatar/AvatarPickerModal";

// Scrapbook Design System Assets
export * from "./scrapbook";
