import { createFileRoute } from "@tanstack/react-router";
import { HalyardGame } from "@/components/HalyardGame";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <HalyardGame />;
}
