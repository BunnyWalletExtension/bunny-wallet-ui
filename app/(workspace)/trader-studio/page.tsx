import { notFound } from "next/navigation";
import { TraderStudio } from "../../../components/community-feed";
import "./studio.css";

export const metadata = { title: "Trader Studio — BunnyWallet" };

export default function StudioPage() {
  if (process.env.NEXT_PUBLIC_STUDIO !== "1") notFound();
  return <main id="main" className="studio-page"><TraderStudio /></main>;
}
