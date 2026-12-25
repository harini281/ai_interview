import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const server = "http://127.0.0.1:8000";

// The page asks for these addresses, and Vite passes them on to the Python server.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/turn": server, "/transcribe": server, "/speak": server, "/report": server, "/cv": server, "/plan": server } },
});
