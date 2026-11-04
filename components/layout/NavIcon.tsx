export default function NavIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    "All gatherings": "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z",
    "Board games":
      "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 7h.01M12 12h.01M17 17h.01M7 17h.01M17 7h.01",
    Music:
      "M9 18V5l11-2v13M9 7l11-2M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM17 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
    "Study & coding": "M3 4h18v13H3ZM1 21h22M8 8l-3 3 3 3m8-6 3 3-3 3",
    Sports: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM5 5l14 14M5 19 19 5",
    Chess: "M8 3h8l-1 6 3 4v4H6v-4l3-4ZM5 21h14M7 17v4m10-4v4",
    Outdoors: "M12 3 4 13h4l-5 6h18l-5-6h4ZM12 19v3",
    Discover: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
    "My gatherings": "M4 5h16v15H4ZM8 3v4m8-4v4M4 10h16",
    Profile:
      "M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
