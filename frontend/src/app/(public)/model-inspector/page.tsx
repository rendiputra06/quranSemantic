import { redirect } from "next/navigation";

export default function LegacyModelInspectorRedirectPage() {
  redirect("/playground/model-inspector");
}

