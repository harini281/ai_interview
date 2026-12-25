const PATHS = {
  mic: "M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15Zm-7-4a7 7 0 0 0 14 0M12 18v3",
  camera: "M3 7.5A1.5 1.5 0 0 1 4.5 6h9A1.5 1.5 0 0 1 15 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 16.5ZM15 10.5l6-3.5v10l-6-3.5",
  captions: "M4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11A1.5 1.5 0 0 1 4.5 5ZM7 11h5M15 11h2M7 15h2M12 15h5",
  repeat: "M4 12a8 8 0 1 0 2.5-5.800M4 4v4.5h4.5",
  chat: "M4 5h16v11H10l-5 4v-4H4ZM8 9.5h8M8 12.5h5",
  phone: "M3 14.5c0-6 18-6 18 0v1.5a1 1 0 0 1-1.200 1l-3.300-.7a1 1 0 0 1-.8-1v-2a13 13 0 0 0-7.400 0v2a1 1 0 0 1-.8 1l-3.300.7A1 1 0 0 1 3 16Z",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20a7.5 7.5 0 0 1 15 0",
};

export default function Icon({ name, off }: { name: keyof typeof PATHS; off?: boolean }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
      {off && <path d="M4 3l16 18" />}
    </svg>
  );
}
