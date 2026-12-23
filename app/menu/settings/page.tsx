import { redirect } from "next/navigation";

// Settings has a page of its own; keep old links working.
export default function SettingsPage() {
  redirect("/settings");
}
